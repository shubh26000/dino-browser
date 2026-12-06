'use strict';

const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { BrowserWindow, WebContentsView, session, nativeTheme } = require('electron');
const { attachSessionPipeline } = require('./request-pipeline');
const { isShieldException, sanitizeUserAgentString } = require('../shields');
const { getHostname, getEffectiveSitePolicy } = require('./policy-store');
const {
  describeNavigationError,
  isAllowedNavigation,
  isAllowedViewSource,
  isTrustedUiUrl,
  normalizeAddress,
} = require('../navigation');

const INTERNAL_PAGES = new Set(['home', 'history', 'bookmarks', 'settings', 'shields', 'extensions', 'tab-search', 'downloads']);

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
    configurePermissionPolicy,
    handleShortcut,
    showBrowserMenu,
    showShieldsMenu,
    showPageContextMenu,
    getToolbarHeight,
    getWindowBackgroundColor,
    onPipelineError,
    privateWindowControllers,
  } = deps;

  const partition = `private-window-${randomUUID()}`;
  const privSession = session.fromPartition(partition);
  const farbleSecret = randomBytes(32);
  const bypassedMalwareHosts = new Set();
  const cleanUa = sanitizeUserAgentString(app.userAgentFallback);
  if (cleanUa) privSession.setUserAgent(cleanUa);
  configurePermissionPolicy(privSession);
  registerPrivacyPreload(privSession);

  const tabs = new Map();
  const tabsByWebContentsId = new Map();
  let activeTabId;
  let nextTabId = 1;
  let findBarOpen = false;
  let fullscreenChromeVisible = false;

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    icon: iconPath,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: getWindowBackgroundColor(),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.maximize();

  function getTabState(tab) {
    const url = tab.kind === 'internal' ? tab.url : tab.error?.url || tab.view.webContents.getURL();
    const shieldsActive = tab.kind === 'web'
      && store.state.settings.shieldsEnabled
      && !isShieldException(url, store.state.settings.shieldExceptions);
    return {
      id: tab.id,
      title: tab.error?.title || tab.title || 'Private tab',
      url,
      isLoading: tab.isLoading,
      loadingPhase: tab.loadingPhase,
      isBookmarked: false,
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
    const wc = activeTab?.kind === 'web' ? activeTab.view.webContents : null;
    win.webContents.send('browser:state', {
      tabs: [...tabs.values()].map(getTabState),
      recentlyClosedTabs: [],
      activeTabId,
      canGoBack: Boolean(wc && !wc.isDestroyed() && (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack())),
      canGoForward: Boolean(wc && !wc.isDestroyed() && (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward())),
      internalPage: activeTab?.kind === 'internal' ? activeTab.page : (activeTab?.error ? 'error' : null),
      error: activeTab?.error
        ? { ...activeTab.error, canUseHttpFallback: Boolean(activeTab.pendingHttpFallback) }
        : null,
      isMaximized: win.isMaximized(),
      isFullScreen: win.isFullScreen(),
      fullscreenChromeVisible,
      isPrivate: true,
    });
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
    if (activeTab?.kind === 'web' && !activeTab.error) {
      const toolbarHeight = getToolbarHeight(win, fullscreenChromeVisible, findBarOpen);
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
    const prev = tabs.get(activeTabId);
    if (prev?.kind === 'web' && prev.id !== id) {
      win.contentView.removeChildView(prev.view);
    }
    activeTabId = id;
    if (tab.kind === 'web' && !tab.error) {
      win.contentView.addChildView(tab.view);
    }
    updateViewBounds();
    if (tab.kind === 'web' && !tab.error) {
      tab.view.webContents.focus();
    } else {
      win.focus();
      win.webContents.focus();
    }
    sendState();
  }

  function createInternalTab(page) {
    if (!INTERNAL_PAGES.has(page)) throw new TypeError('Unknown browser page.');
    const id = String(nextTabId++);
    const isHome = page === 'home';
    tabs.set(id, {
      id,
      kind: 'internal',
      page,
      url: isHome ? '' : `browser://${page}`,
      title: isHome ? 'Private tab' : page[0].toUpperCase() + page.slice(1),
      isLoading: false,
    });
    activateTab(id);
    return id;
  }

  function closeTab(id) {
    const tab = tabs.get(id);
    if (!tab) return;
    const wasActive = activeTabId === id;
    if (wasActive && tab.kind === 'web' && !win.isDestroyed()) {
      win.contentView.removeChildView(tab.view);
    }
    tabs.delete(id);
    if (wasActive) activeTabId = undefined;
    if (tab.kind === 'web' && !tab.view.webContents.isDestroyed()) {
      tab.view.webContents.close();
    }
    if (tabs.size === 0) {
      if (!win.isDestroyed()) win.close();
      return;
    }
    if (wasActive) {
      const remaining = [...tabs.values()];
      if (remaining.length) activateTab(remaining[remaining.length - 1].id);
    }
    sendState();
  }

  function createTab(address, existingId) {
    if (address === undefined && !existingId) return createInternalTab('home');
    if (typeof address !== 'string') throw new TypeError('A web tab requires an address.');
    const id = existingId || String(nextTabId++);
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        partition,
        autoplayPolicy: store.state.settings.blockAutoplay === false
          ? 'no-user-gesture-required'
          : 'document-user-activation-required',
      },
    });
    const tab = {
      id,
      view,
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
    tabs.set(id, tab);

    const contents = view.webContents;
    if (typeof contents.setWebRTCIPHandlingPolicy === 'function') {
      const policy = getEffectiveSitePolicy(address, store.state.settings);
      contents.setWebRTCIPHandlingPolicy(policy.webrtcPolicy);
    }
    view.setBackgroundColor(getWindowBackgroundColor());
    tabsByWebContentsId.set(contents.id, tab);
    contents.on('before-input-event', (event, input) => handleShortcut(event, input, contents, controller));
    contents.on('context-menu', (_e, params) => showPageContextMenu(contents, params));
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedNavigation(url)) createTab(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (!isAllowedNavigation(url) && !isAllowedViewSource(url)) event.preventDefault();
    });
    contents.on('page-title-updated', (_e, title) => {
      tab.title = title || 'Private tab';
      sendState();
    });
    contents.on('did-change-theme-color', (_e, color) => {
      tab.metaThemeColor = typeof color === 'string' && color.trim() ? color.trim() : null;
      tab.themeColor = tab.metaThemeColor;
      sendState();
    });
    contents.on('did-start-loading', () => {
      if (tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 1500) return;
      tab.malwareBlocked = null;
      const wasShowingError = Boolean(tab.error);
      tab.isLoading = true;
      tab.loadingPhase = 'waiting';
      tab.failedNavigation = false;
      tab.error = null;
      if (wasShowingError && activeTabId === id && !win.isDestroyed()) {
        win.contentView.addChildView(view);
        updateViewBounds();
        contents.focus();
      }
      sendState();
    });
    contents.on('did-stop-loading', () => {
      tab.isLoading = false;
      tab.loadingPhase = null;
      if (tab.seenRedirectUrls.size > 200) tab.seenRedirectUrls.clear();
      if (tab.attemptedSubresourceUpgrades.size > 200) tab.attemptedSubresourceUpgrades.clear();
      sendState();
    });
    contents.on('did-start-navigation', (_e, navUrl, _inPlace, isMainFrame) => {
      if (!isMainFrame) return;
      tab.topLevelUrl = navUrl;
      tab.blockedRequestCount = 0;
      tab.blockedByCategory = {};
      tab.blockedDomains = new Set();
      tab.youtubeBlockedCount = 0;
      tab.deniedPermissions = new Set();
      tab.themeColor = null;
      tab.metaThemeColor = null;
      if (typeof contents.setWebRTCIPHandlingPolicy === 'function') {
        contents.setWebRTCIPHandlingPolicy(getEffectiveSitePolicy(navUrl, store.state.settings).webrtcPolicy);
      }
      sendState();
    });
    contents.on('did-navigate', () => {
      tab.loadingPhase = tab.isLoading ? 'loading' : null;
      tab.topLevelUrl = contents.getURL();
      tab.pendingHttpFallback = null;
      sendState();
    });
    contents.on('did-fail-load', (_e, errorCode, errorDesc, failingUrl, isMainFrame) => {
      if (isMainFrame && errorCode === -20 && tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 2000) return;
      if (isMainFrame && errorCode !== -3) {
        tab.failedNavigation = true;
        tab.isLoading = false;
        tab.loadingPhase = null;
        tab.error = describeNavigationError(errorCode, errorDesc, failingUrl || contents.getURL());
        tab.title = tab.error.title;
        if (activeTabId === id && !win.isDestroyed()) {
          win.contentView.removeChildView(view);
          win.webContents.focus();
        }
        sendState();
      }
    });
    contents.on('destroyed', () => {
      tabs.delete(id);
      tabsByWebContentsId.delete(contents.id);
      if (activeTabId === id) {
        activeTabId = undefined;
        const next = tabs.values().next().value;
        if (next) activateTab(next.id);
        else if (!win.isDestroyed()) createInternalTab('home');
      }
      sendState();
    });

    activateTab(id);
    const targetUrl = isAllowedViewSource(address) ? address : normalizeAddress(address, store.state.settings.searchEngine);
    contents.loadURL(targetUrl).catch((error) => console.error('Private tab unable to navigate:', error));
    return id;
  }

  function navigateActiveTab(address) {
    const tab = tabs.get(activeTabId);
    if (!tab) throw new Error('There is no active private tab.');
    const trimmed = address.trim();
    if (tab.kind === 'internal') return createTab(trimmed, tab.id);
    const contents = tab.view.webContents;
    tab.pendingHttpFallback = null;
    tab.markNextNavigationInsecure = false;
    contents.focus();
    const targetUrl = isAllowedViewSource(trimmed) ? trimmed : normalizeAddress(address, store.state.settings.searchEngine);
    return contents.loadURL(targetUrl).catch(() => sendError('The page could not be opened.'));
  }

  attachSessionPipeline(privSession, {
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
        bypassedMalwareHosts,
        settings: store.state.settings,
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
        canBypassMalware: true,
      };
      tab.title = tab.error.title;
      if (activeTabId === tab.id && !win.isDestroyed()) {
        win.contentView.removeChildView(tab.view);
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
  });

  const controller = {
    isPrivate: true,
    win,
    session: privSession,
    farbleSecret,
    tabs,
    tabsByWebContentsId,
    bypassedMalwareHosts,
    get activeTabId() { return activeTabId; },
    getActiveTab() { return tabs.get(activeTabId); },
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
    createTab,
    createInternalTab,
    activateTab,
    closeTab,
    navigateActiveTab,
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
      const ids = [...tabs.keys()];
      if (ids.length < 2) return;
      const cur = Math.max(0, ids.indexOf(activeTabId));
      activateTab(ids[(cur + offset + ids.length) % ids.length]);
    },
  };

  const privWinWcId = win.webContents.id;
  privateWindowControllers.set(privWinWcId, controller);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUiUrl(url, UI_URL)) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => handleShortcut(event, input, win.webContents, controller));
  win.on('resize', updateViewBounds);
  win.on('maximize', sendState);
  win.on('unmaximize', sendState);
  win.on('enter-full-screen', () => {
    fullscreenChromeVisible = false;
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
    if (tab?.kind !== 'web' || tab.view.webContents.isDestroyed()) return;
    const nav = tab.view.webContents.navigationHistory;
    if (command === 'browser-backward' || command === 'browser-back' || command === 'back') {
      if (nav?.canGoBack()) nav.goBack();
    } else if (command === 'browser-forward' || command === 'forward') {
      if (nav?.canGoForward()) nav.goForward();
    }
  });
  win.on('closed', () => {
    privateWindowControllers.delete(privWinWcId);
    const openTabs = [...tabs.values()];
    tabs.clear();
    tabsByWebContentsId.clear();
    for (const tab of openTabs) {
      if (tab.kind === 'web' && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.close();
      }
    }
    void privSession.clearStorageData().catch(() => {});
    void privSession.clearCache().catch(() => {});
    void privSession.clearAuthCache().catch(() => {});
  });

  win.loadFile(path.join(__dirname, '..', 'index.html')).catch((error) => {
    console.error('Could not load private window UI:', error);
  });
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('browser:library', { ...store.snapshot(), isPrivate: true });
    createInternalTab('home');
  });

  // Expose menu helpers cleanly
  void nativeTheme;
  void showBrowserMenu;
  void showShieldsMenu;

  return controller;
}

module.exports = {
  createPrivateWindowController,
};
