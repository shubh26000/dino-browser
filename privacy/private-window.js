'use strict';

const IS_MAC = process.platform === 'darwin';
const stability = require('../mac-stability');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { readTabOrganization, updateTabGroup, neighbourOnClose, settingsTab } = require('../tab-organization');
const { BrowserWindow, WebContentsView, session, webContents, nativeTheme } = require('electron');
const { attachSessionPipeline } = require('./request-pipeline');
const { NavigationService } = require('../navigation-gestures/navigation-service');
const { SnapshotStore } = require('../navigation-gestures/snapshot-store');
const { GestureController } = require('../navigation-gestures/gesture-controller');
const { createGestureOverlayManager } = require('../navigation-gestures/gesture-overlay');
const { sanitizeUserAgentString } = require('../shields');
const { getHostname, getSiteKey, getEffectiveSitePolicy, sanitizeSiteOverrides } = require('./policy-store');
const {
  describeNavigationError,
  isAllowedNavigation,
  isAllowedViewSource,
  isCanceledNavigation,
  isTrustedUiUrl,
  normalizeAddress,
} = require('../navigation');

const INTERNAL_PAGES = new Set(['home', 'history', 'bookmarks', 'settings', 'shields', 'extensions', 'tab-search', 'downloads']);

const { privateLock } = require('./private-lock');

const { privateSessions } = require('./private-sessions');
const acquireSession = privateSessions((name, options) => session.fromPartition(name, options),
  target => webContents.getAllWebContents().some(page => !page.isDestroyed() && page.session === target));

function createPrivateWindowController(deps) {
  const {
    app,
    store,
    UI_URL,
    preloadPath,
    iconPath,
    filterEngine,
    malwareGuard,
    getPrimaryLocale,
    registerPrivacyPreload,
    privateLibrary, rememberOrigin,
    soundManager,
    configurePermissionPolicy,
    handleShortcut,
    showPageContextMenu,
    getToolbarHeight,
    onStateChanged,
    dismissPanels,
    isPanelOpen,
    getWindowBackgroundColor,
    onPipelineError,
    privateWindowControllers,
    protectedSession = false,
  } = deps;

  let lease;
  const pages = new Set();
  const farbleSecret = randomBytes(32);
  const bypassedMalwareHosts = new Set();
  const cleanUa = sanitizeUserAgentString(app.userAgentFallback);

  function browsingSession() {
    if (win.isDestroyed()) throw new Error('Private window closed');
    if (!lease) {
      lease = acquireSession();
      const target = lease.session;
      if (cleanUa) target.setUserAgent(cleanUa);
      configurePermissionPolicy(target);
      registerPrivacyPreload(target);
      if (protectedSession) lease.protect();
      attachSessionPipeline(target, pipeline);
    }
    return lease.session;
  }

  const tabs = new Map();
  const tabsByWebContentsId = new Map();
  const snapshotStore = new SnapshotStore();
  let activeTabId;
  let nextTabId = 1;
  let findBarOpen = false;
  let fullscreenChromeVisible = false;
  let privateOverrides;
  let mergedSettings;
  let sourceSettings;

  function getShieldsSettings() {
    const shared = store.state.settings;
    if (protectedSession) return {
      ...shared, shieldsEnabled: true, shieldsMode: 'aggressive', fingerprintProtection: 'strict',
      siteOverrides: {}, shieldExceptions: [], cookiePolicy: 'block_third_party',
      malwareProtection: true, httpsFirst: true, httpsMode: 'strict', allowGoogleLogin: false,
      allowFacebookEmbeds: false, allowTwitterEmbeds: false, allowLinkedinEmbeds: false,
      webrtcPolicy: 'disable_non_proxied_udp',
    };
    if (!privateOverrides) return shared;
    if (sourceSettings !== shared) {
      const siteOverrides = Object.assign(Object.create(null), shared.siteOverrides);
      for (const [host, patch] of Object.entries(privateOverrides)) {
        // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
        const base = Object.hasOwn(siteOverrides, host) ? siteOverrides[host] : shared.siteOverrides?.[getSiteKey(host)];
        // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
        siteOverrides[host] = { ...base, ...patch };
      }
      sourceSettings = shared;
      mergedSettings = { ...shared, siteOverrides };
    }
    return mergedSettings;
  }

  const win = new BrowserWindow({
    acceptFirstMouse: IS_MAC,
    // Green button zooms in place. Dino handles full screen explicitly.
    fullscreenable: !IS_MAC,
    simpleFullscreen: IS_MAC,
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    icon: iconPath,
    frame: process.platform === 'darwin',
    autoHideMenuBar: true,
    backgroundColor: getWindowBackgroundColor(),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (process.platform !== 'darwin') {
    win.setMenuBarVisibility(false);
    win.maximize();
  }
  const lock = privateLock(win);
  if (protectedSession) {
    win.setContentProtection(true);
    let expiry;
    win.on('blur', () => {
      clearTimeout(expiry);
      expiry = setTimeout(() => { if (!win.isDestroyed() && !win.isFocused() && !lock.configured()) win.destroy(); }, 60000);
    });
    win.on('focus', () => clearTimeout(expiry));
    win.once('closed', () => clearTimeout(expiry));
  }

  function getTabState(tab) {
    const url = tab.kind === 'internal'
      ? tab.url
      : tab.error?.url || tab.nav?.optimisticUrl || tab.view?.webContents.getURL() || '';
    const shieldsActive = tab.kind === 'web' && getEffectiveSitePolicy(url, getShieldsSettings()).shieldsActive;
    return {
      id: tab.id,
      ...readTabOrganization(tab),
      title: tab.error?.title || tab.title || 'Private tab',
      url,
      isLoading: tab.isLoading,
      loadingPhase: tab.loadingPhase,
      isBookmarked: tab.kind === 'web' && !tab.error && store.state.bookmarks.some((entry) => entry.url === url),
      internalPage: tab.kind === 'internal' ? tab.page : null,
      error: tab.error
        ? { ...tab.error, canUseHttpFallback: Boolean(tab.pendingHttpFallback) }
        : null,
      shieldsActive,
      shieldsBlockedCount: tab.blockedRequestCount || 0,
      shieldsBlockedByCategory: { ...(tab.blockedByCategory || {}) },
      shieldsBlockedDomains: [...(tab.blockedDomains || [])].slice(0, 50),
      youtubeBlockedCount: tab.youtubeBlockedCount || 0,
      deniedPermissions: [...(tab.deniedPermissions || [])],
      themeColor: tab.themeColor || null,
      isInsecureFallback: Boolean(tab.insecureFallback),
    };
  }

  function sendState() {
    if (!win || win.isDestroyed()) return;
    const activeTab = tabs.get(activeTabId);
    win.webContents.send('browser:state', {
      protectedSession,
      tabs: [...tabs.values()].map(getTabState),
      recentlyClosedTabs: [],
      activeTabId,
      canGoBack: navigationService.canGoBack(activeTab),
      canGoForward: navigationService.canGoForward(activeTab),
      internalPage: activeTab?.kind === 'internal' ? activeTab.page : (activeTab?.error ? 'error' : null),
      error: activeTab?.error
        ? { ...activeTab.error, canUseHttpFallback: Boolean(activeTab.pendingHttpFallback) }
        : null,
      isMaximized: win.isMaximized(),
      isFullScreen: win.isFullScreen() || (IS_MAC && win.isSimpleFullScreen()),
      fullscreenChromeVisible,
      isPrivate: true,
    });
    soundManager.refresh(win);
    onStateChanged(win);
  }

  function sendError(message) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('browser:error', message);
    }
  }

  function updateViewBounds() {
    if (!win || win.isDestroyed()) return;
    const { width, height } = win.getContentBounds();
    const activeTab = tabs.get(activeTabId);
    if (activeTab?.kind === 'web' && activeTab.view && !activeTab.error) {
      const toolbarHeight = activeTab.htmlFullscreen ? 0 : getToolbarHeight(win, fullscreenChromeVisible, findBarOpen);
      activeTab.view.setBounds({
        x: 0,
        y: toolbarHeight,
        width,
        height: Math.max(0, height - toolbarHeight),
      });
    }
  }

  function activateTab(id) {
    const tab = tabs.get(id);
    if (!tab || !win || win.isDestroyed()) return;
    if (tab.group?.collapsed) updateTabGroup(tabs, tab.group.id, { collapsed: false });
    gestureController.noteTabSwitch();
    const prev = tabs.get(activeTabId);
    if (prev?.view && prev.id !== id) {
      stability.detachView(win, prev.view);
    }
    activeTabId = id;
    if (tab.kind === 'web' && tab.view && !tab.error) {
      win.contentView.addChildView(tab.view);
    }
    updateViewBounds();
    if (tab.kind === 'web' && tab.view && !tab.error) {
      tab.view.webContents.focus();
    } else {
      if (!IS_MAC) win.focus();
      win.webContents.focus();
    }
    sendState();
  }

  const navigationService = new NavigationService({
    focusExistingSettings(tab) {
      const existing = settingsTab(tabs);
      if (!existing || existing === tab) return false;
      activateTab(existing.id);
      return true;
    },
    showInternalEntry(tab) {
      if (tab.view && activeTabId === tab.id && !win.isDestroyed()) {
        stability.detachView(win, tab.view);
        if (!IS_MAC) win.focus();
        win.webContents.focus();
      }
    },
    showWebEntry(tab) {
      if (tab.view && activeTabId === tab.id && !win.isDestroyed() && !tab.error) {
        win.contentView.addChildView(tab.view);
        updateViewBounds();
        tab.view.webContents.focus();
      }
    },
    loadUrlInTab(tab, targetUrl) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.loadURL(targetUrl).catch((error) => { if (!isCanceledNavigation(error)) sendError('The page could not be opened.'); });
      }
    },
    restoreWebViewHistory(tab, webEntries, targetWcIdx) {
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      const targetUrl = webEntries[targetWcIdx]?.url || tab.url;
      if (!targetUrl) return;
      attachWebViewToTab(tab, targetUrl, { index: targetWcIdx, entries: webEntries });
    },
    onStateChanged: sendState,
  });

  const gestureOverlayManager = createGestureOverlayManager({
    getParentWin: () => win,
    getToolbarHeight: () => getToolbarHeight(win, fullscreenChromeVisible, findBarOpen),
    getAppearance: () => {
      const settings = store?.state?.settings || {};
      const highContrast = Boolean(settings.highContrast) || settings.theme === 'high-contrast';
      return {
        themeClass: highContrast ? 'palette-high-contrast-dark' : 'palette-night',
        accent: highContrast || settings.accentMode === 'theme' ? null : settings.accent,
        reduceMotion: Boolean(settings.reduceMotion),
      };
    },
  });

  const gestureController = new GestureController({
    getWin: () => win,
    getActiveTab: () => tabs.get(activeTabId),
    getNavigationService: () => navigationService,
    getToolbarHeight: () => getToolbarHeight(win, fullscreenChromeVisible, findBarOpen),
    getSettings: () => store?.state?.settings || {},
    isUiBlocked: () => Boolean(findBarOpen || soundManager.panelOpen(win) || isPanelOpen(win)),
    snapshotStore,
    overlayManager: gestureOverlayManager,
  });

  const mayCreateTab = stability.tabLimit(sendError);
  function createInternalTab(page) {
    if (page === 'settings') {
      const existing = settingsTab(tabs);
      if (existing) {
        activateTab(existing.id);
        return existing.id;
      }
    }
    if (!mayCreateTab(tabs.size)) return null;
    if (!INTERNAL_PAGES.has(page)) throw new TypeError('Unknown browser page.');
    const id = String(nextTabId++);
    const isHome = page === 'home';
    const tab = {
      id,
      view: null,
      kind: 'internal',
      page,
      url: isHome ? '' : `browser://${page}`,
      title: isHome ? 'Private tab' : page[0].toUpperCase() + page.slice(1),
      isLoading: false,
      loadingPhase: null,
      error: null,
      blockedRequestCount: 0,
      blockedByCategory: {},
      blockedDomains: new Set(),
      youtubeBlockedCount: 0,
      deniedPermissions: new Set(),
      seenRedirectUrls: new Set(),
      attemptedSubresourceUpgrades: new Set(),
      themeColor: null,
      metaThemeColor: null,
    };
    navigationService.ensureNav(tab, { initialInternalPage: page });
    if (isHome && tab.nav.timeline[0]) tab.nav.timeline[0].title = 'Private tab';
    tabs.set(id, tab);
    activateTab(id);
    return id;
  }

  function closeTab(id) {
    const tab = tabs.get(id);
    if (!tab) return;
    const wasActive = activeTabId === id;
    const next = wasActive && neighbourOnClose(tabs, id);
    if (wasActive && tab.view && !win.isDestroyed()) {
      stability.detachView(win, tab.view);
    }
    const viewToClose = tab.view;
    tab.view = null;
    snapshotStore.clearTab(id);
    tabs.delete(id);
    if (wasActive) activeTabId = undefined;
    if (viewToClose && !viewToClose.webContents.isDestroyed()) {
      viewToClose.webContents.close();
    }
    if (tabs.size === 0) {
      if (!win.isDestroyed()) win.close();
      return;
    }
    if (next) return activateTab(next.id);
    sendState();
  }

  function sendFindResult(_event, result) {
    if (findBarOpen && !win.isDestroyed()) {
      win.webContents.send('browser:find-result', {
        requestId: result.requestId, matchCount: result.matches,
        activeMatchOrdinal: result.activeMatchOrdinal,
      });
    }
  }

  function attachWebViewToTab(tab, initialTargetUrl, restorePayload = null) {
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        disableHtmlFullscreenWindowResize: IS_MAC,
        session: browsingSession(),
        autoplayPolicy: store.state.settings.blockAutoplay === false
          ? 'no-user-gesture-required'
          : 'document-user-activation-required',
      },
    });
    tab.view = view;
    tab.kind = 'web';
    tab.page = null;
    tab.isLoading = true;
    tab.loadingPhase = 'waiting';
    tab.failedNavigation = false;
    tab.error = null;
    const contents = view.webContents;
    pages.add(contents);
    contents.setZoomMode('isolated');
    contents.on('did-finish-load', () => {
      if (tab.view !== view || contents.isDestroyed()) return;
      contents.setZoomMode('isolated');
      void contents.setVisualZoomLevelLimits(1, 3).catch(() => {});
    });
    if (typeof contents.setWebRTCIPHandlingPolicy === 'function') {
      const policy = getEffectiveSitePolicy(initialTargetUrl, getShieldsSettings());
      contents.setWebRTCIPHandlingPolicy(policy.webrtcPolicy);
    }
    view.setBackgroundColor(getWindowBackgroundColor());
    tabsByWebContentsId.set(contents.id, tab);
    soundManager.attach(contents, win, () => activeTabId === tab.id, () => tab.view === view, true);
    contents.on('before-input-event', (event, input) => handleShortcut(event, input, contents, controller));
    contents.on('context-menu', (_e, params) => showPageContextMenu(contents, params, controller));
    contents.on('found-in-page', (event, result) => {
      if (activeTabId === tab.id && tab.view === view && tab.kind === 'web' && !tab.error) sendFindResult(event, result);
    });
    stability.handlePageOpens(contents, () => (
      !win.isDestroyed() && win.isFocused() && activeTabId === tab.id
      && tab.view === view && tab.kind === 'web' && !tab.error
    ), isAllowedNavigation, createTab);
    contents.on('will-navigate', (event, url) => {
      if (!isAllowedNavigation(url) && !isAllowedViewSource(url)) event.preventDefault();
    });
    contents.on('page-title-updated', (_e, title) => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      if (tab.kind !== 'web') return;
      tab.title = title || 'Private tab';
      navigationService.syncEntryMetadata(tab, { title: tab.title });
      sendState();
    });
    contents.on('did-change-theme-color', (_e, color) => {
      if (tab.kind !== 'web') return;
      tab.metaThemeColor = typeof color === 'string' && color.trim() ? color.trim() : null;
      tab.themeColor = tab.metaThemeColor;
      sendState();
    });
    contents.on('did-start-loading', () => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      if (tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 1500) return;
      if (tab.kind !== 'web') return;
      tab.malwareBlocked = null;
      const wasShowingError = Boolean(tab.error);
      tab.isLoading = true;
      tab.loadingPhase = 'waiting';
      tab.failedNavigation = false;
      tab.error = null;
      if (wasShowingError && activeTabId === tab.id && !win.isDestroyed()) {
        win.contentView.addChildView(view);
        updateViewBounds();
        contents.focus();
      }
      sendState();
    });
    const playerChanged = visible => {
      tab.htmlFullscreen = visible;
      if (visible) gestureController.cancelActive('fullscreen');
      updateViewBounds();
    };
    if (IS_MAC) {
      stability.trackPlayer(win, view, () =>
        activeTabId === tab.id && tab.view === view && tab.kind === 'web' && !tab.error, playerChanged);
    } else {
      contents.on('enter-html-full-screen', () => playerChanged(true));
      contents.on('leave-html-full-screen', () => playerChanged(false));
    }
    contents.on('did-stop-loading', () => {
      if (tab.view !== view || contents.isDestroyed() || tabs.get(tab.id) !== tab) return;
      if (tab.seenRedirectUrls.size > 200) tab.seenRedirectUrls.clear();
      if (tab.attemptedSubresourceUpgrades.size > 200) tab.attemptedSubresourceUpgrades.clear();
      if (tab.kind !== 'web') return;
      tab.isLoading = false;
      tab.loadingPhase = null;
      navigationService.reconcileStoppedLoad(tab, contents);
      gestureController.scheduleIdleCapture(tab, 260);
      sendState();
    });
    contents.on('did-start-navigation', (_e, navUrl, isInPlace, isMainFrame) => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      if (!isMainFrame) return;
      tab.topLevelUrl = navUrl;
      tab.blockedRequestCount = 0;
      tab.blockedByCategory = {};
      tab.blockedDomains = new Set();
      tab.youtubeBlockedCount = 0;
      tab.deniedPermissions = new Set();
      if (tab.kind === 'web' && !isInPlace) {
        tab.themeColor = null;
        tab.metaThemeColor = null;
      }
      if (typeof contents.setWebRTCIPHandlingPolicy === 'function') {
        contents.setWebRTCIPHandlingPolicy(getEffectiveSitePolicy(navUrl, getShieldsSettings()).webrtcPolicy);
      }
      sendState();
    });
    contents.on('did-navigate', () => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      tab.loadingPhase = tab.isLoading ? 'loading' : null;
      tab.topLevelUrl = contents.getURL();
      if (URL.canParse(tab.topLevelUrl)) rememberOrigin(controller.origins, new URL(tab.topLevelUrl));
      tab.pendingHttpFallback = null;
      navigationService.syncOnDidNavigate(tab, contents);
      sendState();
    });
    contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      if (!isMainFrame) return;
      tab.topLevelUrl = contents.getURL();
      tab.isLoading = false;
      tab.loadingPhase = null;
      navigationService.syncOnDidNavigate(tab, contents);
      navigationService.reconcileStoppedLoad(tab, contents);
      gestureController.scheduleIdleCapture(tab, 260);
      sendState();
    });
    contents.on('did-fail-load', (_e, errorCode, errorDesc, failingUrl, isMainFrame) => {
      if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
      if (isMainFrame && errorCode === -20 && tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 2000) return;
      if (isMainFrame && errorCode !== -3) {
        tab.failedNavigation = true;
        tab.isLoading = false;
        tab.loadingPhase = null;
        tab.error = describeNavigationError(errorCode, errorDesc, failingUrl || contents.getURL());
        tab.title = tab.error.title;
        if (activeTabId === tab.id && !win.isDestroyed()) {
          stability.detachView(win, view);
          win.webContents.focus();
        }
        sendState();
      }
    });
    contents.on('destroyed', () => {
      pages.delete(contents);
      tabsByWebContentsId.delete(contents.id);
      if (tab.view !== view) return;
      tabs.delete(tab.id);
      if (activeTabId === tab.id) {
        activeTabId = undefined;
        const next = tabs.values().next().value;
        if (next) activateTab(next.id);
        else if (!win.isDestroyed()) createInternalTab('home');
      }
      sendState();
    });

    if (activeTabId === tab.id) {
      activateTab(tab.id);
    }
    if (restorePayload && contents.navigationHistory?.restore) {
      contents.navigationHistory.restore(restorePayload).catch(() => {
        contents.loadURL(initialTargetUrl).catch((error) => { if (!isCanceledNavigation(error)) console.error('Private tab restore fallback error:', error); });
      });
    } else {
      contents.loadURL(initialTargetUrl).catch((error) => { if (!isCanceledNavigation(error)) console.error('Private tab unable to navigate:', error); });
    }
  }

  function createTab(address, existingId) {
    if (address === undefined && !existingId) return createInternalTab('home');
    if (typeof address !== 'string') throw new TypeError('A web tab requires an address.');
    const targetUrl = isAllowedViewSource(address) ? address : normalizeAddress(address, store.state.settings.searchEngine);
    if (!existingId && !mayCreateTab(tabs.size)) return null;
    const id = existingId || String(nextTabId++);
    const tab = {
      id,
      view: null,
      kind: 'web',
      title: 'Loading…',
      isLoading: true,
      loadingPhase: 'waiting',
      failedNavigation: false,
      error: null,
      blockedRequestCount: 0,
      blockedByCategory: {},
      blockedDomains: new Set(),
      youtubeBlockedCount: 0,
      deniedPermissions: new Set(),
      seenRedirectUrls: new Set(),
      attemptedSubresourceUpgrades: new Set(),
      themeColor: null,
      metaThemeColor: null,
    };
    navigationService.ensureNav(tab, { initialUrl: targetUrl, initialTitle: 'Loading…' });
    tabs.set(id, tab);
    attachWebViewToTab(tab, targetUrl);
    activateTab(id);
    return id;
  }

  function navigateActiveTab(address) {
    const tab = tabs.get(activeTabId);
    if (!tab) throw new Error('There is no active private tab.');
    const trimmed = address.trim();
    const targetUrl = isAllowedViewSource(trimmed) ? trimmed : normalizeAddress(address, store.state.settings.searchEngine);
    const prep = navigationService.prepareNavigateToWebUrl(tab, targetUrl);
    tab.pendingHttpFallback = null;
    tab.markNextNavigationInsecure = false;
    if (prep.strategy === 'recreate' && tab.view) {
      const oldView = tab.view;
      tab.view = null;
      if (!win.isDestroyed()) stability.detachView(win, oldView);
      tabsByWebContentsId.delete(oldView.webContents.id);
      if (!oldView.webContents.isDestroyed()) oldView.webContents.close();
      attachWebViewToTab(tab, targetUrl);
      return;
    }
    if (prep.strategy === 'create') {
      attachWebViewToTab(tab, targetUrl);
      return;
    }
    const contents = tab.view.webContents;
    contents.focus();
    if (prep.strategy === 'restoreThenLoad' && contents.navigationHistory?.restore) {
      void contents.navigationHistory.restore({ index: prep.precursorWcIndex, entries: prep.keptEntries })
        .catch(() => {})
        .finally(() => {
          if (!contents.isDestroyed()) contents.loadURL(targetUrl).catch((error) => { if (!isCanceledNavigation(error)) sendError('The page could not be opened.'); });
        });
      return;
    }
    return contents.loadURL(targetUrl).catch((error) => { if (!isCanceledNavigation(error)) sendError('The page could not be opened.'); });
  }

  const pipeline = {
    getRequestContext(details) {
      const contentsId = details.webContentsId ?? details.webContents?.id;
      const tab = tabsByWebContentsId.get(contentsId);
      const topLevelUrl = details.resourceType === 'mainFrame'
        ? details.url
        : tab?.topLevelUrl || tab?.view.webContents.getURL() || details.initiatorOrigin || details.referrer;
      const reqHost = getHostname(details.url);
      const allowInsecureHttp = details.resourceType === 'mainFrame'
        && Boolean(tab?.markNextNavigationInsecure || (tab?.insecureFallback && tab?.insecureFallbackHost && reqHost === tab.insecureFallbackHost));
      return {
        tab,
        statsTab: tab,
        topLevelUrl,
        allowInsecureHttp,
        seenRedirectUrls: tab?.seenRedirectUrls,
        attemptedSubresourceUpgrades: tab?.attemptedSubresourceUpgrades,
        malwareGuard,
        protectedSession,
        bypassedMalwareHosts: protectedSession ? null : bypassedMalwareHosts,
        settings: getShieldsSettings(),
        filterEngine,
        sanitizedUserAgent: cleanUa,
        primaryLocale: getPrimaryLocale(),
      };
    },
    onMalwareBlocked(details, outcome, ctx) {
      if (details.resourceType !== 'mainFrame' || !ctx.tab) return;
      const tab = ctx.tab;
      tab.malwareBlocked = { url: details.url, domain: outcome.domain, at: Date.now() };
      tab.failedNavigation = true;
      tab.isLoading = false;
      tab.loadingPhase = null;
      tab.error = {
        type: 'malware',
        title: 'Dangerous site blocked locally',
        description: `Blocked locally using Dino Malware Protection (${outcome.domain}).`,
        code: 'ERR_DINO_LOCAL_MALWARE_BLOCK',
        url: details.url,
        domain: outcome.domain,
        canBypassMalware: !protectedSession,
      };
      tab.title = tab.error.title;
      if (activeTabId === tab.id && !win.isDestroyed()) {
        stability.detachView(win, tab.view);
        win.webContents.focus();
      }
      sendState();
    },
    onBlocked(_details, outcome, ctx) {
      if (ctx.statsTab) {
        ctx.statsTab.blockedRequestCount = (ctx.statsTab.blockedRequestCount || 0) + 1;
        ctx.statsTab.blockedByCategory[outcome.category] = (ctx.statsTab.blockedByCategory[outcome.category] || 0) + 1;
        if (outcome.domain) ctx.statsTab.blockedDomains.add(outcome.domain);
        sendState();
      }
    },
    onRedirect(_details, outcome, ctx) {
      if (outcome.reason === 'https-first' && ctx.tab) ctx.tab.pendingHttpFallback = outcome.fallbackUrl;
    },
    onPipelineError,
  };

  const controller = {
    lock,
    isPrivate: true,
    win,
    origins: new Map(),
    get session() { return browsingSession(); },
    farbleSecret,
    tabs,
    tabsByWebContentsId,
    bypassedMalwareHosts,
    get activeTabId() { return activeTabId; },
    get findBarOpen() { return findBarOpen; },
    getActiveTab() { return tabs.get(activeTabId); },
    getToolbarHeight: () => getToolbarHeight(win, fullscreenChromeVisible, findBarOpen),
    getShieldsSettings,
    updateSiteShields(host, patch) {
      privateOverrides = sanitizeSiteOverrides({
        ...privateOverrides,
        // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
        [host]: { ...privateOverrides?.[host], ...patch },
      });
      sourceSettings = undefined;
      sendState();
    },
    getActiveWebSite() {
      const tab = tabs.get(activeTabId);
      if (tab?.kind !== 'web' || tab.error) return null;
      try {
        const u = new URL(tab.view.webContents.getURL());
        if (!['http:', 'https:'].includes(u.protocol)) return null;
        return { tab, url: u.href, host: u.hostname.toLowerCase() };
      } catch {
        return null;
      }
    },
    navigationService,
    gestureController,
    gestureOverlayManager,
    createTab,
    createInternalTab,
    pushHomeInActiveTab() {
      const active = tabs.get(activeTabId);
      if (active) navigationService.pushInternalPage(active, 'home');
      else createInternalTab('home');
    },
    activateTab,
    closeTab,
    navigateActiveTab,
    updateViewBounds,
    sendState,
    sendError,
    setFullscreenChromeVisible(visible) {
      fullscreenChromeVisible = Boolean(visible);
      updateViewBounds();
      sendState();
    },
    setFindOpen(open) {
      findBarOpen = Boolean(open);
      updateViewBounds();
    },
    switchTabByOffset(offset) {
      const ids = [...tabs.values()].filter((tab) => !tab.group?.collapsed).map((tab) => tab.id);
      if (ids.length < 2) return;
      const cur = Math.max(0, ids.indexOf(activeTabId));
      activateTab(ids[(cur + offset + ids.length) % ids.length]);
    },
  };

  const privWinWcId = win.webContents.id;
  privateWindowControllers.set(privWinWcId, controller);
  deps.traceWindow?.('window-open');

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUiUrl(url, UI_URL)) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => handleShortcut(event, input, win.webContents, controller));
  win.webContents.on('found-in-page', sendFindResult);
  win.on('resize', () => {
    gestureController.noteWindowResize();
    gestureOverlayManager.position();
    dismissPanels(win);
    updateViewBounds();
  });
  win.on('move', () => {
    gestureOverlayManager.position();
    dismissPanels(win);
  });
  win.on('minimize', () => {
    gestureController.cancelActive('minimize');
    dismissPanels(win);
  });
  win.on('blur', () => gestureController.cancelActive('blur'));
  win.on('maximize', sendState);
  win.on('unmaximize', sendState);
  win.on('enter-full-screen', () => {
    fullscreenChromeVisible = IS_MAC;
    updateViewBounds();
    sendState();
  });
  win.on('leave-full-screen', () => {
    fullscreenChromeVisible = false;
    updateViewBounds();
    sendState();
  });
  win.on('app-command', (_event, command) => {
    const tab = tabs.get(activeTabId);
    if (command === 'browser-backward' || command === 'browser-back' || command === 'back') {
      gestureController.navigateFromPlatformCommand(tab, 'back');
    } else if (command === 'browser-forward' || command === 'forward') {
      gestureController.navigateFromPlatformCommand(tab, 'forward');
    }
  });
  win.on('closed', () => {
    snapshotStore.clearAll();
    gestureController.cancelActive('window-closed');
    gestureOverlayManager.destroy();
    privateWindowControllers.delete(privWinWcId);
    deps.traceWindow?.('window-close');
    const openTabs = [...tabs.values()];
    tabs.clear();
    tabsByWebContentsId.clear();
    for (const tab of openTabs) tab.view = null;
    const pending = [...pages];
    if (lease) {
      void lease.retire(pending).catch(() => {
        // Never reassign a session on cleanup failure.
        console.warn('Private session cleanup failed. Partition discarded.');
      });
      lease = null;
    }
    for (const page of pending) if (!page.isDestroyed()) page.close();
  });

  win.loadFile(path.join(__dirname, '..', 'index.html')).catch((error) => {
    console.error('Could not load private window UI:', error);
  });
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('browser:library', privateLibrary());
    // A shortcut during startup may already have selected a tab before
    // the renderer subscribed to state updates.
    if (tabs.size) sendState();
    else createInternalTab('home');
  });

  void nativeTheme;

  return controller;
}

module.exports = {
  createPrivateWindowController,
};
