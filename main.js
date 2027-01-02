const { setImmediate } = require('node:timers');
const stability = require('./mac-stability');
const path = require('node:path');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const { randomBytes, randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  Menu,
  dialog,
  clipboard,
  safeStorage,
  session,
  nativeTheme,
  nativeImage,
  shell,
  contentTracing,
} = require('electron');
// Claim the profile before initializing the updater, IPC, or any browser UI.
// A duplicate packaged launch only notifies the original process and exits.
const SHOW_THEME_GALLERY = process.argv.includes('--theme-gallery') && !app.isPackaged;
const hasSingleInstanceLock = SHOW_THEME_GALLERY || app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.exit(0);

const { autoUpdater: windowsUpdater } = require('electron-updater');
const { BrowserStore, migrateLegacyProfileData } = require('./browser-store');
const { inspectUnpackedExtension } = require('./extension-manager');
const { reviewExtension } = require('./privacy/navigation-safety');
const { openVault, lockVault } = require('./privacy/vault-window');
const permissionEvents = [];

async function approveExtension(extension) {
  const reviewed = await reviewExtension(extension, inspectUnpackedExtension, options => dialog.showMessageBox(options));
  if (!reviewed) {
    store.updateExtension(extension.key, { enabled: false, electronId: null });
    return false;
  }
  Object.assign(extension, reviewed);
  return true;
}

const { resolveBrowserShortcut } = require('./keyboard-shortcuts');
const { cleanGroupName, orderTabs, readTabOrganization, updateTabGroup, neighbourOnClose, settingsTab } = require('./tab-organization');
const { cleanTrackingParameters, downloadWarning, sanitizeUserAgentString } = require('./shields');
const { PrivacyFilterEngine } = require('./privacy/filter-engine');
const { ListsManager } = require('./privacy/lists-manager');
const { MalwareGuard } = require('./privacy/malware-guard');
const { BreakageReporter } = require('./privacy/breakage-reporter');
const { createPrivateWindowController } = require('./privacy/private-window');
const { createMediaPermissionPolicy } = require('./privacy/media-permissions');
const { NavigationService, createNavState } = require('./navigation-gestures/navigation-service');
const { SnapshotStore } = require('./navigation-gestures/snapshot-store');
const { GestureController } = require('./navigation-gestures/gesture-controller');
const { createGestureOverlayManager } = require('./navigation-gestures/gesture-overlay');
const { createSoundManager } = require('./audio/manager');
const { setSoundPanel, soundPanelOwner } = require('./audio/sound-panel');
const { normalizeSound } = require('./audio/config');
const { deriveOriginSeed } = require('./privacy/farbling');
const { isYouTubeHostOrUrl } = require('./privacy/youtube-shields');
const { attachSessionPipeline } = require('./privacy/request-pipeline');
const {
  getEffectiveSitePolicy,
  getHostname,
  getSiteKey,
  resolveDnsResolverOptions,
  sanitizeSiteOverrides,
} = require('./privacy/policy-store');
const {
  describeNavigationError,
  isAllowedNavigation,
  isAllowedViewSource,
  isCanceledNavigation,
  isTrustedUiUrl,
  normalizeAddress,
  searchUrl,
} = require('./navigation');

const UI_URL = pathToFileURL(path.join(__dirname, 'index.html')).href;
const IS_MAC = process.platform === 'darwin';
const MAC_PREVIEW = IS_MAC && app.isPackaged && process.arch === 'arm64';
// Enable Squirrel only in a Developer ID build with a signed ZIP feed.
const MAC_SIGNED = MAC_PREVIEW && require('./package.json').dinoSignedMac === true;
const autoUpdater = IS_MAC ? require('electron').autoUpdater : windowsUpdater;
const SUPPORTS_APP_UPDATES = (process.platform === 'win32' && app.isPackaged) || MAC_PREVIEW;
let macInstaller;
const THEME_GALLERY_URL = pathToFileURL(path.join(__dirname, 'docs', 'design', 'theme-gallery.html')).href;
const TOAST_WINDOW_WIDTH = 440;
const TOAST_WINDOW_HEIGHT = 132;
const TOAST_WINDOW_MARGIN = 18;
const TOAST_DURATION_MS = 4000;
const PERF_PROBE_ARG = !app.isPackaged ? process.argv.find((arg) => arg.startsWith('--perf-probe=')) : null;
const PERF_PROBE_DIR = PERF_PROBE_ARG ? PERF_PROBE_ARG.slice('--perf-probe='.length) : null;
const PERF_DISABLE_PIPELINE = !app.isPackaged && process.argv.includes('--perf-disable-pipeline');
const PERF_NETLOG = Boolean(PERF_PROBE_DIR && process.argv.includes('--perf-netlog'));
const PERF_TRACE = Boolean(PERF_PROBE_DIR && process.argv.includes('--perf-trace'));
const EPHEMERAL_STORAGES = ['cookies', 'filesystem', 'indexdb', 'localstorage', 'serviceworkers', 'cachestorage', 'websql'];
const perfProbeState = PERF_PROBE_DIR ? {
  startedAt: Date.now(),
  eventLoop: (() => {
    const h = monitorEventLoopDelay({ resolution: 10 });
    h.enable();
    return h;
  })(),
  ipcCounts: {
    frameBootstrap: 0,
    getCosmetics: 0,
    youtubeStat: 0,
    sendState: 0,
    sendLibrary: 0,
    persistStore: 0,
    frameBootstrapMs: 0,
    getCosmeticsMs: 0,
    startupMs: {},
  },
  pipelineTimings: {
    onBeforeRequest: [],
    onBeforeSendHeaders: [],
    onHeadersReceived: [],
  },
  tracingActive: false,
  netLogActive: false,
} : null;
const BOOKMARK_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
const INTERNAL_PAGES = new Set(['home', 'history', 'bookmarks', 'settings', 'shields', 'extensions', 'tab-search', 'downloads']);
let BROWSER_SESSION_PARTITION = 'browser-session';
const LEGACY_SESSION_PARTITION = 'persist:browser';
const tabs = new Map();
const tabsByWebContentsId = new Map();
const shieldsUpdateTimers = new Map();
let shieldsStatsSaveTimer;
let librarySaveTimer;
let pendingNoteSave;
let activeToolbarMenu = null;
let lastClosedToolbarMenu = { kind: null, at: 0 };
const ANCHORED_PANEL_BLUR_GUARD_MS = 100;
let browserWindow;
let primaryReady = false;
const pendingLinks = [];
// Links received *after* close begins belong to the next window. Keep
// the previous queue intact until we know whether close was vetoed.
let closingLinks = null;
const windowLog = IS_MAC && hasSingleInstanceLock && !SHOW_THEME_GALLERY
  ? require('./mac-lifecycle').lifecycleLog(app.getPath('userData')) : null;
function traceWindow(event) {
  windowLog?.record(event, tabs.size, privateWindowControllers.size + (browserWindow && !browserWindow.isDestroyed() ? 1 : 0));
}

function queueLaunch(url, target = pendingLinks) {
  if (!url) return;
  if (target.length >= 12) {
    traceWindow('queue-full');
    return;
  }
  target.push(url);
  traceWindow('queued');
}
let toastWindow;
let shieldsPanelWindow;
let shieldsPanelReady = false;
let shieldsPanelOpenId = 0;
let shieldsPanelOpening = false;
let shieldsPanelLastPosition = null;
let toolbarPanelWindow;
let toolbarPanelReady = false;
let toolbarPanelOpenId = 0;
let toolbarPanelOpening = false;
let toolbarPanelMode = null;
let toolbarPanelLastPosition = null;
let toolbarPanelBookmarkState = null;
let toastTimer;
let toastOverlayReady = false;
let toastOverlaySentSequence = 0;
let toastOverlaySentAppearance = '';
let toastOverlayDisplayId = 0;
let toastSequence = 0;
let toastMessage;
let toastExpiresAt = 0;
let activeTabId;
let nextTabId = 1;
let store;
let storeReady;
let quitPhase = 'idle';
let restartOnQuit = false;
let extensionSupportRestartRequired = false;
const extensionInstallTickets = new Map();
const extensionRuntimeErrors = new Map();
const recentlyClosedTabs = [];
const activeDownloads = new Map();
const configuredDownloadSessions = new WeakSet();
let downloadBroadcastTimer;
let privacyFilterEngine = null;
let privacyListsManager = null;
let privacyMalwareGuard = null;
let privacyBreakageReporter = null;
const privateWindowControllers = new Map();
const soundManager = createSoundManager({
  isPrivateWindow: win => win !== browserWindow,
  allWindows: () => [browserWindow, ...Array.from(privateWindowControllers.values(), c => c.win)].filter(Boolean),
  getStore: () => store,
  save: () => persistAndSendLibrary({ errorMessage: 'Sound settings could not be saved.' }),
  getWindowForUi: (event) => {
    const panelOwner = soundPanelOwner(event);
    if (panelOwner) return { win: panelOwner, privateWindow: panelOwner !== browserWindow };
    const priv = assertTrustedUiSender(event);
    return { win: priv?.win || browserWindow, privateWindow: Boolean(priv) };
  },
});
const SESSION_FARBLE_SECRET = randomBytes(32);
const bypassedMalwareHosts = new Set();
const registeredPreloadSessions = new WeakSet();
const pendingForgetTimers = new Map();
const trackedOriginsBySiteKey = new Map();
let listUpdateTimer;
let pipelineErrorCount = 0;
let fullscreenChromeVisible = false;
let findBarOpen = false;
let updateStatus = {
  state: SUPPORTS_APP_UPDATES ? 'idle' : 'unsupported',
  currentVersion: app.getVersion(),
  availableVersion: null,
  percent: 0,
};
let updateCheckTimer;

function setUpdateStatus(state, details = {}) {
  updateStatus = {
    ...updateStatus,
    ...details,
    state,
    currentVersion: app.getVersion(),
  };
  if (browserWindow && !browserWindow.isDestroyed() && !browserWindow.webContents.isDestroyed()) {
    browserWindow.webContents.send('browser:update-status', updateStatus);
  }
  for (const { win } of privateWindowControllers.values()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('browser:update-status', updateStatus);
    }
  }
}

function configureWindowsUpdater() {

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = console;
  autoUpdater.on('checking-for-update', () => setUpdateStatus('checking'));
  autoUpdater.on('update-available', (info) => setUpdateStatus('downloading', {
    availableVersion: info.version,
    percent: 0,
  }));
  autoUpdater.on('update-not-available', () => setUpdateStatus('not-available', {
    availableVersion: null,
    percent: 0,
  }));
  autoUpdater.on('download-progress', (progress) => setUpdateStatus('downloading', {
    percent: Math.max(0, Math.min(100, Math.round(progress.percent || 0))),
  }));
  autoUpdater.on('update-downloaded', (info) => setUpdateStatus('downloaded', {
    availableVersion: info.version,
    percent: 100,
  }));
  autoUpdater.on('error', (error) => {
    console.error('Dino Browser update error:', error);
    const installing = updateStatus.state === 'installing';
    if (installing) quitPhase = 'idle';
    setUpdateStatus(installing ? 'install-error' : 'error', { error: error.message || 'Update failed.' });
  });

}

function configureAutoUpdater() {
  if (!SUPPORTS_APP_UPDATES) return;
  if (!IS_MAC) configureWindowsUpdater();
  if (MAC_SIGNED) {
    autoUpdater.on('error', error => setUpdateStatus('error', { error: error.message }));
    autoUpdater.on('update-not-available', () => setUpdateStatus('not-available'));
    autoUpdater.on('update-downloaded', () => setUpdateStatus('downloaded', { percent: 100 }));
  }
  updateCheckTimer = setTimeout(() => {
    if (store?.state.settings.autoUpdateApp !== false) {
      void checkForBrowserUpdates();
    }
  }, 15000);
  updateCheckTimer.unref?.();
  const interval = setInterval(() => {
    if (store?.state.settings.autoUpdateApp !== false) {
      void checkForBrowserUpdates();
    }
  }, 60 * 60 * 1000);
  interval.unref?.();
}

async function checkForBrowserUpdates() {
  if (!SUPPORTS_APP_UPDATES) return updateStatus;
  if (['checking', 'downloading', 'downloaded', 'installing'].includes(updateStatus.state)) return updateStatus;

  setUpdateStatus('checking', { error: null });
  try {
    if (MAC_PREVIEW) {
      const mac = require('./mac-update');
      const update = await mac.latest(app.getVersion(), MAC_SIGNED, macInstaller?.update);
      if (macInstaller && (!update || (update.version === macInstaller.update.version && update.digest !== macInstaller.update.digest))) {
        macInstaller = undefined;
      }
      if (!update) {
        setUpdateStatus('not-available', { availableVersion: null, percent: 0 });
      } else {
        setUpdateStatus('downloading', { availableVersion: update.version, percent: 0 });
        if (MAC_SIGNED) {
          autoUpdater.setFeedURL({ url: update.url, serverType: 'json' });
          autoUpdater.checkForUpdates();
        } else {
          const file = await mac.download(path.join(app.getPath('userData'), 'MacUpdates'), update,
            percent => setUpdateStatus('downloading', { percent }));
          const notify = macInstaller?.update.digest !== update.digest;
          macInstaller = { file, update };
          setUpdateStatus('installer-ready', { percent: 100 });
          if (notify) sendError('Dino ' + update.version + ' is ready. Open Settings → About to install.');
        }
      }
    } else {
      await autoUpdater.checkForUpdates();
    }
  } catch (error) {
    console.error('Unable to check for Dino Browser updates:', error);
    if (MAC_PREVIEW && !MAC_SIGNED && macInstaller) {
      const { file, update } = macInstaller;
      try {
        await require('./mac-update').verify(file, update);
        setUpdateStatus('installer-ready', { availableVersion: update.version, percent: 100, error: error.message });
        return updateStatus;
      } catch {
        macInstaller = undefined;
      }
    }
    setUpdateStatus('error', { error: error.message || 'Update check failed.' });
  }
  return updateStatus;
}

function getToolbarHeight() {
  if (!IS_MAC && browserWindow && !browserWindow.isDestroyed() && browserWindow.isFullScreen() && !fullscreenChromeVisible && !findBarOpen) {
    return 2;
  }
  const compact = store?.state.settings.density === 'compact';
  const hasBookmarks = (store?.state.bookmarks || []).some((entry) => (entry.folder || 'bar') === 'bar');
  const hasBookmarksBar = store?.state.settings.showBookmarksBar !== false && hasBookmarks;
  return (compact ? 112 : 124) - (hasBookmarksBar ? 0 : 30) + (findBarOpen ? 42 : 0);
}

function setFullscreenChromeVisible(visible) {
  const next = Boolean(visible);
  if (IS_MAC || fullscreenChromeVisible === next) return;
  fullscreenChromeVisible = next;
  updateViewBounds();
  sendState();
}

function getWindowBackgroundColor() {
  const theme = store?.state.settings.theme || 'system';
  if (['night', 'aurora', 'ember', 'green', 'dark'].includes(theme)) {
    // eslint-disable-next-line security/detect-object-injection -- Fixed palette keyed by the selected theme.
    return ({
      night: '#0b0f17', dark: '#0b0f17', aurora: '#0a1418', ember: '#15101a', green: '#0e1311',
    })[theme];
  }
  const useDark = theme === 'system' && nativeTheme.shouldUseDarkColors;
  return useDark ? '#0b0f17' : '#eef1f7';
}

function syncBackgroundColor() {
  const color = getWindowBackgroundColor();
  if (browserWindow && !browserWindow.isDestroyed()) {
    browserWindow.setBackgroundColor(IS_MAC ? '#00000000' : color);
  }
  for (const tab of tabs.values()) {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      tab.view.setBackgroundColor(color);
    }
  }
}

function getTabState(tab) {
  const url = tab.kind === 'internal'
    ? tab.url
    : tab.error?.url || tab.nav?.optimisticUrl || tab.view?.webContents.getURL() || tab.url || '';
  const shieldsActive = tab.kind === 'web' && getEffectiveSitePolicy(url, store.state.settings).shieldsActive;
  return {
    id: tab.id,
    ...readTabOrganization(tab),
    title: tab.error?.title || tab.title || 'New tab',
    url,
    isLoading: tab.isLoading,
    loadingPhase: tab.loadingPhase,
    isBookmarked: tab.kind === 'web'
      && Boolean(tab.view && !tab.view.webContents.isDestroyed())
      && store.state.bookmarks.some((bookmark) => bookmark.url === tab.view.webContents.getURL()),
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
    favicon: tab.favicon || null,
    isInsecureFallback: Boolean(tab.insecureFallback),
  };
}

function scheduleShieldsState(tab) {
  const contentsId = tab.view.webContents.id;
  if (shieldsUpdateTimers.has(contentsId)) return;
  const timer = setTimeout(() => {
    shieldsUpdateTimers.delete(contentsId);
    sendState();
  }, 250);
  shieldsUpdateTimers.set(contentsId, timer);
}

function scheduleShieldsStatsSave() {
  if (shieldsStatsSaveTimer) return;
  shieldsStatsSaveTimer = setTimeout(() => {
    shieldsStatsSaveTimer = undefined;
    void persistStore().then((saved) => {
      if (saved) sendLibrary();
    });
  }, 1000);
}

function recordDeniedPermission(webContents, permission) {
  if (!webContents || webContents.isDestroyed()) return;
  const tab = tabsByWebContentsId.get(webContents.id);
  if (tab && permission !== 'fullscreen') {
    tab.deniedPermissions ||= new Set();
    if (!tab.deniedPermissions.has(permission)) {
      tab.deniedPermissions.add(permission);
      scheduleShieldsState(tab);
    }
  }
}

const { configure: configurePermissionPolicy } = createMediaPermissionPolicy({
  getOwner(contents) {
    if (!contents || contents.isDestroyed()) return null;
    const regular = tabsByWebContentsId.get(contents.id);
    if (regular?.view?.webContents === contents && regular.kind === 'web' && !regular.error
      && browserWindow && !browserWindow.isDestroyed()) {
      return { win: browserWindow, active: activeTabId === regular.id };
    }
    for (const controller of privateWindowControllers.values()) {
      const tab = controller.tabsByWebContentsId.get(contents.id);
      if (tab?.view?.webContents === contents && tab.kind === 'web' && !tab.error && !controller.win.isDestroyed()) {
        return { win: controller.win, active: controller.activeTabId === tab.id };
      }
    }
    return null;
  },
  showPrompt: (win, options) => dialog.showMessageBox(win, options),
  reportDecision(contents, permission, allowed) {
    if (!tabsByWebContentsId.has(contents.id)) return;
    permissionEvents.unshift({ host: getHostname(contents.getURL()), permission, allowed });
    permissionEvents.length = Math.min(20, permissionEvents.length);
  },
  reportDenied: recordDeniedPermission,
});

function getDefaultDownloadDirectory() {
  return store?.state.settings.downloadPath || app.getPath('downloads');
}

function resolveUniqueSavePathSync(directory, rawFilename) {
  const sanitized = path.basename(rawFilename || 'download').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'download';
  const parsed = path.parse(sanitized);
  let candidate = path.join(directory, sanitized);
  let counter = 1;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Download directory chosen in the desktop process.
  while (fsSync.existsSync(candidate) && counter < 1000) {
    candidate = path.join(directory, `${parsed.name} (${counter})${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

function getDownloadsPayload() {
  return {
    downloads: store ? store.snapshot().downloads : [],
    defaultDownloadPath: getDefaultDownloadDirectory(),
  };
}

function sendDownloads() {
  if (browserWindow && !browserWindow.isDestroyed()) {
    browserWindow.webContents.send('browser:downloads', getDownloadsPayload());
  }
}

function scheduleDownloadsBroadcast() {
  if (downloadBroadcastTimer) return;
  downloadBroadcastTimer = setTimeout(() => {
    downloadBroadcastTimer = undefined;
    sendDownloads();
  }, 150);
}

function configureDownloadHandling(browserSession) {
  if (configuredDownloadSessions.has(browserSession)) return;
  configuredDownloadSessions.add(browserSession);
  browserSession.on('will-download', (_event, item) => {
    const id = randomUUID();
    const targetDir = getDefaultDownloadDirectory();
    const rawFilename = item.getFilename() || 'download';
    const warning = downloadWarning(rawFilename, item.getMimeType() || '');
    if (warning === 'disguised') {
      _event.preventDefault();
      sendError('Download blocked. The filename contains hidden text-direction controls.');
      return;
    }
    if (warning || store.state.settings.askDownloadLocation) {
      const safeName = path.basename(rawFilename).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'download';
      item.setSaveDialogOptions({
        defaultPath: path.join(targetDir, safeName),
        ...(warning ? {
          title: 'This file may run software. Save only if you trust the source.',
          message: 'This file may run software. Save only if you trust the source.',
          buttonLabel: 'Save anyway',
        } : {}),
      });
    } else {
      try {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Download directory chosen in the desktop process.
        fsSync.mkdirSync(targetDir, { recursive: true });
        item.setSavePath(resolveUniqueSavePathSync(targetDir, rawFilename));
      } catch (error) {
        console.error('Unable to prepare download folder:', error);
      }
    }

    const initialSavePath = item.getSavePath() || '';
    const record = store.recordDownload({
      id,
      filename: initialSavePath ? path.basename(initialSavePath) : rawFilename,
      url: item.getURL(),
      savePath: initialSavePath,
      mimeType: item.getMimeType() || '',
      totalBytes: Math.max(0, item.getTotalBytes() || 0),
      receivedBytes: Math.max(0, item.getReceivedBytes() || 0),
      state: 'progressing',
      paused: item.isPaused(),
      startTime: Date.now(),
    });
    if (!record) return;

    activeDownloads.set(id, item);
    sendDownloads();
    sendError(`Downloading ${record.filename}`);

    item.on('updated', (_updateEvent, state) => {
      const currentSavePath = item.getSavePath() || '';
      store.updateDownload(id, {
        filename: currentSavePath ? path.basename(currentSavePath) : (item.getFilename() || record.filename),
        savePath: currentSavePath,
        totalBytes: Math.max(0, item.getTotalBytes() || 0),
        receivedBytes: Math.max(0, item.getReceivedBytes() || 0),
        paused: item.isPaused(),
        state: state === 'interrupted' ? 'interrupted' : 'progressing',
      });
      scheduleDownloadsBroadcast();
    });

    item.once('done', (_doneEvent, state) => {
      activeDownloads.delete(id);
      const finalSavePath = item.getSavePath() || '';
      const finalFilename = finalSavePath ? path.basename(finalSavePath) : (item.getFilename() || record.filename);
      const normalizedState = ['completed', 'cancelled', 'interrupted'].includes(state) ? state : 'interrupted';
      store.updateDownload(id, {
        filename: finalFilename,
        savePath: finalSavePath,
        totalBytes: Math.max(0, item.getTotalBytes() || 0),
        receivedBytes: Math.max(0, item.getReceivedBytes() || 0),
        paused: false,
        state: normalizedState,
        endTime: Date.now(),
      });
      void persistAndSendLibrary();
      sendDownloads();
      if (normalizedState === 'completed') sendError(`Downloaded ${finalFilename}`);
      else if (normalizedState === 'interrupted') sendError(`Download interrupted: ${finalFilename}`);
    });
  });
}

function resolveOrigin(urlValue) {
  try {
    return new URL(urlValue).origin;
  } catch {
    return '';
  }
}

function findTabByOrigin(origin) {
  if (!origin) return undefined;
  return [...tabs.values()].find((candidate) => (
    candidate.kind === 'web'
    && candidate.view && !candidate.view.webContents.isDestroyed()
    && resolveOrigin(candidate.topLevelUrl || candidate.view.webContents.getURL()) === origin
  ));
}

function applyDnsSettings() {
  if (!store) return;
  try {
    app.configureHostResolver(resolveDnsResolverOptions(store.state.settings));
  } catch (error) {
    console.error('Unable to configure Secure DNS:', error);
  }
}

function getPrimaryLocale() {
  const raw = typeof app.getLocale === 'function' ? app.getLocale() : 'en-US';
  if (typeof raw !== 'string' || !raw.trim()) return 'en-US';
  return raw.includes('-') ? raw : `${raw}-US`;
}

function applyWebRtcPolicy(contents, targetUrl, settings = store?.state.settings) {
  if (!contents || contents.isDestroyed() || !store) return;
  const policy = getEffectiveSitePolicy(targetUrl || contents.getURL(), settings);
  if (typeof contents.setWebRTCIPHandlingPolicy === 'function') {
    contents.setWebRTCIPHandlingPolicy(policy.webrtcPolicy);
  }
}

function applyWebRtcPoliciesToAllTabs() {
  for (const controller of privateWindowControllers.values()) {
    for (const tab of controller.tabs.values()) {
      applyWebRtcPolicy(tab.view?.webContents, tab.topLevelUrl, controller.getShieldsSettings());
    }
  }
  for (const tab of tabs.values()) {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      applyWebRtcPolicy(tab.view.webContents, tab.topLevelUrl || tab.view.webContents.getURL());
    }
  }
}

function registerPrivacyPreload(targetSession) {
  if (!targetSession || registeredPreloadSessions.has(targetSession)) return;
  registeredPreloadSessions.add(targetSession);
  if (typeof targetSession.registerPreloadScript === 'function') {
    try {
      targetSession.registerPreloadScript({
        id: 'dino-page-safety',
        type: 'frame',
        filePath: path.join(__dirname, 'privacy', 'shared', 'page-safety.js'),
      });
      targetSession.registerPreloadScript({
        id: 'dino-privacy-cosmetic-preload',
        type: 'frame',
        filePath: path.join(__dirname, 'privacy', 'cosmetic-preload.js'),
      });
      targetSession.registerPreloadScript({
        id: 'dino-gesture-preload',
        type: 'frame',
        filePath: path.join(__dirname, 'privacy', 'gesture-preload.js'),
      });
      targetSession.registerPreloadScript({
        id: 'dino-sound-preload',
        type: 'frame',
        filePath: path.join(__dirname, 'audio', 'dsp.js'),
      });
    } catch (error) {
      console.error('Unable to register privacy preload script:', error);
    }
  }
}

function configurePrivacyListUpdater() {
  if (!privacyListsManager || !store) return;
  if (listUpdateTimer) clearInterval(listUpdateTimer);
  const runIfEnabled = async () => {
    if (!store?.state.settings.listUpdatesEnabled) return;
    await privacyListsManager.updateEnabledLists(store.state.settings);
    privacyFilterEngine?.updateFromSettings(store.state.settings, { force: true });
    privacyMalwareGuard?.reload(store.state.settings);
    sendLibrary();
  };
  const initialTimer = setTimeout(() => { void runIfEnabled(); }, 10000);
  initialTimer.unref?.();
  listUpdateTimer = setInterval(() => { void runIfEnabled(); }, 12 * 60 * 60 * 1000);
  listUpdateTimer.unref?.();
}

function recordTabSiteOrigin(tab, rawUrl) {
  if (!tab || typeof rawUrl !== 'string') return;
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return;
    const siteKey = getSiteKey(parsed.href);
    const origin = parsed.origin;
    if (!siteKey) return;
    const pending = pendingForgetTimers.get(siteKey);
    if (pending) {
      clearTimeout(pending.timer);
      pendingForgetTimers.delete(siteKey);
    }
    rememberOrigin(trackedOriginsBySiteKey, parsed);
    tab.activeSiteKey = siteKey;
    tab.activeOrigin = origin;
  } catch {
    // Ignore invalid URLs.
  }
}

function rememberOrigin(registry, url) {
  if (!['https:', 'http:'].includes(url.protocol)) return;
  const key = getSiteKey(url.href);
  if (!key) return;
  const origins = registry.get(key) || new Set();
  registry.delete(key);
  origins.delete(url.origin);
  origins.add(url.origin);
  if (origins.size > 64) origins.delete(origins.values().next().value);
  registry.set(key, origins);
  if (registry.size > 1024) registry.delete(registry.keys().next().value);
}

function hasOtherTabForSiteKey(siteKey, excludeTabId) {
  for (const candidate of tabs.values()) {
    if (candidate.id !== excludeTabId && candidate.kind === 'web' && candidate.activeSiteKey === siteKey) {
      return true;
    }
  }
  return false;
}

async function forgetSiteStorageNow(siteKey, origins, target) {
  try {
    const browserSession = target || session.fromPartition(BROWSER_SESSION_PARTITION);
    const storages = ['cookies', 'filesystem', 'indexdb', 'localstorage', 'shadercache', 'websql', 'serviceworkers', 'cachestorage'];
    for (const origin of origins) {
      await browserSession.clearStorageData({ origin, storages });
    }
    const allCookies = await browserSession.cookies.get({});
    for (const cookie of allCookies) {
      const domain = String(cookie.domain || '').replace(/^\./, '').toLowerCase();
      if (domain === siteKey || domain.endsWith(`.${siteKey}`)) {
        const cookieUrl = `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path || '/'}`;
        await browserSession.cookies.remove(cookieUrl, cookie.name).catch(() => {});
      }
    }
    if (!target && !hasOtherTabForSiteKey(siteKey, null)) {
      trackedOriginsBySiteKey.delete(siteKey);
    }
  } catch (error) {
    if (target) throw error;
    console.error('Unable to clear site storage on close:', error);
  }
}

function scheduleForgetSiteIfNeeded(siteKey, origin, excludeTabId) {
  if (!siteKey || !origin || !storeReady || !store) return;
  if (hasOtherTabForSiteKey(siteKey, excludeTabId)) return;
  const policy = getEffectiveSitePolicy(origin, store.state.settings);
  if (!policy.forgetOnClose) return;

  const existing = pendingForgetTimers.get(siteKey);
  if (existing) clearTimeout(existing.timer);
  const origins = new Set(trackedOriginsBySiteKey.get(siteKey) || []);
  origins.add(origin);
  const timer = setTimeout(() => {
    pendingForgetTimers.delete(siteKey);
    void forgetSiteStorageNow(siteKey, origins);
  }, 2000);
  timer.unref?.();
  pendingForgetTimers.set(siteKey, { timer, origins });
}

function configureRequestProtection() {
  configurePermissionPolicy(session.defaultSession);
  const browserSession = session.fromPartition(BROWSER_SESSION_PARTITION);
  const cleanUa = sanitizeUserAgentString(app.userAgentFallback);
  if (cleanUa) {
    app.userAgentFallback = cleanUa;
    session.defaultSession.setUserAgent(cleanUa);
    browserSession.setUserAgent(cleanUa);
  }
  configurePermissionPolicy(browserSession);
  configureDownloadHandling(browserSession);
  registerPrivacyPreload(browserSession);
  if (!privacyListsManager) {
    privacyListsManager = new ListsManager({ userDataDir: app.getPath('userData') });
  }
  if (!privacyBreakageReporter) {
    privacyBreakageReporter = new BreakageReporter({ userDataDir: app.getPath('userData') });
  }
  if (!privacyMalwareGuard) {
    privacyMalwareGuard = new MalwareGuard({ listsManager: privacyListsManager });
  }
  privacyMalwareGuard.reload(store.state.settings);
  if (!privacyFilterEngine) {
    privacyFilterEngine = new PrivacyFilterEngine({
      cacheDir: app.getPath('userData'),
      listsManager: privacyListsManager,
    });
    privacyFilterEngine.initSync(store.state.settings.customBlockedHosts, store.state.settings);
  } else {
    privacyFilterEngine.updateFromSettings(store.state.settings);
  }

  const pipelineDeps = {
    getRequestContext(details) {
      const contentsId = details.webContentsId ?? details.webContents?.id;
      const tab = tabsByWebContentsId.get(contentsId);
      const statsTab = tab || findTabByOrigin(details.initiatorOrigin || details.referrer);
      const topLevelUrl = details.resourceType === 'mainFrame'
        ? details.url
        : statsTab?.topLevelUrl || statsTab?.view.webContents.getURL() || details.initiatorOrigin || details.referrer;
      const reqHost = getHostname(details.url);
      const allowInsecureHttp = details.resourceType === 'mainFrame'
        && Boolean(tab?.markNextNavigationInsecure || (tab?.insecureFallback && tab?.insecureFallbackHost && reqHost === tab.insecureFallbackHost));
      return {
        tab,
        statsTab,
        topLevelUrl,
        allowInsecureHttp,
        seenRedirectUrls: tab?.seenRedirectUrls,
        attemptedSubresourceUpgrades: tab?.attemptedSubresourceUpgrades,
        malwareGuard: privacyMalwareGuard,
        bypassedMalwareHosts,
        settings: store.state.settings,
        filterEngine: privacyFilterEngine,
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
        description: `Blocked locally using Dino Malware Protection (${outcome.domain}). This URL was not sent to any remote Safe Browsing service.`,
        code: 'ERR_DINO_LOCAL_MALWARE_BLOCK',
        url: details.url,
        domain: outcome.domain,
        canBypassMalware: true,
      };
      tab.title = tab.error.title;
      if (activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed()) {
        stability.detachView(browserWindow, tab.view);
        browserWindow.webContents.focus();
      }
      sendState();
    },
    onBlocked(_details, outcome, ctx) {
      store.recordBlockedRequest(outcome.category || 'trackers');
      scheduleShieldsStatsSave();
      const statsTab = ctx.statsTab;
      if (statsTab) {
        statsTab.blockedRequestCount = (statsTab.blockedRequestCount || 0) + 1;
        statsTab.blockedByCategory ||= {};
        statsTab.blockedByCategory[outcome.category] = (statsTab.blockedByCategory[outcome.category] || 0) + 1;
        statsTab.blockedDomains ||= new Set();
        if (outcome.domain) statsTab.blockedDomains.add(outcome.domain);
        scheduleShieldsState(statsTab);
      }
    },
    onRedirect(_details, outcome, ctx) {
      if (outcome.reason === 'https-first' && ctx.tab) {
        ctx.tab.pendingHttpFallback = outcome.fallbackUrl;
      }
    },
    onPipelineError() {
      pipelineErrorCount += 1;
    },
    onMeasure: perfProbeState ? (stage, resourceType, ms) => {
      // eslint-disable-next-line security/detect-object-injection -- Internal request pipeline stage.
      const bucket = perfProbeState.pipelineTimings[stage];
      if (bucket && bucket.length < 15000) bucket.push({ rt: resourceType || 'other', ms });
    } : null,
  };

  if (!PERF_DISABLE_PIPELINE) {
    attachSessionPipeline(session.defaultSession, pipelineDeps);
    attachSessionPipeline(browserSession, pipelineDeps);
  }
  applyDnsSettings();
  configurePrivacyListUpdater();
  if (perfProbeState && PERF_NETLOG) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local performance probe output.
    fsSync.mkdirSync(PERF_PROBE_DIR, { recursive: true });
    void browserSession.netLog.startLogging(path.join(PERF_PROBE_DIR, 'netlog.json'), { captureMode: 'includeSensitive' })
      .then(() => { perfProbeState.netLogActive = true; })
      .catch(() => {});
  }
  if (perfProbeState && PERF_TRACE) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local performance probe output.
    fsSync.mkdirSync(PERF_PROBE_DIR, { recursive: true });
    void contentTracing.startRecording({
      included_categories: ['blink', 'v8', 'cc', 'gpu', 'media', 'netlog', 'devtools.timeline', 'toplevel'],
    }).then(() => { perfProbeState.tracingActive = true; }).catch(() => {});
  }
}

function getLibraryState() {
  const library = store.snapshot();
  library.extensions = library.extensions.map((extension) => {
    const { path: extensionPath, ...publicExtension } = extension;
    void extensionPath;
    return {
      ...publicExtension,
      runtimeError: extensionRuntimeErrors.get(extension.key) || null,
      status: extensionSupportRestartRequired
        ? 'restart-required'
        : (extension.enabled ? (extensionRuntimeErrors.has(extension.key) ? 'error' : 'active') : 'disabled'),
    };
  });
  library.extensionSupportRestartRequired = extensionSupportRestartRequired;
  const wallpaperPath = library.startPage.wallpaperPath;
  delete library.startPage.wallpaperPath;
  if (wallpaperPath) {
    try {
      library.startPage.wallpaperUrl = pathToFileURL(wallpaperPath).href;
    } catch {
      library.startPage.wallpaperUrl = null;
    }
  } else {
    library.startPage.wallpaperUrl = null;
  }
  return library;
}

function decodeImportedText(value) {
  return value
    .replace(/&#x([0-9a-f]{1,6});/gi, (match, code) => {
      const number = Number.parseInt(code, 16);
      return number <= 0x10ffff ? String.fromCodePoint(number) : match;
    })
    .replace(/&#(\d{1,7});/g, (match, code) => {
      const number = Number.parseInt(code, 10);
      return number <= 0x10ffff ? String.fromCodePoint(number) : match;
    })
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function parseBookmarkImport(contents, extension) {
  const entries = [];
  if (extension === '.json') {
    let parsed;
    try { parsed = JSON.parse(contents); } catch (error) {
      throw new Error('The selected bookmarks JSON could not be parsed.', { cause: error });
    }
    const root = parsed?.roots ?? parsed;
    if (!root || typeof root !== 'object') {
      throw new TypeError('The bookmarks JSON must contain an object or array.');
    }
    const pending = [root];
    let examined = 0;
    while (pending.length && entries.length < 2000 && examined < 50000) {
      const item = pending.pop();
      examined += 1;
      if (!item || typeof item !== 'object') continue;
      const plainBookmark = item.type === undefined && typeof item.title === 'string';
      if ((item.type === 'url' || plainBookmark) && typeof item.url === 'string') {
        const title = plainBookmark ? item.title : item.name;
        entries.push({ title: typeof title === 'string' ? title : item.url, url: item.url });
        continue;
      }
      const children = Array.isArray(item) ? item
        : Array.isArray(item.children) ? item.children : Object.values(item);
      // The stack pops the last item first. Preserve the export's folder order.
      for (const child of children.reverse()) {
        if (child?.type === 'folder' && Array.isArray(child.children) && !child.children.length) continue;
        if (child && typeof child === 'object') pending.push(child);
      }
    }
    return entries;
  }

  const anchorPattern = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;
  for (const match of contents.matchAll(anchorPattern)) {
    if (entries.length >= 2000) break;
    const rawUrl = match[1] ?? match[2] ?? match[3] ?? '';
    const title = decodeImportedText((match[4] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
    entries.push({ title: title || rawUrl, url: decodeImportedText(rawUrl) });
  }
  if (!entries.length) throw new Error('No HTTP or HTTPS bookmarks were found in that file.');
  return entries;
}

function privateLibrary() {
  const data = getLibraryState();
  return { ...data, sound: normalizeSound(), isPrivate: true, history: [], lastSession: { tabs: [], activeIndex: 0 } };
}

// Only send shared preferences and bookmarks on preference changes.
const lastBookmarkState = new WeakMap();
function refreshPrivateBookmarks() {
  if (!privateWindowControllers.size) return;
  const { bookmarks, settings } = store.state;
  const current = { bookmarks, settings };
  let snapshot;
  for (const controller of privateWindowControllers.values()) {
    const { win } = controller;
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    if (require('node:util').isDeepStrictEqual(lastBookmarkState.get(controller), current)) continue;
    snapshot ??= globalThis.structuredClone(current);
    lastBookmarkState.set(controller, snapshot);
    win.webContents.send('browser:bookmark-state', snapshot);
    controller.updateViewBounds();
    controller.sendState();
  }
}

function sendLibrary() {
  if (perfProbeState) perfProbeState.ipcCounts.sendLibrary += 1;
  if (browserWindow && !browserWindow.isDestroyed()) {
    browserWindow.webContents.send('browser:library', getLibraryState());
  }
  refreshPrivateBookmarks();
}

function sendError(message) {
  if (browserWindow && !browserWindow.isDestroyed()) {
    browserWindow.webContents.send('browser:error', message);
  }
}

async function persistStore({ notifyOnFailure = true } = {}) {
  if (perfProbeState) perfProbeState.ipcCounts.persistStore += 1;
  try {
    await store.save();
    return true;
  } catch (error) {
    console.error('Unable to save browser data:', error);
    if (notifyOnFailure) sendError('Could not save browser data. Your latest changes may be lost.');
    return false;
  }
}

function scheduleLibrarySave() {
  if (librarySaveTimer) return;
  librarySaveTimer = setTimeout(() => {
    librarySaveTimer = undefined;
    void persistStore().then((saved) => {
      if (saved) sendLibrary();
    });
  }, 1200);
}

async function persistAndSendLibrary({ errorMessage } = {}) {
  if (librarySaveTimer) {
    clearTimeout(librarySaveTimer);
    librarySaveTimer = undefined;
  }
  const saved = await persistStore({ notifyOnFailure: !errorMessage });
  sendLibrary();
  sendState();
  if (!saved && errorMessage) throw new Error(errorMessage);
  return saved;
}

const snapshotStore = new SnapshotStore();

const navigationService = new NavigationService({
  focusExistingSettings(tab) {
    const existing = settingsTab(tabs);
    if (!existing || existing === tab) return false;
    activateTab(existing.id);
    return true;
  },
  showInternalEntry(tab) {
    if (tab.view && activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed()) {
      stability.detachView(browserWindow, tab.view);
      if (!IS_MAC) browserWindow.focus();
      browserWindow.webContents.focus();
    }
    syncToastOverlay();
  },
  showWebEntry(tab) {
    if (tab.view && activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed() && !tab.error) {
      browserWindow.contentView.addChildView(tab.view);
      updateViewBounds();
      tab.view.webContents.focus();
    }
    syncToastOverlay();
  },
  loadUrlInTab(tab, targetUrl) {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      tab.view.webContents.loadURL(targetUrl).catch((error) => {
        if (isCanceledNavigation(error)) return;
        console.error('Unable to navigate:', error);
        sendError('The page could not be opened.');
      });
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
  getParentWin: () => quitPhase === 'ready' ? null : browserWindow,
  getToolbarHeight,
  getAppearance: toastAppearance,
});

const gestureController = new GestureController({
  getWin: () => browserWindow,
  getActiveTab: () => tabs.get(activeTabId),
  getNavigationService: () => navigationService,
  getToolbarHeight,
  getSettings: () => store?.state?.settings || {},
  isUiBlocked: () => Boolean(
    findBarOpen
    || soundManager.panelOpen(browserWindow)
    || panelIsVisible(shieldsPanelWindow, browserWindow)
    || panelIsVisible(toolbarPanelWindow, browserWindow)
  ),
  snapshotStore,
  overlayManager: gestureOverlayManager,
});

function sendState() {
  if (perfProbeState) perfProbeState.ipcCounts.sendState += 1;
  if (!browserWindow || browserWindow.isDestroyed()) {
    return;
  }

  const activeTab = tabs.get(activeTabId);
  browserWindow.webContents.send('browser:state', {
    tabs: [...tabs.values()].map(getTabState),
    recentlyClosedTabs: recentlyClosedTabs.map(({ restoreId, url, title }) => ({ restoreId, url, title })),
    activeTabId,
    canGoBack: navigationService.canGoBack(activeTab),
    canGoForward: navigationService.canGoForward(activeTab),
    internalPage: activeTab?.kind === 'internal'
      ? activeTab.page
      : activeTab?.error ? 'error' : null,
    error: activeTab?.error
      ? { ...activeTab.error, canUseHttpFallback: Boolean(activeTab.pendingHttpFallback) }
      : null,
    isMaximized: browserWindow.isMaximized(),
    isFullScreen: browserWindow.isFullScreen() || (IS_MAC && browserWindow.isSimpleFullScreen()),
    fullscreenChromeVisible,
  });
  syncToastOverlay();
  if (panelIsVisible(shieldsPanelWindow, browserWindow)) {
    syncShieldsPanelData();
  }
  soundManager.refresh(browserWindow);
}

function toastAppearance() {
  const settings = store?.state.settings || {};
  const requestedTheme = settings.theme || 'night';
  const resolvedTheme = requestedTheme === 'system'
    ? (nativeTheme.shouldUseDarkColors ? 'night' : 'daylight')
    : requestedTheme === 'dark' ? 'night'
      : requestedTheme === 'light' ? 'daylight' : requestedTheme;
  const useDark = ['night', 'aurora', 'ember', 'green'].includes(resolvedTheme)
    || (resolvedTheme === 'high-contrast' && nativeTheme.shouldUseDarkColors);
  const highContrast = Boolean(settings.highContrast) || resolvedTheme === 'high-contrast';
  const themeClass = highContrast
    ? (useDark ? 'palette-high-contrast-dark' : 'palette-high-contrast')
    : `palette-${resolvedTheme}`;
  return {
    themeClass,
    accent: highContrast || settings.accentMode === 'theme' ? null : settings.accent,
    reduceMotion: Boolean(settings.reduceMotion),
  };
}

function positionToastWindow() {
  if (!browserWindow || browserWindow.isDestroyed() || !toastWindow || toastWindow.isDestroyed()) return;
  const bounds = browserWindow.getBounds();
  toastWindow.setBounds({
    x: Math.round(bounds.x + bounds.width - TOAST_WINDOW_WIDTH - TOAST_WINDOW_MARGIN),
    y: Math.round(bounds.y + bounds.height - TOAST_WINDOW_HEIGHT - TOAST_WINDOW_MARGIN),
    width: TOAST_WINDOW_WIDTH,
    height: TOAST_WINDOW_HEIGHT,
  });
}

function createToastWindow() {
  if (!browserWindow || browserWindow.isDestroyed() || toastWindow) return;
  toastOverlayReady = false;
  toastOverlaySentSequence = 0;
  toastOverlaySentAppearance = '';
  toastWindow = new BrowserWindow({
    parent: browserWindow,
    width: TOAST_WINDOW_WIDTH,
    height: TOAST_WINDOW_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: IS_MAC,
    focusable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hiddenInMissionControl: IS_MAC,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'toast-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  toastWindow.setMenuBarVisibility(false);
  toastWindow.setIgnoreMouseEvents(true);
  toastWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  toastWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  const toast = toastWindow;
  toast.on('closed', () => {
    if (toast !== toastWindow) return;
    toastWindow = undefined;
    toastOverlayReady = false;
    toastOverlaySentSequence = 0;
  });
  positionToastWindow();
  void toast.loadFile(path.join(__dirname, 'toast.html')).catch((error) => {
    if (toast !== toastWindow || toast.isDestroyed()) return;
    console.error('Could not load the toast overlay:', error);
    toast.destroy();
  });
}

function getPanelOwner(panel) {
  if (!panel || panel.isDestroyed()) return null;
  const owner = panel.getParentWindow();
  return owner && !owner.isDestroyed() ? owner : null;
}

function getPrivateController(win) {
  return win && !win.isDestroyed() ? privateWindowControllers.get(win.webContents.id) : undefined;
}

function panelIsVisible(panel, owner) {
  return Boolean(owner && getPanelOwner(panel) === owner && panel.isVisible());
}

function dismissOwnedPanels(owner) {
  if (getPanelOwner(shieldsPanelWindow) === owner) hideShieldsPanel();
  if (getPanelOwner(toolbarPanelWindow) === owner) hideToolbarPanel();
}

function getShieldsPanelPayload() {
  if (!storeReady || !store) return null;
  const priv = getPrivateController(getPanelOwner(shieldsPanelWindow));
  const settings = priv ? priv.getShieldsSettings() : store.state.settings;
  const active = priv ? priv.getActiveWebSite() : getActiveWebSite();
  if (!active) {
    return { settings, site: null, isPrivate: Boolean(priv) };
  }
  const policy = getEffectiveSitePolicy(active.url, settings);
  return {
    settings,
    isPrivate: Boolean(priv),
    site: {
      host: active.host,
      url: active.url,
      siteEnabled: policy.shieldsActive,
      policy,
      blockedRequestCount: active.tab.blockedRequestCount || 0,
      blockedByCategory: { ...(active.tab.blockedByCategory || {}) },
      blockedDomains: [...(active.tab.blockedDomains || [])].slice(0, 20),
      youtubeBlockedCount: active.tab.youtubeBlockedCount || 0,
      deniedPermissions: [...(active.tab.deniedPermissions || [])],
    },
  };
}

function syncShieldsPanelData() {
  if (!shieldsPanelWindow || shieldsPanelWindow.isDestroyed() || !shieldsPanelReady) return;
  const payload = getShieldsPanelPayload();
  if (payload) {
    shieldsPanelWindow.webContents.send('shields-panel:data', {
      ...payload,
      openId: shieldsPanelOpenId,
      reduceMotion: Boolean(store.state.settings.reduceMotion),
    });
  }
}

function positionAnchoredPanel(panel, position, preferredWidth, preferredHeight) {
  const owner = getPanelOwner(panel);
  if (!owner) return;
  const bounds = owner.getContentBounds();
  const width = Math.max(1, Math.min(preferredWidth, bounds.width - 16));
  const anchorX = Number.isFinite(position?.x) ? position.x : bounds.width - width - 16;
  const anchorY = Number.isFinite(position?.y) ? position.y : (getPrivateController(owner)?.getToolbarHeight() ?? getToolbarHeight());
  const top = Math.round(Math.max(36, Math.min(bounds.height - 128, anchorY)));
  const next = {
    x: Math.round(bounds.x + Math.max(8, Math.min(bounds.width - width - 8, anchorX))),
    y: bounds.y + top,
    width,
    height: Math.max(1, Math.min(bounds.height - top - 8, Math.ceil(preferredHeight))),
  };
  const previous = panel.getBounds();
  if (next.x !== previous.x || next.y !== previous.y || next.width !== previous.width || next.height !== previous.height) {
    panel.setBounds(next);
  }
}

function positionShieldsPanel(height = 540) {
  positionAnchoredPanel(shieldsPanelWindow, shieldsPanelLastPosition, 372, height);
}

function hideShieldsPanel(fromBlur = false) {
  const owner = getPanelOwner(shieldsPanelWindow);
  if (!owner || (!shieldsPanelOpening && !shieldsPanelWindow.isVisible())) return;
  shieldsPanelOpening = false;
  shieldsPanelWindow.hide();
  if (fromBlur) lastClosedToolbarMenu = { kind: 'shields', ownerId: owner.id, at: Date.now() };
  owner.webContents.send('browser:toolbar-menu-closed', 'shields');
}

function createShieldsPanelWindow(owner) {
  const panel = new BrowserWindow({
    parent: owner,
    acceptFirstMouse: IS_MAC,
    fullscreenable: false,
    width: 372,
    height: 510,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hiddenInMissionControl: IS_MAC,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'shields-panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  shieldsPanelWindow = panel;
  shieldsPanelWindow.setMenuBarVisibility(false);
  shieldsPanelWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  shieldsPanelWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  shieldsPanelWindow.on('blur', () => {
    if (shieldsPanelWindow === panel) hideShieldsPanel(true);
  });
  const cancelOpening = () => {
    if (shieldsPanelWindow === panel && shieldsPanelOpening) hideShieldsPanel();
  };
  owner.on('blur', cancelOpening);
  shieldsPanelWindow.on('closed', () => {
    owner.removeListener('blur', cancelOpening);
    if (shieldsPanelWindow !== panel) return;
    if (shieldsPanelOpening && !owner.isDestroyed()) owner.webContents.send('browser:toolbar-menu-closed', 'shields');
    shieldsPanelWindow = undefined;
    shieldsPanelReady = false;
    shieldsPanelOpening = false;
  });
  void shieldsPanelWindow.loadFile(path.join(__dirname, 'shields-panel.html')).catch((error) => {
    console.error('Could not load Shields panel:', error);
    if (!panel.isDestroyed()) panel.destroy();
  });
}

function assertTrustedShieldsPanelSender(event) {
  const owner = getPanelOwner(shieldsPanelWindow);
  if (!owner || event.sender !== shieldsPanelWindow.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Unauthorized Shields panel request.');
  }
  return owner;
}

ipcMain.on('shields-panel:ready', (event) => {
  if (!shieldsPanelWindow || event.sender !== shieldsPanelWindow.webContents) return;
  shieldsPanelReady = true;
  syncShieldsPanelData();
});
ipcMain.on('shields-panel:layout', (event, openId, height) => {
  if (openId !== shieldsPanelOpenId || !Number.isFinite(height) || height <= 0) return;
  const panel = shieldsPanelWindow;
  if (!getPanelOwner(panel) || event.sender !== panel.webContents || event.senderFrame !== event.sender.mainFrame) return;
  if (!shieldsPanelOpening && !panel.isVisible()) return;
  positionShieldsPanel(height);
  if (shieldsPanelOpening) {
    if (IS_MAC && !getPanelOwner(panel).isFocused()) return hideShieldsPanel();
    shieldsPanelOpening = false;
    panel.show();
    panel.webContents.send('shields-panel:shown', openId);
  }
});
ipcMain.on('shields-panel:close', (event) => {
  assertTrustedShieldsPanelSender(event);
  hideShieldsPanel();
});
ipcMain.handle('shields-panel:set-site-shields', (event, enabled) => {
  const owner = assertTrustedShieldsPanelSender(event);
  const priv = getPrivateController(owner);
  if (priv) {
    const site = priv.getActiveWebSite();
    if (site) {
      const mode = enabled ? (priv.getShieldsSettings().shieldsMode === 'aggressive' ? 'aggressive' : 'standard') : 'off';
      priv.updateSiteShields(site.host, { mode });
      site.tab.view.webContents.reload();
    }
  } else {
    setActiveSiteShields(Boolean(enabled));
  }
  syncShieldsPanelData();
  return getShieldsPanelPayload();
});
ipcMain.handle('shields-panel:set-site-override', (event, payload) => {
  const owner = assertTrustedShieldsPanelSender(event);
  if (payload && typeof payload.host === 'string' && payload.patch && typeof payload.patch === 'object') {
    const priv = getPrivateController(owner);
    const site = priv?.getActiveWebSite();
    if (!priv) {
      setSiteOverrideForHost(payload.host, payload.patch, payload.reload !== false);
    } else if (site?.host === payload.host) {
      priv.updateSiteShields(site.host, payload.patch);
      if (payload.reload !== false) site.tab.view.webContents.reload();
    }
  }
  syncShieldsPanelData();
  return getShieldsPanelPayload();
});
ipcMain.handle('shields-panel:update-global', (event, payload) => {
  const owner = assertTrustedShieldsPanelSender(event);
  if (payload && payload.patch && typeof payload.patch === 'object') {
    saveToolbarMenuSettings(payload.patch, Boolean(payload.reload), getPrivateController(owner));
  }
  syncShieldsPanelData();
  return getShieldsPanelPayload();
});
ipcMain.handle('shields-panel:open-internal', (event, payload) => {
  const owner = assertTrustedShieldsPanelSender(event);
  const priv = getPrivateController(owner);
  hideShieldsPanel();
  const page = INTERNAL_PAGES.has(payload?.page) ? payload.page : 'shields';
  (priv?.createInternalTab || createInternalTab)(page);
  if (payload?.anchor) {
    setTimeout(() => {
      if (!owner.isDestroyed()) {
        owner.webContents.send('browser:scroll-internal', String(payload.anchor));
      }
    }, 80);
  }
  return true;
});

function showToastOverlay(message) {
  toastMessage = message.trim().replace(/\s+/g, ' ').slice(0, 220);
  if (!toastMessage) return false;
  toastSequence += 1;
  toastExpiresAt = Date.now() + TOAST_DURATION_MS;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage = undefined;
    toastExpiresAt = 0;
    toastWindow?.hide();
  }, TOAST_DURATION_MS);
  syncToastOverlay();
  return true;
}

function syncToastOverlay() {
  if (quitPhase !== 'idle' || !toastMessage || Date.now() >= toastExpiresAt || !browserWindow || browserWindow.isDestroyed()) {
    toastWindow?.hide();
    return;
  }
  const activeTab = tabs.get(activeTabId);
  const pageIsVisible = activeTab?.kind === 'web' && !activeTab.error;
  if (!pageIsVisible || browserWindow.isMinimized()) {
    toastWindow?.hide();
    return;
  }
  if (!toastWindow) createToastWindow();
  if (!toastWindow || toastWindow.isDestroyed()) return;
  positionToastWindow();
  const appearance = toastAppearance();
  const appearanceSignature = JSON.stringify(appearance);
  if (toastOverlayReady && (
    toastOverlaySentSequence !== toastSequence
    || toastOverlaySentAppearance !== appearanceSignature
  )) {
    toastOverlaySentSequence = toastSequence;
    toastOverlaySentAppearance = appearanceSignature;
    toastOverlayDisplayId += 1;
    toastWindow.webContents.send('toast:show', {
      message: toastMessage,
      sequence: toastOverlayDisplayId,
      ...appearance,
    });
  } else if (toastOverlayReady && !toastWindow.isVisible()) {
    toastWindow.showInactive();
  }
}

ipcMain.handle('browser:show-toast', (event, message) => {
  assertTrustedUiSender(event);
  if (typeof message !== 'string' || message.length > 2000) return false;
  return showToastOverlay(message);
});

ipcMain.on('toast:ready', (event) => {
  if (!toastWindow || event.sender !== toastWindow.webContents) return;
  toastOverlayReady = true;
  syncToastOverlay();
  if (shieldsPanelWindow && !shieldsPanelWindow.isDestroyed() && shieldsPanelWindow.isVisible()) {
    syncShieldsPanelData();
  }
  if (toolbarPanelWindow && !toolbarPanelWindow.isDestroyed() && toolbarPanelWindow.isVisible()) {
    syncToolbarPanelData();
  }
});

ipcMain.on('toast:painted', (event, sequence) => {
  if (!toastWindow || event.sender !== toastWindow.webContents || sequence !== toastOverlayDisplayId) return;
  if (Date.now() >= toastExpiresAt || browserWindow?.isMinimized()) return;
  const activeTab = tabs.get(activeTabId);
  if (activeTab?.kind === 'web' && !activeTab.error) {
    positionToastWindow();
    toastWindow.showInactive();
  }
});

function updateViewBounds() {
  if (!browserWindow || browserWindow.isDestroyed()) {
    return;
  }

  const { width, height } = browserWindow.getContentBounds();
  const activeTab = tabs.get(activeTabId);
  if (activeTab?.kind === 'web' && activeTab.view && !activeTab.error) {
    const toolbarHeight = activeTab.htmlFullscreen ? 0 : getToolbarHeight();
    activeTab.view.setBounds({
      x: 0,
      y: toolbarHeight,
      width,
      height: Math.max(0, height - toolbarHeight),
    });
  }
}

function activateTab(id, { expandGroup = true } = {}) {
  const tab = tabs.get(id);
  if (!tab || !browserWindow || browserWindow.isDestroyed()) return;
  if (tab.pendingRestore) {
    delete tab.pendingRestore;
    restoreWebContents(tab);
  }

  if (expandGroup && tab.group?.collapsed) updateTabGroup(tabs, tab.group.id, { collapsed: false });
  gestureController.noteTabSwitch();
  const previousTab = tabs.get(activeTabId);
  if (previousTab?.view && previousTab.id !== id) {
    stability.detachView(browserWindow, previousTab.view);
  }

  activeTabId = id;
  if (tab.kind === 'web' && tab.view && !tab.error) {
    browserWindow.contentView.addChildView(tab.view);
  }
  updateViewBounds();
  if (tab.kind === 'web' && tab.view && !tab.error) {
    tab.view.webContents.focus();
  } else if (browserWindow && !browserWindow.isDestroyed()) {
    if (!IS_MAC) browserWindow.focus();
    browserWindow.webContents.focus();
  }
  sendState();
}

function attachWebViewToTab(tab, initialTargetUrl, restorePayload = null) {
  const view = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      disableHtmlFullscreenWindowResize: IS_MAC,
      partition: BROWSER_SESSION_PARTITION,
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
  recordTabSiteOrigin(tab, initialTargetUrl);

  const contents = view.webContents;
  let themeNavigation = 0;
  let sampledThemeColor = null;
  applyWebRtcPolicy(contents, initialTargetUrl);
  view.setBackgroundColor(getWindowBackgroundColor());
  tabsByWebContentsId.set(contents.id, tab);
  soundManager.attach(contents, browserWindow, () => activeTabId === tab.id, () => tab.view === view);
  contents.on('before-input-event', (event, input) => handleShortcut(event, input, contents));
  contents.setZoomMode('isolated');
  contents.on('did-finish-load', () => {
    if (contents.isDestroyed() || tab.view !== view) return;
    contents.setZoomMode('isolated');
    void contents.setVisualZoomLevelLimits(1, 3).catch((error) => {
      if (!/disposed/i.test(error?.message || '')) {
        console.warn('Pinch zoom is unavailable:', error);
      }
    });
    if (!tab.metaThemeColor && tab.kind === 'web') {
      const sampledNavigation = themeNavigation;
      void contents.executeJavaScript(`(() => {
        try {
          const els = [document.querySelector('header'), document.querySelector('nav'), document.body, document.documentElement];
          for (const el of els) {
            if (!el) continue;
            const bg = getComputedStyle(el).backgroundColor;
            if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
          }
        } catch {}
        return null;
      })()`).then((sampled) => {
        if (!contents.isDestroyed() && tab.view === view && sampledNavigation === themeNavigation
          && tab.kind === 'web' && typeof sampled === 'string' && sampled) {
          sampledThemeColor = sampled.slice(0, 64);
          if (!tab.metaThemeColor) {
            tab.themeColor = sampledThemeColor;
            sendState();
          }
        }
      }).catch(() => {});
    }
  });
  contents.on('did-change-theme-color', (_event, color) => {
    if (tab.kind !== 'web') return;
    tab.metaThemeColor = typeof color === 'string' && color.trim() ? color.trim() : null;
    tab.themeColor = tab.metaThemeColor || sampledThemeColor;
    sendState();
  });
  contents.on('page-favicon-updated', (_event, favicons) => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    void updateTabFaviconFromPage(tab, favicons);
  });
  contents.on('context-menu', (_event, params) => showPageContextMenu(contents, params));
  contents.on('found-in-page', (_event, result) => {
    if (activeTabId === tab.id && tab.view === view && tab.kind === 'web' && !tab.error && browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.webContents.send('browser:find-result', {
        requestId: result.requestId, matchCount: result.matches,
        activeMatchOrdinal: result.activeMatchOrdinal,
      });
    }
  });
  stability.handlePageOpens(contents, () => (
    browserWindow && !browserWindow.isDestroyed() && browserWindow.isFocused() && activeTabId === tab.id
    && tab.view === view && tab.kind === 'web' && !tab.error
  ), isAllowedNavigation, url => {
    traceWindow('page');
    createTab(url);
  });
  contents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url) && !isAllowedViewSource(url)) {
      event.preventDefault();
    }
  });
  contents.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
    if (isMainFrame && !isAllowedNavigation(url) && !isAllowedViewSource(url)) {
      event.preventDefault();
      console.warn('Blocked redirect to an unsupported protocol:', url);
    }
  });
  contents.on('page-title-updated', (_event, title) => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    if (tab.kind !== 'web') return;
    tab.title = title || 'New tab';
    navigationService.syncEntryMetadata(tab, { title: tab.title });
    const url = contents.getURL();
    if (store.updateHistoryTitle(url, tab.title)) {
      scheduleLibrarySave();
    }
    sendState();
  });
  contents.on('did-start-loading', () => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    if (tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 1500) {
      return;
    }
    if (tab.kind !== 'web') return;
    tab.malwareBlocked = null;
    const wasShowingError = Boolean(tab.error);
    tab.isLoading = true;
    tab.loadingPhase = 'waiting';
    tab.failedNavigation = false;
    tab.error = null;
    if (wasShowingError && activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.contentView.addChildView(view);
      updateViewBounds();
      contents.focus();
    }
    sendState();
  });
  const playerChanged = visible => {
    if (IS_MAC) traceWindow(visible ? 'player-enter' : 'player-leave');
    tab.htmlFullscreen = visible;
    if (visible) gestureController.cancelActive('fullscreen');
    updateViewBounds();
  };
  if (IS_MAC) {
    stability.trackPlayer(browserWindow, view, () =>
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
    const currentUrl = contents.getURL();
    if (!tab.failedNavigation) {
      store.recordVisit(currentUrl, tab.title);
      if (tab.favicon) store.updateHistoryFavicon(currentUrl, tab.favicon);
      if (tab.favicon && store?.updateBookmarkFavicon(currentUrl, tab.favicon)) {
        void persistAndSendLibrary();
      } else {
        scheduleLibrarySave();
      }
      if (!tab.favicon) {
        void probePageFaviconFallback(tab);
      }
    }
    sendState();
  });
  contents.on('did-start-navigation', (_event, navigationUrl, isInPlace, isMainFrame) => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    if (!isMainFrame) return;
    const prevKey = tab.activeSiteKey;
    const prevOrigin = tab.activeOrigin;
    const nextKey = getSiteKey(navigationUrl);
    const nextOrigin = getUrlOrigin(navigationUrl);
    const preserveInPlaceMeta = Boolean(isInPlace && prevOrigin && nextOrigin && prevOrigin === nextOrigin);
    tab.topLevelUrl = navigationUrl;
    recordTabSiteOrigin(tab, navigationUrl);
    if (prevKey && prevKey !== nextKey) {
      scheduleForgetSiteIfNeeded(prevKey, prevOrigin, tab.id);
    }
    applyWebRtcPolicy(contents, navigationUrl);
    tab.blockedRequestCount = 0;
    tab.blockedByCategory = {};
    tab.blockedDomains = new Set();
    tab.youtubeBlockedCount = 0;
    tab.deniedPermissions = new Set();
    if (tab.kind === 'web' && !preserveInPlaceMeta) {
      themeNavigation += 1;
      sampledThemeColor = null;
      tab.themeColor = null;
      tab.metaThemeColor = null;
      tab.favicon = null;
      tab.faviconFallbackProbed = false;
    }
    const navigationHost = (() => {
      try { return new URL(navigationUrl).hostname; } catch { return ''; }
    })();
    let navigationProtocol = '';
    try { navigationProtocol = new URL(navigationUrl).protocol; } catch { navigationProtocol = ''; }
    const sameInsecureSite = navigationProtocol === 'http:'
      && tab.insecureFallback
      && tab.insecureFallbackHost
      && navigationHost === tab.insecureFallbackHost;
    if (tab.markNextNavigationInsecure) {
      tab.insecureFallback = true;
      tab.insecureFallbackHost = navigationHost;
    } else if (!sameInsecureSite) {
      tab.insecureFallback = false;
      tab.insecureFallbackHost = null;
    }
    tab.markNextNavigationInsecure = false;
    sendState();
  });
  contents.on('did-navigate', () => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    tab.loadingPhase = tab.isLoading ? 'loading' : null;
    tab.topLevelUrl = contents.getURL();
    tab.pendingHttpFallback = null;
    navigationService.syncOnDidNavigate(tab, contents);
    if (storeReady && store.state.settings.speculativePreconnect && isYouTubeHostOrUrl(tab.topLevelUrl)) {
      const browserSession = session.fromPartition(BROWSER_SESSION_PARTITION);
      try { browserSession.preconnect({ url: 'https://i.ytimg.com', numSockets: 1 }); } catch { /* Optional connection warm-up. */ }
      try { browserSession.preconnect({ url: 'https://www.gstatic.com', numSockets: 1 }); } catch { /* Optional connection warm-up. */ }
    }
    sendState();
  });
  contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    if (!isMainFrame) return;
    const currentUrl = contents.getURL();
    tab.topLevelUrl = currentUrl;
    tab.isLoading = false;
    tab.loadingPhase = null;
    navigationService.syncOnDidNavigate(tab, contents);
    navigationService.reconcileStoppedLoad(tab, contents);
    gestureController.scheduleIdleCapture(tab, 260);
    store.recordVisit(currentUrl, tab.title);
    if (tab.favicon) store.updateHistoryFavicon(currentUrl, tab.favicon);
    if (tab.favicon && store?.updateBookmarkFavicon(currentUrl, tab.favicon)) {
      void persistAndSendLibrary();
    } else {
      scheduleLibrarySave();
    }
    if (!tab.favicon) {
      void probePageFaviconFallback(tab);
    }
    sendState();
  });
  contents.on('did-fail-load', (_event, errorCode, errorDescription, failingUrl, isMainFrame) => {
    if (tab.view !== view || tab.kind !== 'web' || contents.isDestroyed()) return;
    if (isMainFrame && errorCode === -20 && tab.malwareBlocked && (Date.now() - tab.malwareBlocked.at) < 2000) {
      return;
    }
    if (isMainFrame && errorCode !== -3) {
      tab.failedNavigation = true;
      tab.isLoading = false;
      tab.loadingPhase = null;
      const canUseHttpFallback = [-102, -107].includes(errorCode)
        && Boolean(tab.pendingHttpFallback)
        && /^https:/i.test(failingUrl || '');
      tab.error = canUseHttpFallback
        ? {
          title: 'Secure connection unavailable',
          description: 'This site refused an encrypted connection. You can retry over HTTP, but that connection will not be encrypted.',
          code: errorDescription || 'ERR_CONNECTION_REFUSED',
          url: failingUrl || contents.getURL(),
        }
        : describeNavigationError(errorCode, errorDescription, failingUrl || contents.getURL());
      tab.title = tab.error.title;
      if (activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed()) {
        stability.detachView(browserWindow, view);
        browserWindow.webContents.focus();
      }
      console.error(`Navigation failed (${errorCode}): ${errorDescription}`);
      sendState();
    }
  });
  contents.on('render-process-gone', (_event, details) => {
    tab.failedNavigation = true;
    tab.isLoading = false;
    tab.loadingPhase = null;
    const outOfMemory = details?.reason === 'oom';
    tab.error = {
      title: outOfMemory ? 'This tab ran out of memory' : 'This tab crashed',
      description: outOfMemory
        ? 'The page ran out of memory. Reload the tab to try again.'
        : 'The page stopped responding. Reload the tab to try again.',
      code: details?.reason || 'render-process-gone',
      url: contents.getURL(),
    };
    tab.title = tab.error.title;
    if (activeTabId === tab.id && browserWindow && !browserWindow.isDestroyed()) {
      stability.detachView(browserWindow, view);
      browserWindow.webContents.focus();
    }
    sendState();
  });
  contents.on('destroyed', () => {
    const prevKey = tab.activeSiteKey;
    const prevOrigin = tab.activeOrigin;
    tabsByWebContentsId.delete(contents.id);
    clearTimeout(shieldsUpdateTimers.get(contents.id));
    shieldsUpdateTimers.delete(contents.id);
    if (tab.view !== view) {
      return;
    }
    tabs.delete(tab.id);
    if (prevKey) {
      scheduleForgetSiteIfNeeded(prevKey, prevOrigin, tab.id);
    }
    if (activeTabId === tab.id) {
      activeTabId = undefined;
      const nextTab = tabs.values().next().value;
      if (nextTab) {
        activateTab(nextTab.id);
      } else if (browserWindow && !browserWindow.isDestroyed()) {
        createTab();
      }
    }
    sendState();
  });

  if (activeTabId === tab.id) {
    activateTab(tab.id);
  }
  if (restorePayload && contents.navigationHistory?.restore) {
    contents.navigationHistory.restore(restorePayload).catch(() => {
      contents.loadURL(initialTargetUrl).catch((error) => {
        if (!isCanceledNavigation(error)) console.error('Unable to restore navigation entry:', error);
      });
    });
  } else {
    contents.loadURL(initialTargetUrl).catch((error) => {
      if (!isCanceledNavigation(error)) console.error('Unable to navigate:', error);
    });
  }
}

function createTab(address, existingId, restoring = false) {
  if (address === undefined && !existingId) {
    return createInternalTab('home');
  }
  if (typeof address !== 'string') {
    throw new TypeError('A web tab requires an address.');
  }

  if (!existingId && !restoring && !mayCreateTab(tabs.size)) return null;
  const id = existingId || String(nextTabId++);
  const targetUrl = isAllowedViewSource(address)
    ? address
    : normalizeAddress(address, store.state.settings.searchEngine);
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
    seenRedirectUrls: new Set(),
    attemptedSubresourceUpgrades: new Set(),
    activeSiteKey: null,
    activeOrigin: null,
    themeColor: null,
    metaThemeColor: null,
    favicon: null,
  };
  navigationService.ensureNav(tab, { initialUrl: targetUrl, initialTitle: 'Loading…' });
  tabs.set(id, tab);
  traceWindow('tab-open');
  attachWebViewToTab(tab, targetUrl);
  activateTab(id);
  return id;
}

const mayCreateTab = stability.tabLimit(message => {
  traceWindow('tab-limit');
  sendError(message);
});
function createInternalTab(page) {
  if (page === 'settings') {
    const existing = settingsTab(tabs);
    if (existing) {
      activateTab(existing.id);
      return existing.id;
    }
  }
  if (!mayCreateTab(tabs.size)) return null;
  if (!INTERNAL_PAGES.has(page)) {
    throw new TypeError('Unknown browser page.');
  }
  const id = String(nextTabId++);
  const isHome = page === 'home';
  const tab = {
    id,
    view: null,
    kind: 'internal',
    page,
    url: isHome ? '' : `browser://${page}`,
    title: isHome ? 'New tab' : page[0].toUpperCase() + page.slice(1),
    isLoading: false,
    loadingPhase: null,
    failedNavigation: false,
    error: null,
    blockedRequestCount: 0,
    blockedByCategory: {},
    blockedDomains: new Set(),
    seenRedirectUrls: new Set(),
    attemptedSubresourceUpgrades: new Set(),
    activeSiteKey: null,
    activeOrigin: null,
    themeColor: null,
    metaThemeColor: null,
    favicon: null,
  };
  navigationService.ensureNav(tab, { initialInternalPage: page });
  tabs.set(id, tab);
  traceWindow('tab-open');
  activateTab(id);
  return id;
}

// Derive the snapshot at activation time. Clearing history before the first
// visit must also clear any back entries from the previous session.
function restoreWebContents(tab) {
  const current = navigationService.getCurrentEntry(tab);
  tab.nav.pendingTargetCursor = tab.nav.cursor;
  const entries = navigationService.collectWebHistorySnapshot(tab);
  const index = Number.isInteger(current.wcIndex) ? current.wcIndex : 0;
  attachWebViewToTab(tab, current.url, { index, entries });
}

function restoreSerializedTab(savedTab, deferred = false) {
  if (!savedTab) return createTab();
  if (!Array.isArray(savedTab.entries) || savedTab.entries.length === 0) {
    // Older profiles stored URLs without a timeline. Defer them exactly
    // like modern sessions so startup only allocates the selected view.
    savedTab = {
      ...savedTab, cursor: 0,
      entries: [{ kind: 'web', url: savedTab.url, title: savedTab.title || savedTab.url, wcIndex: 0 }],
    };
  }
  const nav = createNavState({ timeline: savedTab.entries, cursor: savedTab.cursor });
  const current = nav.timeline.at(nav.cursor);
  if (current.kind === 'internal' && current.page === 'settings' && settingsTab(tabs)) {
    // Reopening a closed Settings tab should still recover its web history.
    const adjacent = nav.timeline.findIndex(entry => entry.page !== 'settings');
    if (adjacent < 0) return createInternalTab('settings');
    nav.cursor = adjacent;
  }
  const id = String(nextTabId++);
  const activeEntry = nav.timeline[nav.cursor];
  const tab = {
    id,
    ...readTabOrganization(savedTab),
    view: null,
    kind: activeEntry.kind,
    page: activeEntry.kind === 'internal' ? (activeEntry.page || 'home') : null,
    url: activeEntry.url || '',
    title: activeEntry.title || savedTab.title || 'New tab',
    isLoading: activeEntry.kind === 'web',
    loadingPhase: activeEntry.kind === 'web' ? 'waiting' : null,
    failedNavigation: false,
    error: null,
    blockedRequestCount: 0,
    blockedByCategory: {},
    blockedDomains: new Set(),
    seenRedirectUrls: new Set(),
    attemptedSubresourceUpgrades: new Set(),
    activeSiteKey: null,
    activeOrigin: null,
    themeColor: null,
    metaThemeColor: null,
    favicon: activeEntry.favicon || null,
    nav,
  };
  tabs.set(id, tab);
  traceWindow('tab-open');
  if (activeEntry.kind === 'web') {
    if (deferred) {
      tab.pendingRestore = true;
      tab.isLoading = false;
      tab.loadingPhase = null;
    } else {
      restoreWebContents(tab);
    }
  }
  orderTabs(tabs);
  if (!deferred) activateTab(id);
  return id;
}

function navigateActiveTab(address) {
  const tab = tabs.get(activeTabId);
  if (!tab) {
    throw new Error('There is no active browser tab.');
  }
  const prevEntry = navigationService.getCurrentEntry(tab);
  if (prevEntry?.uid) void gestureController.captureSnapshotForTab(tab, prevEntry.uid);
  const trimmed = address.trim();
  const targetUrl = isAllowedViewSource(trimmed)
    ? trimmed
    : normalizeAddress(address, store.state.settings.searchEngine);
  const prep = navigationService.prepareNavigateToWebUrl(tab, targetUrl);
  tab.pendingHttpFallback = null;
  tab.markNextNavigationInsecure = false;

  if (prep.strategy === 'recreate' && tab.view) {
    const oldView = tab.view;
    tab.view = null;
    if (browserWindow && !browserWindow.isDestroyed()) {
      stability.detachView(browserWindow, oldView);
    }
    tabsByWebContentsId.delete(oldView.webContents.id);
    if (!oldView.webContents.isDestroyed()) oldView.webContents.close();
    attachWebViewToTab(tab, targetUrl);
    return tab.id;
  }
  if (prep.strategy === 'create') {
    attachWebViewToTab(tab, targetUrl);
    return tab.id;
  }

  const contents = tab.view.webContents;
  contents.focus();
  if (prep.strategy === 'restoreThenLoad' && contents.navigationHistory?.restore) {
    void contents.navigationHistory.restore({ index: prep.precursorWcIndex, entries: prep.keptEntries })
      .catch(() => {})
      .finally(() => {
        if (!contents.isDestroyed()) {
          contents.loadURL(targetUrl).catch((error) => {
            if (isCanceledNavigation(error)) return;
            console.error('Unable to navigate:', error);
            sendError('The page could not be opened.');
          });
        }
      });
    return tab.id;
  }
  return contents.loadURL(targetUrl).catch((error) => {
    if (isCanceledNavigation(error)) return;
    console.error('Unable to navigate:', error);
    sendError('The page could not be opened.');
  });
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) {
    return;
  }

  const serialized = navigationService.serializeTabHistory(tab);
  if (serialized && shouldSaveTab(tab, serialized)) {
    recentlyClosedTabs.unshift({
      ...serialized, ...readTabOrganization(tab), restoreId: randomUUID(), closedAt: Date.now(),
    });
    recentlyClosedTabs.length = Math.min(recentlyClosedTabs.length, 10);
  }

  const prevKey = tab.activeSiteKey;
  const prevOrigin = tab.activeOrigin;
  const wasActive = activeTabId === id;
  const next = wasActive && neighbourOnClose(tabs, id);
  if (wasActive && tab.view) {
    stability.detachView(browserWindow, tab.view);
  }
  const viewToClose = tab.view;
  tab.view = null;
  snapshotStore.clearTab(id);
  tabs.delete(id);
  traceWindow('tab-close');
  if (prevKey) {
    scheduleForgetSiteIfNeeded(prevKey, prevOrigin, id);
  }
  if (wasActive) activeTabId = undefined;
  if (viewToClose && !viewToClose.webContents.isDestroyed()) {
    viewToClose.webContents.close();
  }

  if (tabs.size === 0) {
    if (browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.close();
    }
    return;
  }

  if (next) return activateTab(next.id);
  sendState();
}

function switchTabByOffset(offset) {
  const ids = [...tabs.values()].filter((tab) => !tab.group?.collapsed).map((tab) => tab.id);
  if (ids.length < 2) return;
  const current = Math.max(0, ids.indexOf(activeTabId));
  const next = (current + offset + ids.length) % ids.length;
  activateTab(ids.at(next));
}

function selectTabIndex(index, controller) {
  const ids = [...(controller?.tabs || tabs).values()].filter((tab) => !tab.group?.collapsed).map((tab) => tab.id);
  if (!ids.length) return;
  const id = ids.at(index < 0 ? -1 : Math.min(index, ids.length - 1));
  if (controller) controller.activateTab(id);
  else activateTab(id);
}

function restoreClosedTab(restoreId) {
  // Ctrl+Shift+T uses the latest tab. A stale row must never restore a different one.
  const index = restoreId === undefined ? 0 : recentlyClosedTabs.findIndex((tab) => tab.restoreId === restoreId);
  if (index < 0) return sendError('That tab is no longer available.');
  if (!recentlyClosedTabs.length) return sendError('There are no recently closed tabs to restore.');
  if (!mayCreateTab(tabs.size)) return;
  const [closed] = recentlyClosedTabs.splice(index, 1);
  const group = closed.group && [...tabs.values()].find((tab) => tab.group?.id === closed.group.id)?.group;
  restoreSerializedTab(group ? { ...closed, group } : closed);
}

function reorderTab(fromId, toId, priv) {
  if (typeof fromId !== 'string' || typeof toId !== 'string' || fromId === toId) return false;
  const ownerTabs = priv?.tabs || tabs;
  const entries = [...ownerTabs.values()];
  const fromIndex = entries.findIndex(({ id }) => id === fromId);
  const toIndex = entries.findIndex(({ id }) => id === toId);
  if (fromIndex < 0 || toIndex < 0) return false;
  const source = entries.at(fromIndex);
  const target = entries.at(toIndex);
  if (Boolean(source.pinned) !== Boolean(target.pinned)) return false;
  if (source.group?.id === target.group?.id) {
    entries.splice(fromIndex, 1);
    entries.splice(toIndex, 0, source);
    orderTabs(ownerTabs, entries);
  } else {
    const block = (tab) => tab.group ? entries.filter((item) => item.group?.id === tab.group.id) : [tab];
    const moving = block(source);
    const destination = block(target);
    const remainder = entries.filter((tab) => !moving.includes(tab));
    const insertion = remainder.indexOf(destination[0]) + (fromIndex < toIndex ? destination.length : 0);
    remainder.splice(insertion, 0, ...moving);
    orderTabs(ownerTabs, remainder);
  }
  (priv?.sendState || sendState)();
  return true;
}

function organizeTab(ownerTabs, id, action, groupId) {
  const tab = ownerTabs.get(id);
  if (!tab) return false;
  const groups = [...new Map([...ownerTabs.values()].filter((item) => item.group)
    .map((item) => [item.group.id, item.group])).values()];
  if (action === 'pin') {
    tab.pinned = !tab.pinned;
    delete tab.group;
  } else if (!tab.pinned && action === 'group-new') {
    const names = new Set(groups.map(({ name }) => name));
    let index = 1;
    while (names.has(`Group ${index}`)) index += 1;
    tab.group = { id: randomUUID(), name: `Group ${index}`, collapsed: false };
  } else if (!tab.pinned && action === 'group-add') {
    const group = groups.find((item) => item.id === groupId);
    if (!group) return false;
    tab.group = { ...group, collapsed: false };
    updateTabGroup(ownerTabs, group.id, { collapsed: false });
  } else if (action === 'group-remove') {
    delete tab.group;
  } else {
    return false;
  }
  orderTabs(ownerTabs);
  return true;
}

function showPageContextMenu(contents, params, controller = null) {
  const openTab = controller ? controller.createTab : createTab;
  const menuWindow = controller?.win || browserWindow;
  const template = [];
  if (params.isEditable) {
    template.push(
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    );
  } else {
    if (params.linkURL && isAllowedNavigation(params.linkURL)) {
      template.push(
        { label: 'Open link in new tab', click: () => openTab(params.linkURL) },
        { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
        ...(cleanTrackingParameters(params.linkURL, true) !== params.linkURL ? [
          { label: 'Copy without tracking parameters', click: () => clipboard.writeText(cleanTrackingParameters(params.linkURL, true)) },
        ] : []),
        { type: 'separator' },
      );
    }
    if (params.selectionText) {
      template.push(
        { label: 'Search for selected text', click: () => openTab(searchUrl(params.selectionText, store.state.settings.searchEngine)) },
        { role: 'copy' },
        { type: 'separator' },
      );
    }
    const { tab: ctxTab, navService: ctxNav } = findTrackedWebTabAndNav(contents.id);
    template.push(
      { label: 'Back', enabled: Boolean(ctxTab && ctxNav.canGoBack(ctxTab)), click: () => { if (ctxTab) ctxNav.goBack(ctxTab); } },
      { label: 'Forward', enabled: Boolean(ctxTab && ctxNav.canGoForward(ctxTab)), click: () => { if (ctxTab) ctxNav.goForward(ctxTab); } },
      { label: 'Reload', click: () => contents.reload() },
      { type: 'separator' },
      {
        label: 'View page source',
        enabled: isAllowedNavigation(contents.getURL()),
        click: () => {
          const url = contents.getURL();
          if (isAllowedNavigation(url)) openTab(`view-source:${url}`);
        },
      },
      { label: 'Inspect', click: () => { contents.openDevTools({ mode: 'detach' }); contents.inspectElement(params.x, params.y); } },
    );
  }
  if (template.length) Menu.buildFromTemplate(template).popup({ window: menuWindow });
}

function showTabContextMenu(id, priv) {
  const ownerTabs = priv?.tabs || tabs;
  const tab = ownerTabs.get(id);
  if (!tab) return;
  const canOrganize = tab.kind === 'web' || tab.page === 'home';
  const newTab = priv?.createTab || createTab;
  const close = priv?.closeTab || closeTab;
  const activate = priv?.activateTab || activateTab;
  const update = (action, groupId) => {
    if (organizeTab(ownerTabs, id, action, groupId)) (priv?.sendState || sendState)();
  };
  const groups = new Map([...ownerTabs.values()].filter((item) => item.group && item.group.id !== tab.group?.id)
    .map((item) => [item.group.id, item.group.name]));
  Menu.buildFromTemplate([
    { label: 'New tab', click: () => newTab() },
    { label: 'Reload tab', enabled: tab.kind === 'web', click: () => {
      if (ownerTabs.get(id)?.pendingRestore) return activate(id);
      const contents = ownerTabs.get(id)?.view?.webContents;
      if (contents && !contents.isDestroyed()) contents.reload();
    } },
    { type: 'separator' },
    { label: tab.pinned ? 'Unpin tab' : 'Pin tab', visible: canOrganize, click: () => update('pin') },
    { label: 'Add tab to group', visible: canOrganize, enabled: !tab.pinned, submenu: [
      { label: 'New group', click: () => update('group-new') },
      ...[...groups].map(([groupId, name]) => ({ label: name, click: () => update('group-add', groupId) })),
    ] },
    { label: 'Remove from group', visible: Boolean(tab.group), click: () => update('group-remove') },
    { type: 'separator' },
    { label: 'Close tab', click: () => close(id) },
    { label: 'Close other tabs', click: () => {
      if (!ownerTabs.has(id)) return;
      // Select the survivor first. Closing the active tab would otherwise
      // activate and load a deferred neighbour just before closing it.
      activate(id);
      for (const tabId of [...ownerTabs.keys()]) if (tabId !== id) close(tabId);
    } },
  ]).popup({ window: priv?.win || browserWindow });
}

function showBookmarkContextMenu(id, priv) {
  const bookmark = store.state.bookmarks.find((entry) => entry.id === id);
  if (!bookmark) return;
  const newTab = priv?.createTab || createTab;
  Menu.buildFromTemplate([
    { label: 'Open bookmark', click: () => newTab(bookmark.url) },
    { label: 'Remove bookmark', click: async () => {
      store.removeBookmark(id);
      await persistAndSendLibrary();
      updateViewBounds();
    } },
  ]).popup({ window: priv?.win || browserWindow });
}

function saveToolbarMenuSettings(patch, reload = true, priv) {
  const tab = priv ? priv.getActiveTab() : tabs.get(activeTabId);
  const contents = tab?.kind === 'web' && !tab.error ? tab.view?.webContents : null;
  store.updateSettings(patch);
  void persistAndSendLibrary().then((saved) => {
    if (saved && reload && contents && !contents.isDestroyed()) contents.reload();
  });
}

function getActiveWebSite() {
  const tab = tabs.get(activeTabId);
  if (tab?.kind !== 'web' || tab.error) return null;
  try {
    const url = new URL(tab.view.webContents.getURL());
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return { tab, url: url.href, host: url.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

function setActiveSiteShields(enabled) {
  const site = getActiveWebSite();
  if (!site) return;
  const { shieldExceptions: oldExceptions = [], siteOverrides, shieldsMode } = store.state.settings;
  const shieldExceptions = enabled
    ? oldExceptions.filter((domain) => site.host !== domain && !site.host.endsWith('.' + domain))
    : [...new Set([...oldExceptions, site.host])];
  const override = siteOverrides?.[site.host] || siteOverrides?.[getSiteKey(site.host)];
  const patch = { shieldExceptions };
  if (override?.mode) {
    const mode = enabled ? (shieldsMode === 'aggressive' ? 'aggressive' : 'standard') : 'off';
    patch.siteOverrides = { ...siteOverrides, [site.host]: { ...override, mode } };
  }
  saveToolbarMenuSettings(patch);
}

function setSiteOverrideForHost(host, patch, reload = true) {
  const cleanHost = getHostname(host);
  if (!cleanHost) return null;
  const current = store.state.settings.siteOverrides || {};
  const merged = sanitizeSiteOverrides({
    ...current,
    [cleanHost]: {
      // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
      ...(Object.hasOwn(current, cleanHost) ? current[cleanHost] : {}),
      ...(patch && typeof patch === 'object' ? patch : {}),
    },
  });
  saveToolbarMenuSettings({ siteOverrides: merged }, reload);
  return merged;
}

function hideToolbarPanel(fromBlur = false) {
  const owner = getPanelOwner(toolbarPanelWindow);
  if (!owner || (!toolbarPanelOpening && !toolbarPanelWindow.isVisible())) return;
  const closingMode = toolbarPanelMode;
  toolbarPanelOpening = false;
  toolbarPanelWindow.hide();
  if (closingMode) {
    if (fromBlur) lastClosedToolbarMenu = { kind: closingMode, ownerId: owner.id, at: Date.now() };
    owner.webContents.send('browser:toolbar-menu-closed', closingMode);
  }
}

function getToolbarPanelBounds(mode) {
  if (mode === 'bookmark') return { width: 364, height: 226 };
  if (mode === 'extensions') return { width: 356, height: 320 };
  return { width: 306, height: 500 };
}

function positionToolbarPanel(requestedHeight) {
  const base = getToolbarPanelBounds(toolbarPanelMode);
  positionAnchoredPanel(toolbarPanelWindow, toolbarPanelLastPosition, base.width, requestedHeight ?? base.height);
}

function getToolbarPanelPayload() {
  if (!storeReady || !store || !toolbarPanelMode) return null;
  const theme = store.state.settings.theme;
  if (toolbarPanelMode === 'bookmark') {
    const bookmark = store.state.bookmarks.find((entry) => entry.id === toolbarPanelBookmarkState?.bookmarkId) || null;
    if (!bookmark) return null;
    return {
      mode: 'bookmark',
      theme,
      created: Boolean(toolbarPanelBookmarkState?.created),
      bookmark,
    };
  }
  if (toolbarPanelMode === 'extensions') {
    return {
      mode: 'extensions',
      theme,
      extensionSupportEnabled: Boolean(store.state.settings.extensionSupportEnabled),
      restartRequired: Boolean(extensionSupportRestartRequired),
      extensions: (store.state.extensions || []).map((ext) => ({
        key: ext.key,
        name: ext.name,
        version: ext.version,
        enabled: Boolean(ext.enabled),
        hostPermissions: [...(ext.hostPermissions || [])],
        hasError: extensionRuntimeErrors.has(ext.key),
      })),
    };
  }
  const priv = getPrivateController(getPanelOwner(toolbarPanelWindow));
  const activeTab = priv ? priv.getActiveTab() : tabs.get(activeTabId);
  const canZoom = activeTab?.kind === 'web' && !activeTab.error && !activeTab.view.webContents.isDestroyed();
  const zoomPercent = canZoom ? Math.round(activeTab.view.webContents.getZoomFactor() * 100) : 100;
  return {
    mode: 'browser',
    theme,
    canZoom,
    zoomPercent,
    showBookmarksBar: store.state.settings.showBookmarksBar !== false,
  };
}

function syncToolbarPanelData() {
  if (!toolbarPanelWindow || toolbarPanelWindow.isDestroyed() || !toolbarPanelReady) return;
  const payload = getToolbarPanelPayload();
  if (payload) {
    toolbarPanelWindow.webContents.send('toolbar-panel:data', {
      ...payload,
      openId: toolbarPanelOpenId,
      reduceMotion: Boolean(store.state.settings.reduceMotion),
    });
  }
}

function createToolbarPanelWindow(owner) {
  const base = getToolbarPanelBounds(toolbarPanelMode);
  const panel = new BrowserWindow({
    parent: owner,
    acceptFirstMouse: IS_MAC,
    fullscreenable: false,
    width: base.width,
    height: base.height,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hiddenInMissionControl: IS_MAC,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'toolbar-panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  toolbarPanelWindow = panel;
  toolbarPanelWindow.setMenuBarVisibility(false);
  toolbarPanelWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  toolbarPanelWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  toolbarPanelWindow.on('blur', () => {
    if (toolbarPanelWindow === panel) hideToolbarPanel(true);
  });
  const cancelOpening = () => {
    if (toolbarPanelWindow === panel && toolbarPanelOpening) hideToolbarPanel();
  };
  owner.on('blur', cancelOpening);
  toolbarPanelWindow.on('closed', () => {
    owner.removeListener('blur', cancelOpening);
    if (toolbarPanelWindow !== panel) return;
    if (toolbarPanelOpening && !owner.isDestroyed()) owner.webContents.send('browser:toolbar-menu-closed', toolbarPanelMode);
    toolbarPanelWindow = undefined;
    toolbarPanelReady = false;
    toolbarPanelOpening = false;
  });
  void toolbarPanelWindow.loadFile(path.join(__dirname, 'toolbar-panel.html')).catch((error) => {
    console.error('Could not load toolbar panel:', error);
    if (!panel.isDestroyed()) panel.destroy();
  });
}

function assertTrustedToolbarPanelSender(event) {
  const owner = getPanelOwner(toolbarPanelWindow);
  if (!owner || event.sender !== toolbarPanelWindow.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Unauthorized toolbar panel request.');
  }
  return owner;
}

async function toggleExtensionByKey(key, enabled) {
  if (typeof key !== 'string' || typeof enabled !== 'boolean') throw new TypeError('Extension update is invalid.');
  if (extensionSupportRestartRequired) throw new Error('Restart the browser before changing extensions.');
  const extension = store.state.extensions.find((entry) => entry.key === key);
  if (!extension) throw new Error('That extension is no longer installed.');
  if (extension.enabled === enabled) return true;
  if (enabled) {
    try {
      if (!await approveExtension(extension)) return false;
      const loaded = await session.fromPartition(BROWSER_SESSION_PARTITION).extensions.loadExtension(extension.path, { allowFileAccess: false });
      store.updateExtension(key, { enabled: true, electronId: loaded.id });
      extensionRuntimeErrors.delete(key);
    } catch (error) {
      extensionRuntimeErrors.set(key, 'Could not load this extension. Check that its folder still exists and is compatible.');
      throw new Error('Electron could not load this extension. It may use APIs this browser does not support.', { cause: error });
    }
  } else {
    if (extension.electronId) session.fromPartition(BROWSER_SESSION_PARTITION).extensions.removeExtension(extension.electronId);
    store.updateExtension(key, { enabled: false, electronId: null });
    extensionRuntimeErrors.delete(key);
  }
  await persistAndSendLibrary({ errorMessage: 'The extension state could not be saved.' });
  return true;
}

function removeExtensionByKey(key) {
  if (typeof key !== 'string') throw new TypeError('Extension key is invalid.');
  if (extensionSupportRestartRequired) throw new Error('Restart the browser before changing extensions.');
  const extension = store.state.extensions.find((entry) => entry.key === key);
  if (!extension) return false;
  if (extension.electronId) session.fromPartition(BROWSER_SESSION_PARTITION).extensions.removeExtension(extension.electronId);
  extensionRuntimeErrors.delete(key);
  store.removeExtension(key);
  return persistAndSendLibrary();
}

ipcMain.on('toolbar-panel:ready', (event) => {
  if (!toolbarPanelWindow || event.sender !== toolbarPanelWindow.webContents) return;
  toolbarPanelReady = true;
  syncToolbarPanelData();
});
ipcMain.on('toolbar-panel:close', (event) => {
  assertTrustedToolbarPanelSender(event);
  hideToolbarPanel();
});
ipcMain.on('toolbar-panel:layout', (event, openId, height) => {
  if (openId !== toolbarPanelOpenId || !Number.isFinite(height) || height <= 0) return;
  const panel = toolbarPanelWindow;
  if (!getPanelOwner(panel) || event.sender !== panel.webContents || event.senderFrame !== event.sender.mainFrame) return;
  if (!toolbarPanelOpening && !panel.isVisible()) return;
  positionToolbarPanel(height);
  if (toolbarPanelOpening) {
    if (IS_MAC && !getPanelOwner(panel).isFocused()) return hideToolbarPanel();
    toolbarPanelOpening = false;
    panel.show();
    panel.webContents.send('toolbar-panel:shown', openId);
  }
});
ipcMain.handle('toolbar-panel:save-bookmark', async (event, payload) => {
  assertTrustedToolbarPanelSender(event);
  if (payload && typeof payload.id === 'string') {
    store.updateBookmark(payload.id, { title: payload.title, folder: payload.folder });
    await persistAndSendLibrary({ errorMessage: 'The bookmark could not be updated.' });
    updateViewBounds();
  }
  return true;
});
ipcMain.handle('toolbar-panel:remove-bookmark', async (event, id) => {
  assertTrustedToolbarPanelSender(event);
  if (typeof id === 'string') {
    store.removeBookmark(id);
    await persistAndSendLibrary({ errorMessage: 'The bookmark could not be removed.' });
    updateViewBounds();
  }
  return true;
});
ipcMain.handle('toolbar-panel:set-extension-enabled', async (event, payload) => {
  assertTrustedToolbarPanelSender(event);
  await toggleExtensionByKey(payload?.key, Boolean(payload?.enabled));
  syncToolbarPanelData();
  return getToolbarPanelPayload();
});
ipcMain.handle('toolbar-panel:remove-extension', async (event, key) => {
  assertTrustedToolbarPanelSender(event);
  await removeExtensionByKey(key);
  syncToolbarPanelData();
  return getToolbarPanelPayload();
});
ipcMain.handle('toolbar-panel:set-extension-support', async (event, enabled) => {
  assertTrustedToolbarPanelSender(event);
  if (Boolean(enabled) && !store.state.settings.extensionSupportEnabled) {
    store.updateSettings({ extensionSupportEnabled: true });
    extensionSupportRestartRequired = true;
    await persistAndSendLibrary({ errorMessage: 'Extension settings could not be saved.' });
  }
  syncToolbarPanelData();
  return getToolbarPanelPayload();
});
ipcMain.handle('toolbar-panel:install-extension', async (event) => {
  const owner = assertTrustedToolbarPanelSender(event);
  const reportError = getPrivateController(owner)?.sendError || sendError;
  hideToolbarPanel();
  const result = await dialog.showOpenDialog(owner, {
    title: 'Choose an unpacked extension folder',
    properties: ['openDirectory'],
  });
  if (owner.isDestroyed() || result.canceled || result.filePaths.length !== 1) return false;
  try {
    const inspected = await inspectUnpackedExtension(result.filePaths[0]);
    if (store.state.extensions.some((ext) => ext.path.toLowerCase() === inspected.path.toLowerCase())) {
      reportError('That extension folder is already installed.');
      return false;
    }
    const permSummary = inspected.hostPermissions?.length
      ? `Site access: ${inspected.hostPermissions.slice(0, 5).join(', ')}`
      : 'No broad website host permissions declared.';
    if (owner.isDestroyed()) return false;
    const confirm = await dialog.showMessageBox(owner, {
      type: 'question',
      buttons: ['Install extension', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: `Install ${inspected.name}`,
      message: `Install "${inspected.name}" v${inspected.version || '1.0'}?`,
      detail: `${permSummary}\n\nExtensions run in an isolated browser profile.`,
    });
    if (owner.isDestroyed() || confirm.response !== 0) return false;
    let electronId = null;
    if (store.state.settings.extensionSupportEnabled && !extensionSupportRestartRequired) {
      const loaded = await session.fromPartition(BROWSER_SESSION_PARTITION).extensions.loadExtension(inspected.path, { allowFileAccess: false });
      electronId = loaded.id;
    }
    store.addExtension({ ...inspected, electronId });
    if (!store.state.settings.extensionSupportEnabled) {
      store.updateSettings({ extensionSupportEnabled: true });
      extensionSupportRestartRequired = true;
    }
    await persistAndSendLibrary({ errorMessage: 'The extension could not be saved.' });
    return true;
  } catch (error) {
    reportError(error?.message || 'Could not install extension.');
    return false;
  }
});
function restartBrowser() {
  restartOnQuit = true;
  app.quit();
}

ipcMain.handle('toolbar-panel:restart', (event) => {
  assertTrustedToolbarPanelSender(event);
  restartBrowser();
});
ipcMain.handle('toolbar-panel:action', async (event, { name, payload, openId } = {}) => {
  const owner = assertTrustedToolbarPanelSender(event);
  // The menu renderer is reused. Queued clicks from a dismissed menu must
  // never create a tab/window or act on a later opening.
  if (openId !== toolbarPanelOpenId || toolbarPanelOpening || !panelIsVisible(toolbarPanelWindow, owner)) return false;
  const priv = getPrivateController(owner);
  const activeTab = priv ? priv.getActiveTab() : tabs.get(activeTabId);
  const contents = activeTab?.kind === 'web' && !activeTab.error ? activeTab.view.webContents : null;
  if (name === 'zoomIn') {
    if (contents) contents.setZoomLevel(Math.min(8, contents.getZoomLevel() + 1));
    syncToolbarPanelData();
    return getToolbarPanelPayload();
  }
  if (name === 'zoomOut') {
    if (contents) contents.setZoomLevel(Math.max(-7, contents.getZoomLevel() - 1));
    syncToolbarPanelData();
    return getToolbarPanelPayload();
  }
  if (name === 'zoomReset') {
    if (contents) contents.setZoomLevel(0);
    syncToolbarPanelData();
    return getToolbarPanelPayload();
  }
  if (name === 'toggleBookmarksBar') {
    store.updateSettings({ showBookmarksBar: !store.state.settings.showBookmarksBar });
    await persistAndSendLibrary({ errorMessage: 'The bookmarks bar setting could not be saved.' });
    updateViewBounds();
    syncToolbarPanelData();
    return getToolbarPanelPayload();
  }
  hideToolbarPanel();
  if (name === 'newTab') {
    if (!priv) traceWindow('menu');
    (priv?.createTab || createTab)();
  }
  else if (name === 'newPrivateWindow') openPrivateWindow();
  else if (name === 'toggleFullscreen') {
    stability.toggleFullscreen(owner);
  } else if (name === 'openInternal' && INTERNAL_PAGES.has(payload)) {
    (priv?.createInternalTab || createInternalTab)(payload);
  } else if (name === 'findInPage') {
    if (owner.isFullScreen()) (priv?.setFullscreenChromeVisible || setFullscreenChromeVisible)(true);
    owner.webContents.focus();
    owner.webContents.send('browser:show-find');
  } else if (name === 'clearBrowsingData') {
    owner.webContents.send('browser:clear-data');
  }
  return true;
});

function openCustomToolbarPanel(mode, position, owner = browserWindow) {
  if (!owner || owner.isDestroyed()) return { open: false };
  if (activeToolbarMenu) {
    const prev = activeToolbarMenu;
    activeToolbarMenu = null;
    prev.menu.closePopup(browserWindow);
    if (browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.webContents.send('browser:toolbar-menu-closed', prev.kind);
    }
  }
  hideShieldsPanel();
  if (getPanelOwner(toolbarPanelWindow) && getPanelOwner(toolbarPanelWindow) !== owner) {
    hideToolbarPanel();
    toolbarPanelWindow.destroy();
    toolbarPanelLastPosition = undefined;
  }
  const now = Date.now();
  const suppressReopen = position?.suppressReopen === true;
  const panelOpen = toolbarPanelOpening || panelIsVisible(toolbarPanelWindow, owner);
  if (panelOpen && toolbarPanelMode === mode) {
    hideToolbarPanel();
    lastClosedToolbarMenu = { kind: null, at: 0 };
    return { open: false };
  }
  if (suppressReopen || (lastClosedToolbarMenu.ownerId === owner.id && lastClosedToolbarMenu.kind === mode
    && now - lastClosedToolbarMenu.at < ANCHORED_PANEL_BLUR_GUARD_MS)) {
    lastClosedToolbarMenu = { kind: null, at: 0 };
    owner.webContents.send('browser:toolbar-menu-closed', mode);
    return { open: false };
  }
  if (panelOpen) hideToolbarPanel();
  toolbarPanelMode = mode;
  toolbarPanelLastPosition = position || toolbarPanelLastPosition;
  if (!toolbarPanelWindow || toolbarPanelWindow.isDestroyed()) {
    createToolbarPanelWindow(owner);
  }
  positionToolbarPanel();
  toolbarPanelOpenId += 1;
  toolbarPanelOpening = true;
  syncToolbarPanelData();
  return { open: true };
}

function showBrowserToolbarMenu(position, owner) {
  return openCustomToolbarPanel('browser', position, owner);
}

function showShieldsToolbarMenu(position, owner = browserWindow) {
  if (!owner || owner.isDestroyed()) return { open: false };
  if (activeToolbarMenu) {
    const prev = activeToolbarMenu;
    activeToolbarMenu = null;
    prev.menu.closePopup(browserWindow);
    if (browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.webContents.send('browser:toolbar-menu-closed', prev.kind);
    }
  }
  hideToolbarPanel();
  if (getPanelOwner(shieldsPanelWindow) && getPanelOwner(shieldsPanelWindow) !== owner) {
    hideShieldsPanel();
    shieldsPanelWindow.destroy();
    shieldsPanelLastPosition = undefined;
  }
  const now = Date.now();
  const suppressReopen = position?.suppressReopen === true;
  if (shieldsPanelOpening || panelIsVisible(shieldsPanelWindow, owner)) {
    hideShieldsPanel();
    lastClosedToolbarMenu = { kind: null, at: 0 };
    return { open: false };
  }
  if (suppressReopen || (lastClosedToolbarMenu.ownerId === owner.id && lastClosedToolbarMenu.kind === 'shields'
    && now - lastClosedToolbarMenu.at < ANCHORED_PANEL_BLUR_GUARD_MS)) {
    lastClosedToolbarMenu = { kind: null, at: 0 };
    owner.webContents.send('browser:toolbar-menu-closed', 'shields');
    return { open: false };
  }
  shieldsPanelLastPosition = position || shieldsPanelLastPosition;
  if (!shieldsPanelWindow || shieldsPanelWindow.isDestroyed()) {
    createShieldsPanelWindow(owner);
  }
  positionShieldsPanel();
  shieldsPanelOpenId += 1;
  shieldsPanelOpening = true;
  syncShieldsPanelData();
  return { open: true };
}

function showExtensionsToolbarMenu(position, owner) {
  return openCustomToolbarPanel('extensions', position, owner);
}

async function showBookmarkToolbarMenu(position, priv) {
  const owner = priv?.win || browserWindow;
  const tab = priv ? priv.getActiveTab() : tabs.get(activeTabId);
  if (tab?.kind !== 'web' || tab.error) {
    throw new Error('Only web pages can be bookmarked.');
  }
  const wasOpen = getPanelOwner(toolbarPanelWindow) === owner && toolbarPanelMode === 'bookmark'
    && (toolbarPanelOpening || toolbarPanelWindow.isVisible());
  if (wasOpen || position?.suppressReopen) {
    return openCustomToolbarPanel('bookmark', position, owner);
  }
  const url = tab.view.webContents.getURL();
  const resolvedFavicon = tab.favicon || store.findBookmarkFavicon(url);
  const existing = store.state.bookmarks.find((entry) => entry.url === url);
  let targetBookmark = existing;
  let created = false;
  if (!existing) {
    const result = store.upsertBookmark(url, {
      title: tab.title || url,
      folder: 'bar',
      favicon: resolvedFavicon,
    });
    targetBookmark = result.bookmark;
    created = result.created;
    await persistAndSendLibrary({ errorMessage: 'The bookmark could not be saved.' });
    updateViewBounds();
  } else if (resolvedFavicon && existing.favicon !== resolvedFavicon) {
    store.updateBookmarkFavicon(url, resolvedFavicon);
    targetBookmark = store.state.bookmarks.find((entry) => entry.id === existing.id) || existing;
    await persistAndSendLibrary();
  }
  toolbarPanelBookmarkState = { bookmarkId: targetBookmark.id, created };
  priv?.sendState();
  return openCustomToolbarPanel('bookmark', position, owner);
}

async function toggleActiveBookmark(controller) {
  const tab = controller ? controller.getActiveTab() : tabs.get(activeTabId);
  if (tab?.kind !== 'web' || tab.error || !tab.view || tab.view.webContents.isDestroyed()) {
    throw new Error('Only web pages can be bookmarked.');
  }
  const contents = tab.view.webContents;
  const currentUrl = contents.getURL();
  const isBookmarked = store.toggleBookmark(currentUrl, tab.title, {
    favicon: tab.favicon || store.findBookmarkFavicon(currentUrl),
  });
  await persistAndSendLibrary({ errorMessage: 'The bookmark could not be saved.' });
  updateViewBounds();
  return isBookmarked;
}

function getUrlOrigin(address) {
  try {
    return new URL(address).origin;
  } catch {
    return '';
  }
}

function rankFaviconCandidate(candidate) {
  const lower = candidate.toLowerCase();
  if (/^data:image\/(?:png|webp|gif|svg\+xml);base64,/i.test(lower)) return 0;
  if (/\.png(?:[?#]|$)/i.test(lower)) {
    if (/(?:32x32|48x48|32|48)/i.test(lower)) return 1;
    return 2;
  }
  if (/\.(?:svg|webp|gif|jpe?g)(?:[?#]|$)/i.test(lower)) return 3;
  if (/\.ico(?:[?#]|$)/i.test(lower) || /^data:image\/(?:x-icon|vnd\.microsoft\.icon)/i.test(lower)) return 5;
  return 4;
}

function orderFaviconCandidates(favicons) {
  const seen = new Set();
  const valid = [];
  for (const item of favicons) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!/^(?:https?:|data:image\/)/i.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    valid.push(trimmed);
  }
  valid.sort((a, b) => rankFaviconCandidate(a) - rankFaviconCandidate(b));
  return valid.slice(0, 6);
}

async function decodeFaviconDataUrl(contents, cleanCandidate) {
  if (cleanCandidate.startsWith('data:image/')) {
    if (cleanCandidate.length <= 65536 && /^data:image\/(?:png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(cleanCandidate)) {
      return cleanCandidate;
    }
    return null;
  }
  let timeoutId;
  try {
    const response = await Promise.race([
      contents.session.fetch(cleanCandidate, { credentials: 'omit' }),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Favicon fetch timeout')), 4000);
      }),
    ]);
    clearTimeout(timeoutId);
    if (!response.ok) return null;
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 131072) return null;
    const decoded = nativeImage.createFromBuffer(bytes);
    if (!decoded.isEmpty()) {
      const resized = decoded.resize({ width: 32, height: 32 }).toDataURL();
      return resized.length <= 65536 ? resized : null;
    }
    if (contentType.includes('image/svg+xml') && bytes.length <= 32768) {
      const text = bytes.toString('utf8');
      if (/<svg[\s>]/i.test(text) && !/<script[\s>]/i.test(text)) {
        return `data:image/svg+xml;base64,${bytes.toString('base64')}`;
      }
      return null;
    }
    if (bytes.length <= 49152) {
      const mimeMatch = contentType.match(/^image\/(?:png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon)/i);
      if (mimeMatch) {
        return `data:${mimeMatch[0].toLowerCase()};base64,${bytes.toString('base64')}`;
      }
    }
  } catch {
    clearTimeout(timeoutId);
  }
  return null;
}

async function probePageFaviconFallback(tab) {
  if (!tab?.view || tab.kind !== 'web' || tab.failedNavigation || tab.favicon || tab.faviconFallbackProbed) return;
  const contents = tab.view.webContents;
  if (contents.isDestroyed()) return;
  const pageUrl = contents.getURL();
  if (!isAllowedNavigation(pageUrl)) return;
  tab.faviconFallbackProbed = true;
  let discovered = [];
  try {
    const links = await contents.executeJavaScript(
      `(() => [...document.querySelectorAll('link[rel*="icon"]')].map((el) => el.href).filter(Boolean))()`
    );
    if (Array.isArray(links)) discovered = links;
  } catch { /* Fall back to the root favicon when the document changed. */ }
  try {
    discovered.push(new URL('/favicon.ico', pageUrl).href);
  } catch { /* No root favicon for an invalid page URL. */ }
  if (discovered.length && !contents.isDestroyed() && tab.view?.webContents === contents && contents.getURL() === pageUrl) {
    await updateTabFaviconFromPage(tab, discovered);
  }
}

async function updateTabFaviconFromPage(tab, favicons) {
  if (!tab?.view || tab.kind !== 'web' || tab.view.webContents.isDestroyed()) return;
  if (!Array.isArray(favicons) || !favicons.length) return;
  const contents = tab.view.webContents;
  const pageUrl = contents.getURL();
  const pageOrigin = getUrlOrigin(pageUrl);
  const candidates = orderFaviconCandidates(favicons);
  if (!candidates.length) return;
  let dataUrl = null;
  for (const candidate of candidates) {
    dataUrl = await decodeFaviconDataUrl(contents, candidate);
    if (dataUrl) break;
    if (contents.isDestroyed()) return;
  }
  if (!dataUrl || contents.isDestroyed() || tab.view?.webContents !== contents) return;
  const currentUrl = contents.getURL();
  const currentOrigin = getUrlOrigin(currentUrl);
  if (pageOrigin && currentOrigin ? currentOrigin !== pageOrigin : currentUrl !== pageUrl) return;
  if (tab.kind === 'web' && tab.favicon !== dataUrl) {
    tab.favicon = dataUrl;
    navigationService.syncEntryMetadata(tab, { favicon: dataUrl });
    sendState();
  } else if (tab.nav) {
    const matching = tab.nav.timeline.find((e) => e.kind === 'web' && e.url === currentUrl);
    if (matching) matching.favicon = dataUrl;
  }
  const historyIconChanged = store?.updateHistoryFavicon(currentUrl, dataUrl);
  if (store?.updateBookmarkFavicon(currentUrl, dataUrl)) {
    void persistAndSendLibrary();
  } else if (historyIconChanged) {
    scheduleLibrarySave();
  }
}

const mayCreateWindow = stability.creationLimit(5, 3, full => sendError(full
  ? 'Close a private window before opening another.'
  : 'Dino paused rapid window creation. Try again in a few seconds.'));
function openPrivateWindow(protectedSession = false) {
  if (!storeReady || !mayCreateWindow(privateWindowControllers.size)) {
    traceWindow('window-limit');
    return null;
  }
  return createPrivateWindowController({
    protectedSession: protectedSession === true,
    traceWindow,
    privateLibrary, rememberOrigin,
    app,
    store,
    UI_URL,
    preloadPath: path.join(__dirname, 'preload.js'),
    iconPath: path.join(__dirname, 'assets', IS_MAC ? 'browser-icon.png' : 'browser-icon.ico'),
    filterEngine: privacyFilterEngine,
    malwareGuard: privacyMalwareGuard,
    privacyListsManager,
    getPrimaryLocale,
    registerPrivacyPreload,
    soundManager,
    configurePermissionPolicy,
    handleShortcut,
    showPageContextMenu,
    onStateChanged: (win) => {
      if (panelIsVisible(shieldsPanelWindow, win)) syncShieldsPanelData();
    },
    dismissPanels: dismissOwnedPanels,
    isPanelOpen: (win) => panelIsVisible(shieldsPanelWindow, win) || panelIsVisible(toolbarPanelWindow, win),
    getToolbarHeight: (_win, fsVis, fbOpen) => {
      if (!IS_MAC && _win && !_win.isDestroyed() && _win.isFullScreen() && !fsVis && !fbOpen) return 2;
      const compact = store?.state.settings.density === 'compact';
      const hasBookmarks = (store?.state.bookmarks || []).some((entry) => (entry.folder || 'bar') === 'bar');
      const hasBookmarksBar = store?.state.settings.showBookmarksBar !== false && hasBookmarks;
      return (compact ? 112 : 124) - (hasBookmarksBar ? 0 : 30) + (fbOpen ? 42 : 0);
    },
    getWindowBackgroundColor,
    onPipelineError: () => { pipelineErrorCount += 1; },
    privateWindowControllers,
  });
}

function handleShortcut(event, input, sourceContents, controller = null) {
  if (input.type === 'keyDown' && input.shift && (input.control || input.meta) && input.code === 'KeyQ') {
    event.preventDefault();
    lockVault();
    for (const { win } of [...privateWindowControllers.values()]) {
      if (!win.isDestroyed()) win.destroy();
    }
    return;
  }
  if (input.type === 'keyDown' && !input.isAutoRepeat && input.alt && input.shift && !input.control && !input.meta
    && input.code === soundManager.shortcut(controller?.win || browserWindow)) {
    const win = controller?.win || browserWindow;
    if (win && !win.isDestroyed()) {
      event.preventDefault();
      if (win.isFullScreen()) {
        if (controller) controller.setFullscreenChromeVisible(true);
        else setFullscreenChromeVisible(true);
      }
      win.webContents.send('browser:sound-open');
    }
    return;
  }
  const shortcut = resolveBrowserShortcut(input);
  if (!shortcut) return;
  if (!controller && ['newTab', 'privateWindow', 'restoreClosedTab', 'settings'].includes(shortcut.action)) {
    traceWindow(input.isAutoRepeat ? 'repeat-blocked' : 'shortcut');
  }
  if (input.isAutoRepeat && !['zoomIn', 'zoomOut', 'nextTab', 'previousTab', 'findNext'].includes(shortcut.action)) {
    event.preventDefault();
    return;
  }
  if (controller) {
    const tab = controller.getActiveTab();
    const wc = tab?.kind === 'web' ? tab.view?.webContents : null;
    if (shortcut.action === 'stop' && !controller.findBarOpen && !tab?.isLoading) return;
    switch (shortcut.action) {
      case 'clearBrowsingData': controller.win.webContents.send('browser:clear-data'); break;
      case 'bookmark':
        void toggleActiveBookmark(controller).catch(error => controller.sendError(error.message));
        break;
      case 'selectTab': selectTabIndex(shortcut.index, controller); break;
      case 'settings':
      case 'history':
      case 'bookmarks':
      case 'downloads': controller.createInternalTab(shortcut.action); break;
      case 'tabSearch': controller.createInternalTab('tab-search'); break;
      case 'zoomIn': wc?.setZoomLevel(Math.min(8, wc.getZoomLevel() + 1)); break;
      case 'zoomOut': wc?.setZoomLevel(Math.max(-7, wc.getZoomLevel() - 1)); break;
      case 'zoomReset': wc?.setZoomLevel(0); break;
      case 'focusCycle':
        if (sourceContents !== controller.win.webContents) {
          controller.win.webContents.focus();
          controller.win.webContents.send('browser:focus-address');
        } else controller.win.webContents.send('browser:cycle-focus', { reverse: shortcut.reverse });
        break;
      case 'focusAddress':
        if (controller.win.isFullScreen()) controller.setFullscreenChromeVisible(true);
        controller.win.webContents.focus();
        controller.win.webContents.send('browser:focus-address');
        break;
      case 'newTab': controller.createTab(); break;
      case 'closeTab': controller.closeTab(controller.activeTabId); break;
      case 'nextTab': controller.switchTabByOffset(1); break;
      case 'previousTab': controller.switchTabByOffset(-1); break;
      case 'reload': if (wc) wc.reload(); break;
      case 'hardReload': if (wc) wc.reloadIgnoringCache(); break;
      case 'back':
      case 'forward':
        controller.gestureController?.navigateFromPlatformCommand(tab, shortcut.action);
        break;
      case 'home': controller.pushHomeInActiveTab(); break;
      case 'find':
        if (controller.win.isFullScreen()) controller.setFullscreenChromeVisible(true);
        controller.win.webContents.focus();
        controller.win.webContents.send('browser:show-find');
        break;
      case 'findNext':
        if (controller.findBarOpen) controller.win.webContents.send('browser:find-next', { reverse: shortcut.reverse });
        break;
      case 'stop': {
        if (controller.findBarOpen) {
          const target = getFindContents(tab, controller.win.webContents);
          target.stopFindInPage('clearSelection');
          controller.setFindOpen(false);
          controller.win.webContents.send('browser:find-closed');
          target.focus();
        } else {
          wc?.stop();
        }
        break;
      }
      case 'privateWindow': openPrivateWindow(); break;
      case 'fullscreen': stability.toggleFullscreen(controller.win); break;
      case 'devTools': if (wc) wc.openDevTools({ mode: 'detach' }); break;
      default: return;
    }
    event.preventDefault();
    return;
  }
  const activeTab = tabs.get(activeTabId);
  if (
    shortcut.action === 'stop'
    && !findBarOpen
    && !(activeTab?.kind === 'web' && activeTab.isLoading)
  ) return;
  event.preventDefault();
  const contents = activeTab?.kind === 'web' ? activeTab.view.webContents : null;
  switch (shortcut.action) {
    case 'focusAddress':
      if (browserWindow.isFullScreen()) setFullscreenChromeVisible(true);
      browserWindow.webContents.focus();
      browserWindow.webContents.send('browser:focus-address');
      break;
    case 'focusCycle':
      if (browserWindow.isFullScreen()) setFullscreenChromeVisible(true);
      if (sourceContents && sourceContents !== browserWindow.webContents) {
        browserWindow.webContents.focus();
        const showBookmarks = store.state.settings.showBookmarksBar !== false && (store.state.bookmarks?.length || 0) > 0;
        browserWindow.webContents.send(shortcut.reverse && showBookmarks
          ? 'browser:focus-bookmarks'
          : 'browser:focus-address');
      } else {
        browserWindow.webContents.send('browser:cycle-focus', { reverse: shortcut.reverse });
      }
      break;
    case 'newTab':
      if (browserWindow.isFullScreen()) setFullscreenChromeVisible(true);
      createTab();
      break;
    case 'closeTab': closeTab(activeTabId); break;
    case 'restoreClosedTab': restoreClosedTab(); break;
    case 'nextTab': switchTabByOffset(1); break;
    case 'previousTab': switchTabByOffset(-1); break;
    case 'selectTab': selectTabIndex(shortcut.index); break;
    case 'history': createInternalTab('history'); break;
    case 'bookmarks': createInternalTab('bookmarks'); break;
    case 'settings': createInternalTab('settings'); break;
    case 'tabSearch': createInternalTab('tab-search'); break;
    case 'downloads': createInternalTab('downloads'); break;
    case 'home':
      if (activeTab) navigationService.pushInternalPage(activeTab, 'home');
      else createInternalTab('home');
      break;
    case 'bookmark': toggleActiveBookmark().catch((error) => sendError(error.message)); break;
    case 'bookmarkAllTabs': {
      try {
        store.bookmarkTabs([...tabs.values()].filter(tab => tab.kind === 'web').map(getTabState));
      } catch (error) {
        sendError(error.message);
        break;
      }
      void persistAndSendLibrary({ errorMessage: 'Bookmarks could not be saved.' }).catch((error) => sendError(error.message));
      break;
    }
    case 'reload':
      if (contents) contents.reload();
      else sendLibrary();
      break;
    case 'hardReload':
      if (contents) contents.reloadIgnoringCache();
      else sendLibrary();
      break;
    case 'back':
    case 'forward':
      gestureController.navigateFromPlatformCommand(activeTab, shortcut.action);
      break;
    case 'find':
      if (browserWindow.isFullScreen()) setFullscreenChromeVisible(true);
      browserWindow.webContents.send('browser:show-find');
      break;
    case 'findNext': browserWindow.webContents.send('browser:find-next', { reverse: shortcut.reverse }); break;
    case 'clearBrowsingData': browserWindow.webContents.send('browser:clear-data'); break;
    case 'toggleBookmarksBar':
      store.updateSettings({ showBookmarksBar: !store.state.settings.showBookmarksBar });
      void persistAndSendLibrary({ errorMessage: 'The bookmarks bar setting could not be saved.' })
        .then(() => updateViewBounds())
        .catch((error) => sendError(error.message));
      break;
    case 'print':
      if (contents) contents.print();
      else sendError('Print is available for web pages only.');
      break;
    case 'savePage':
      if (contents) {
        void dialog.showSaveDialog(browserWindow, {
          title: 'Save page',
          defaultPath: `${(activeTab.title || 'page').replace(/[<>:"/\\|?*]/g, '_').slice(0, 80)}.html`,
          filters: [{ name: 'Complete web page', extensions: ['html'] }],
        }).then(({ canceled, filePath }) => {
          if (!canceled && filePath) return contents.savePage(filePath, 'HTMLComplete');
          return undefined;
        }).catch((error) => sendError(error.message || 'The page could not be saved.'));
      }
      break;
    case 'viewSource': {
      const currentUrl = contents?.getURL() || '';
      if (contents && !activeTab.error && isAllowedNavigation(currentUrl)) {
        createTab(`view-source:${currentUrl}`);
      } else {
        sendError('View source is available for web pages only.');
      }
      break;
    }
    case 'devTools': if (contents) contents.openDevTools({ mode: 'detach' }); break;
    case 'zoomIn': contents?.setZoomLevel(Math.min(8, contents.getZoomLevel() + 1)); break;
    case 'zoomOut': contents?.setZoomLevel(Math.max(-7, contents.getZoomLevel() - 1)); break;
    case 'zoomReset': contents?.setZoomLevel(0); break;
    case 'fullscreen': stability.toggleFullscreen(browserWindow); break;
    case 'stop':
      if (findBarOpen) {
        contents?.stopFindInPage('clearSelection');
        findBarOpen = false;
        browserWindow.webContents.send('browser:find-closed');
        updateViewBounds();
      } else if (activeTab?.kind === 'web' && activeTab.isLoading) {
        contents.stop();
      }
      break;
    case 'newWindow': sendError('Multiple standard windows are not supported yet.'); break;
    case 'privateWindow': openPrivateWindow(); break;
    default: break;
  }
}

function getActiveTab(event) {
  const priv = assertTrustedUiSender(event);
  if (priv) {
    const tab = priv.getActiveTab();
    if (!tab) throw new Error('There is no active private tab.');
    return tab;
  }
  const tab = tabs.get(activeTabId);
  if (!tab) {
    throw new Error('There is no active browser tab.');
  }
  return tab;
}

function assertTrustedUiSender(event) {
  const priv = privateWindowControllers.get(event.sender?.id);
  if (priv && !priv.win.isDestroyed() && event.senderFrame === priv.win.webContents.mainFrame && isTrustedUiUrl(event.senderFrame.url, UI_URL)) {
    return priv;
  }
  if (
    !browserWindow
    || browserWindow.isDestroyed()
    || event.sender !== browserWindow.webContents
    || !event.senderFrame
    || event.senderFrame !== browserWindow.webContents.mainFrame
    || !isTrustedUiUrl(event.senderFrame.url, UI_URL)
  ) {
    throw new Error('Browser action came from an untrusted sender.');
  }
  return null;
}

function findWebTabAndSecret(webContentsId) {
  const primaryTab = tabsByWebContentsId.get(webContentsId);
  if (primaryTab) {
    return { tab: primaryTab, farbleSecret: SESSION_FARBLE_SECRET };
  }
  for (const ctrl of privateWindowControllers.values()) {
    const privTab = ctrl.tabsByWebContentsId.get(webContentsId);
    if (privTab) {
      return { tab: privTab, farbleSecret: ctrl.farbleSecret, privateController: ctrl };
    }
  }
  return { tab: null, farbleSecret: SESSION_FARBLE_SECRET };
}

ipcMain.handle('browser:navigate', (event, address) => {
  if (typeof address !== 'string') {
    throw new TypeError('Address must be a string.');
  }
  const priv = assertTrustedUiSender(event);
  if (priv) return priv.navigateActiveTab(address);
  return navigateActiveTab(address);
});
ipcMain.handle('browser:new-tab', (event, address, source) => {
  const priv = assertTrustedUiSender(event);
  if (priv) {
    if (address === undefined || address === '') return priv.createTab();
    if (typeof address === 'string') return priv.createTab(address);
    throw new TypeError('New tab address must be text.');
  }
  traceWindow(['pointer', 'middle', 'shortcut'].includes(source) ? source : 'internal');
  if (address === undefined || address === '') return createTab();
  if (typeof address === 'string') return createTab(address);
  throw new TypeError('New tab address must be text.');
});
ipcMain.handle('browser:reorder-tab', (event, fromId, toId) => {
  const priv = assertTrustedUiSender(event);
  return reorderTab(fromId, toId, priv);
});
ipcMain.handle('browser:show-tab-menu', (event, id) => {
  const priv = assertTrustedUiSender(event);
  showTabContextMenu(id, priv);
});
ipcMain.handle('browser:tab-group', (event, id, action, value) => {
  const priv = assertTrustedUiSender(event);
  const ownerTabs = priv?.tabs || tabs;
  const members = [...ownerTabs.values()].filter((tab) => tab.group && tab.group.id === id);
  if (!members.length) return false;
  if (action === 'rename') {
    const name = cleanGroupName(value);
    if (!name) return false;
    updateTabGroup(ownerTabs, id, { name });
  } else if (action === 'toggle') {
    const collapsed = !members[0].group.collapsed;
    updateTabGroup(ownerTabs, id, { collapsed });
    const ownerActive = priv ? priv.getActiveTab()?.id : activeTabId;
    if (collapsed && members.some((tab) => tab.id === ownerActive)) {
      const next = [...ownerTabs.values()].find((tab) => tab.group?.id !== id && !tab.group?.collapsed);
      if (next) (priv?.activateTab || activateTab)(next.id);
      else if (!(priv?.createTab || createTab)()) {
        // Never leave a collapsed group with its active member still visible.
        updateTabGroup(ownerTabs, id, { collapsed: false });
        (priv?.sendState || sendState)();
        if (!priv) traceWindow('group-rollback');
        return false;
      }
    }
  } else {
    return false;
  }
  (priv?.sendState || sendState)();
  return true;
});
ipcMain.handle('browser:show-bookmark-menu', (event, id) => {
  const priv = assertTrustedUiSender(event);
  showBookmarkContextMenu(id, priv);
});
ipcMain.handle('browser:show-bookmark-panel', (event, position) => {
  const priv = assertTrustedUiSender(event);
  return showBookmarkToolbarMenu(position, priv);
});
ipcMain.handle('browser:show-browser-menu', (event, position) => {
  const priv = assertTrustedUiSender(event);
  return showBrowserToolbarMenu(position, priv?.win);
});
ipcMain.handle('browser:show-shields-menu', (event, position) => {
  const priv = assertTrustedUiSender(event);
  return showShieldsToolbarMenu(position, priv?.win);
});
ipcMain.handle('browser:show-extensions-menu', (event, position) => {
  const priv = assertTrustedUiSender(event);
  return showExtensionsToolbarMenu(position, priv?.win);
});
ipcMain.on('browser:focus-chrome', (event) => {
  const priv = assertTrustedUiSender(event);
  const targetWin = priv ? priv.win : browserWindow;
  if (targetWin && !targetWin.isDestroyed() && !targetWin.webContents.isDestroyed()) {
    targetWin.webContents.focus();
  }
});
ipcMain.handle('browser:focus-page', (event) => {
  const priv = assertTrustedUiSender(event);
  if (priv) {
    const pTab = priv.getActiveTab();
    if (pTab?.kind === 'web' && !pTab.error) pTab.view.webContents.focus();
    else priv.win.webContents.send('browser:focus-internal-page');
    return;
  }
  if (browserWindow.isFullScreen() && !findBarOpen) setFullscreenChromeVisible(false);
  const tab = tabs.get(activeTabId);
  if (tab?.kind === 'web' && !tab.error) tab.view.webContents.focus();
  else browserWindow.webContents.send('browser:focus-internal-page');
});
ipcMain.handle('browser:set-fullscreen-chrome', (event, visible) => {
  assertTrustedUiSender(event);
  if (typeof visible !== 'boolean') throw new TypeError('Fullscreen bar state must be boolean.');
  if (browserWindow.isFullScreen()) setFullscreenChromeVisible(visible);
});
ipcMain.handle('browser:set-find-open', (event, open) => {
  const priv = assertTrustedUiSender(event);
  if (typeof open !== 'boolean') throw new TypeError('Find bar state must be boolean.');
  if (priv) return priv.setFindOpen(open);
  findBarOpen = open;
  updateViewBounds();
});
function getFindContents(tab, shellContents) {
  const contents = tab?.kind === 'web' && !tab.error ? tab.view?.webContents : null;
  return contents && !contents.isDestroyed() ? contents : shellContents;
}
function getTrustedFindContents(event) {
  const priv = assertTrustedUiSender(event);
  const tab = priv ? priv.getActiveTab() : tabs.get(activeTabId);
  return getFindContents(tab, event.sender);
}
ipcMain.handle('browser:find-page', (event, query, options = {}) => {
  const contents = getTrustedFindContents(event);
  if (typeof query !== 'string' || query.length > 500) throw new TypeError('Find text must be under 500 characters.');
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Find options are invalid.');
  if (!query) {
    contents.stopFindInPage('clearSelection');
    return null;
  }
  return contents.findInPage(query, {
    forward: options.forward !== false,
    findNext: options.findNext !== false,
    matchCase: options.matchCase === true,
  });
});
ipcMain.handle('browser:stop-find', (event) => {
  getTrustedFindContents(event).stopFindInPage('clearSelection');
});
ipcMain.handle('browser:switch-tab', (event, id) => {
  const priv = assertTrustedUiSender(event);
  if (priv) return priv.activateTab(id);
  return activateTab(id);
});
ipcMain.handle('browser:close-tab', (event, id) => {
  const priv = assertTrustedUiSender(event);
  if (priv) return priv.closeTab(id);
  return closeTab(id);
});
ipcMain.handle('browser:restore-closed-tab', (event, restoreId) => {
  if (assertTrustedUiSender(event)) return;
  restoreClosedTab(restoreId);
});
function findTrackedWebTabAndNav(contentsId) {
  const mainTab = tabsByWebContentsId.get(contentsId);
  if (mainTab) return { tab: mainTab, navService: navigationService, gestureCtrl: gestureController };
  for (const controller of privateWindowControllers.values()) {
    const privTab = controller.tabsByWebContentsId?.get(contentsId);
    if (privTab) return { tab: privTab, navService: controller.navigationService, gestureCtrl: controller.gestureController };
  }
  return { tab: null, navService: navigationService, gestureCtrl: gestureController };
}

function getActiveTabAndNav(event) {
  const priv = assertTrustedUiSender(event);
  if (priv) {
    const tab = priv.getActiveTab();
    if (!tab) throw new Error('There is no active private tab.');
    return { tab, navService: priv.navigationService, gestureCtrl: priv.gestureController, win: priv.win };
  }
  const tab = tabs.get(activeTabId);
  if (!tab) throw new Error('There is no active browser tab.');
  return { tab, navService: navigationService, gestureCtrl: gestureController, win: browserWindow };
}

function sanitizeWheelSample(raw, allowPage = false) {
  if (!raw || typeof raw !== 'object') return null;
  const { dx, dy } = raw;
  if (raw.deltaMode !== undefined && raw.deltaMode !== 0 && raw.deltaMode !== 1
    && !(allowPage && raw.deltaMode === 2)) return null;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) > 5000 || Math.abs(dy) > 5000) return null;
  return {
    dx,
    dy,
    deltaMode: raw.deltaMode ?? 0,
    sampleCount: Number.isInteger(raw.sampleCount) ? Math.max(1, Math.min(8, raw.sampleCount)) : 1,
    pointerY: Number.isFinite(raw.pointerY) ? Math.max(0, Math.min(4000, raw.pointerY)) : 300,
    viewWidth: Number.isFinite(raw.viewWidth) && raw.viewWidth > 0 ? Math.min(8000, raw.viewWidth) : 1280,
    ctrl: Boolean(raw.ctrl),
    shift: Boolean(raw.shift),
    alt: Boolean(raw.alt),
    meta: Boolean(raw.meta),
    isTrusted: raw.isTrusted === true,
    defaultPrevented: Boolean(raw.defaultPrevented),
    pageConsumed: Boolean(raw.pageConsumed),
    composing: Boolean(raw.composing),
    lastKeyAt: Number.isFinite(raw.lastKeyAt) ? raw.lastKeyAt : 0,
    mouseDown: Boolean(raw.mouseDown),
    fullscreen: Boolean(raw.fullscreen),
    hasSensitiveInput: Boolean(raw.hasSensitiveInput),
    phase: typeof raw.phase === 'string' ? raw.phase : undefined,
    momentumPhase: typeof raw.momentumPhase === 'string' ? raw.momentumPhase : undefined,
    source: typeof raw.source === 'string' ? raw.source : 'touchpad',
  };
}

ipcMain.on('gesture:wheel-event', (event, rawSample) => {
  if (!event.senderFrame) return;
  const sample = sanitizeWheelSample(rawSample);
  if (!sample) return;
  const { tab, gestureCtrl } = findTrackedWebTabAndNav(event.sender.id);
  if (!gestureCtrl?.acceptsWebInput(tab, event.sender)) return;
  if (event.senderFrame !== event.sender.mainFrame) sample.pageConsumed = true;
  gestureCtrl.handleWheelEvent(sample);
});
ipcMain.on('browser:gesture-wheel', (event, rawSample) => {
  const priv = assertTrustedUiSender(event);
  const sample = sanitizeWheelSample(rawSample);
  if (!sample) return;
  const ctrl = priv ? priv.gestureController : gestureController;
  ctrl?.handleWheelEvent(sample);
});
ipcMain.on('gesture:stage-ready', (event) => {
  const priv = assertTrustedUiSender(event);
  const ctrl = priv ? priv.gestureController : gestureController;
  ctrl?.onStagePainted();
});
ipcMain.on('gesture-overlay:ready', (event) => {
  if (gestureOverlayManager.markReady(event.sender)) return;
  for (const priv of privateWindowControllers.values()) {
    if (priv.gestureOverlayManager?.markReady(event.sender)) return;
  }
});
ipcMain.on('gesture-overlay:stats', (event, stats) => {
  if (!stats || typeof stats !== 'object') return;
  const ovl = gestureOverlayManager.getWindow();
  if (ovl && !ovl.isDestroyed() && event.sender === ovl.webContents) {
    if (browserWindow && !browserWindow.isDestroyed()) browserWindow.webContents.send('browser:gesture-stats', stats);
    return;
  }
  for (const priv of privateWindowControllers.values()) {
    const pOvl = priv.gestureOverlayManager?.getWindow();
    if (pOvl && !pOvl.isDestroyed() && event.sender === pOvl.webContents) {
      if (priv.win && !priv.win.isDestroyed()) priv.win.webContents.send('browser:gesture-stats', stats);
      return;
    }
  }
});
ipcMain.handle('browser:set-gesture-calibration', (event, enabled) => {
  const priv = assertTrustedUiSender(event);
  const ctrl = priv ? priv.gestureController : gestureController;
  if (typeof enabled !== 'boolean') throw new TypeError('Gesture setup state must be a boolean.');
  return ctrl?.setCalibration(enabled) ?? null;
});
ipcMain.on('browser:measure-gesture-calibration', (event, rawSample) => {
  const priv = assertTrustedUiSender(event);
  const sample = sanitizeWheelSample(rawSample, true);
  if (!sample?.isTrusted) return;
  const ctrl = priv ? priv.gestureController : gestureController;
  ctrl?.measureCalibrationWheel(sample);
});
ipcMain.handle('browser:swipe-state', (event) => {
  if (event.senderFrame !== event.sender.mainFrame) {
    return { canGoBack: false, canGoForward: false };
  }
  const { tab, navService } = findTrackedWebTabAndNav(event.sender.id);
  if (!tab || tab.kind !== 'web' || tab.error) {
    return { canGoBack: false, canGoForward: false };
  }
  return {
    canGoBack: navService.canGoBack(tab),
    canGoForward: navService.canGoForward(tab),
  };
});
ipcMain.on('browser:swipe-navigate', (event, direction) => {
  if (event.senderFrame !== event.sender.mainFrame) return;
  const { tab, navService } = findTrackedWebTabAndNav(event.sender.id);
  if (!tab || tab.kind !== 'web' || tab.error) return;
  if (direction === 'back') navService.goBack(tab);
  else if (direction === 'forward') navService.goForward(tab);
});
ipcMain.handle('browser:back', (event) => {
  const { tab, navService, gestureCtrl } = getActiveTabAndNav(event);
  gestureCtrl?.animateButtonStep(tab, 'back');
  navService.goBack(tab);
});
ipcMain.handle('browser:forward', (event) => {
  const { tab, navService, gestureCtrl } = getActiveTabAndNav(event);
  gestureCtrl?.animateButtonStep(tab, 'forward');
  navService.goForward(tab);
});
ipcMain.handle('browser:nav-entries', (event, direction) => {
  const { tab, navService } = getActiveTabAndNav(event);
  if (direction !== 'back' && direction !== 'forward') return [];
  return navService.getDropdownEntries(tab, direction);
});
ipcMain.handle('browser:go-to-history-index', (event, index) => {
  const { tab, navService } = getActiveTabAndNav(event);
  if (!Number.isInteger(index)) throw new TypeError('History index must be an integer.');
  return navService.goToIndex(tab, index);
});
ipcMain.handle('browser:show-nav-history-menu', (event, direction, position = {}) => {
  const { tab, navService, win } = getActiveTabAndNav(event);
  if (direction !== 'back' && direction !== 'forward') return false;
  const entries = navService.getDropdownEntries(tab, direction);
  if (!entries.length) return false;
  const template = entries.slice(0, 15).map((item) => ({
    label: String(item.title || item.url || 'New tab').slice(0, 80),
    click: () => navService.goToIndex(tab, item.index),
  }));
  const x = Number.isFinite(position?.x) ? Math.round(position.x) : undefined;
  const y = Number.isFinite(position?.y) ? Math.round(position.y) : undefined;
  Menu.buildFromTemplate(template).popup({ window: win, ...(x !== undefined && y !== undefined ? { x, y } : {}) });
  return true;
});
ipcMain.handle('browser:reload', (event) => {
  const tab = getActiveTab(event);
  if (tab.kind === 'web') {
    tab.view.webContents.reload();
    tab.view.webContents.focus();
  } else if (tab.kind === 'internal') {
    sendLibrary();
  }
});
ipcMain.handle('browser:stop', (event) => {
  const tab = getActiveTab(event);
  if (tab.kind === 'web' && tab.isLoading) {
    tab.view.webContents.stop();
    tab.view.webContents.focus();
  }
});
ipcMain.handle('browser:open-http-fallback', (event) => {
  const tab = getActiveTab(event);
  if (tab.kind !== 'web' || !tab.pendingHttpFallback || !tab.error) {
    throw new Error('An HTTP fallback is not available for this page.');
  }
  tab.markNextNavigationInsecure = true;
  return tab.view.webContents.loadURL(tab.pendingHttpFallback).catch((error) => {
    console.error('Unable to open HTTP fallback:', error);
    sendError('The HTTP version of this page could not be opened.');
  });
});
ipcMain.handle('browser:open-internal', (event, page) => {
  const priv = assertTrustedUiSender(event);
  if (priv) return priv.createInternalTab(page);
  return createInternalTab(page);
});
ipcMain.handle('browser:is-private-window', (event) => {
  const priv = assertTrustedUiSender(event);
  return Boolean(priv?.isPrivate);
});
ipcMain.handle('browser:new-private-window', (event) => {
  assertTrustedUiSender(event);
  openPrivateWindow();
  return true;
});
ipcMain.handle('browser:toggle-bookmark', (event) => {
  return toggleActiveBookmark(assertTrustedUiSender(event));
});
ipcMain.handle('browser:update-bookmark', async (event, payload) => {
  assertTrustedUiSender(event);
  if (!payload || typeof payload.id !== 'string' || !payload.patch || typeof payload.patch !== 'object') {
    throw new TypeError('Bookmark update is invalid.');
  }
  const updated = store.updateBookmark(payload.id, payload.patch);
  if (!updated) return null;
  await persistAndSendLibrary({ errorMessage: 'The bookmark could not be updated.' });
  updateViewBounds();
  return updated;
});
ipcMain.handle('browser:remove-bookmark', async (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Bookmark id must be a string.');
  store.removeBookmark(id);
  await persistAndSendLibrary({ errorMessage: 'The bookmark could not be removed.' });
  updateViewBounds();
});
ipcMain.handle('browser:get-library', (event) => {
  return assertTrustedUiSender(event) ? privateLibrary() : getLibraryState();
});
ipcMain.handle('browser:get-about', (event) => {
  assertTrustedUiSender(event);
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
  };
});
ipcMain.handle('browser:get-update-status', (event) => {
  assertTrustedUiSender(event);
  return updateStatus;
});
ipcMain.handle('browser:check-updates', (event) => {
  assertTrustedUiSender(event);
  return checkForBrowserUpdates();
});
ipcMain.handle('browser:install-update', async (event) => {
  assertTrustedUiSender(event);
  if (MAC_PREVIEW && !MAC_SIGNED && updateStatus.state === 'installer-ready' && macInstaller) {
    const { file, update } = macInstaller;
    try {
      await require('./mac-update').verify(file, update);
    } catch (error) {
      if (macInstaller?.update === update) {
        macInstaller = undefined;
        setUpdateStatus('error', { availableVersion: null, percent: 0, error: error.message });
      }
      throw error;
    }
    if (macInstaller?.update !== update) throw new Error('The available installer changed. Check for updates again.');
    const error = await shell.openPath(file);
    if (error) throw new Error(error);
    return 'opened';
  }
  if (!SUPPORTS_APP_UPDATES || updateStatus.state !== 'downloaded') {
    throw new Error('There is no downloaded update ready to install.');
  }
  restartBrowser();
  return true;
});
ipcMain.handle('browser:inspect-extension', async (event) => {
  assertTrustedUiSender(event);
  const result = await dialog.showOpenDialog(browserWindow, {
    title: 'Choose an unpacked extension folder',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length !== 1) return null;
  const inspected = await inspectUnpackedExtension(result.filePaths[0]);
  if (store.state.extensions.some((extension) => extension.path.toLowerCase() === inspected.path.toLowerCase())) {
    throw new Error('That extension folder is already installed.');
  }
  const ticket = randomUUID();
  extensionInstallTickets.set(ticket, inspected);
  setTimeout(() => extensionInstallTickets.delete(ticket), 5 * 60 * 1000).unref?.();
  const { path: extensionPath, ...details } = inspected;
  void extensionPath;
  return { ticket, ...details };
});
ipcMain.handle('browser:install-extension', async (event, ticket) => {
  assertTrustedUiSender(event);
  if (typeof ticket !== 'string') throw new TypeError('Extension install ticket is invalid.');
  const inspected = extensionInstallTickets.get(ticket);
  extensionInstallTickets.delete(ticket);
  if (!inspected) throw new Error('Choose the extension folder again before installing it.');
  let electronId = null;
  if (store.state.settings.extensionSupportEnabled && !extensionSupportRestartRequired) {
    const loaded = await session.fromPartition(BROWSER_SESSION_PARTITION).extensions.loadExtension(inspected.path, { allowFileAccess: false });
    electronId = loaded.id;
  }
  store.addExtension({ ...inspected, electronId });
  if (!store.state.settings.extensionSupportEnabled) {
    store.updateSettings({ extensionSupportEnabled: true });
    extensionSupportRestartRequired = true;
  }
  await persistAndSendLibrary({ errorMessage: 'The extension could not be saved.' });
  return { restartRequired: extensionSupportRestartRequired };
});
ipcMain.handle('browser:set-extension-enabled', (event, key, enabled) => {
  assertTrustedUiSender(event);
  return toggleExtensionByKey(key, enabled);
});
ipcMain.handle('browser:remove-extension', (event, key) => {
  assertTrustedUiSender(event);
  return removeExtensionByKey(key);
});
ipcMain.handle('browser:disable-extension-support', async (event) => {
  assertTrustedUiSender(event);
  if (extensionSupportRestartRequired) throw new Error('Restart the browser before changing extension support.');
  for (const extension of store.state.extensions) {
    if (extension.electronId) session.fromPartition(BROWSER_SESSION_PARTITION).extensions.removeExtension(extension.electronId);
  }
  if (store.state.settings.extensionSupportEnabled) {
    const extensionSession = session.fromPartition('persist:browser-session');
    await extensionSession.clearStorageData();
    await extensionSession.clearCache();
    await extensionSession.clearAuthCache();
  }
  store.state.extensions = [];
  store.updateSettings({ extensionSupportEnabled: false });
  extensionRuntimeErrors.clear();
  extensionSupportRestartRequired = true;
  if (!await persistAndSendLibrary()) throw new Error('Extension settings could not be saved.');
  return true;
});
ipcMain.handle('browser:restart', (event) => {
  assertTrustedUiSender(event);
  restartBrowser();
});
let linkSession;
let linkStatus = 'Off';
function stopLinkSync(status = 'Off') {
  linkSession?.stop();
  clearTimeout(linkSession?.timer);
  linkSession = null;
  linkStatus = status;
}
app.on('will-quit', () => stopLinkSync());

async function mergeLinks(entries) {
  const urls = new Set([...store.snapshot().bookmarks, ...entries].map(entry => entry.url));
  if (urls.size > require('./browser-store').BOOKMARK_LIMIT) throw new Error('Transfer exceeds the bookmark limit. No changes made.');
  const count = store.importBookmarks(entries);
  if (count) await persistAndSendLibrary({ errorMessage: 'Imported bookmarks could not be saved.' });
  return count;
}

async function startLinkSync(folder, phrase) {
  stopLinkSync('Connecting');
  const session = require('./privacy/link-sync').createSync(folder, phrase, () => store.snapshot().bookmarks, mergeLinks);
  linkSession = session;
  const cycle = async () => {
    try {
      await session.tick();
      if (linkSession !== session) return;
      linkStatus = 'Active';
      session.timer = setTimeout(cycle, 30000);
    } catch {
      if (linkSession === session) stopLinkSync('Stopped. Check folder, passphrase and bookmark limits.');
    }
  };
  await cycle();
  return linkStatus;
}

ipcMain.handle('browser:transfer-links', async (event, mode, phrase) => {
  if (assertTrustedUiSender(event)) throw new Error('Use a regular window for bookmark transfers.');
  if (mode === 'status') return linkStatus;
  if (mode === 'stop') { stopLinkSync(); return linkStatus; }
  if (!['import', 'export', 'sync'].includes(mode) || typeof phrase !== 'string' || phrase.length < 8 || phrase.length > 1024) {
    throw new Error('Provide a passphrase of 8 to 1024 characters.');
  }
  if (mode === 'sync') {
    const picked = await dialog.showOpenDialog(browserWindow, { title: 'Sync all bookmarks to a dedicated shared folder', properties: ['openDirectory'] });
    if (picked.canceled || picked.filePaths.length !== 1) return linkStatus;
    return startLinkSync(picked.filePaths[0], phrase);
  }
  const { encryptLinks, decryptLinks, limit } = require('./privacy/link-transfer');
  const filters = [{ name: 'Encrypted Dino bookmarks', extensions: ['dinolinks'] }];
  if (mode === 'export') {
    const result = await dialog.showSaveDialog(browserWindow, { title: 'Export encrypted bookmarks', defaultPath: 'Dino-bookmarks.dinolinks', filters });
    if (result.canceled || !result.filePath) return null;
    const entries = store.snapshot().bookmarks;
    const bytes = await encryptLinks(entries, phrase);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- User selected the destination in the save dialog.
    await fs.writeFile(result.filePath, bytes, { mode: 0o600 });
    return entries.length;
  }
  const result = await dialog.showOpenDialog(browserWindow, { title: 'Merge encrypted bookmarks', properties: ['openFile'], filters });
  if (result.canceled || result.filePaths.length !== 1) return null;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- User selected the source in the open dialog.
  const file = await fs.open(result.filePaths[0], 'r');
  let entries;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new Error('Invalid file.');
    const bytes = Buffer.alloc(info.size);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== bytes.length) throw new Error('Incomplete file.');
    entries = await decryptLinks(bytes, phrase);
  } catch {
    throw new Error('Check the passphrase and choose a Dino bookmarks file.');
  } finally {
    await file.close();
  }
  return mergeLinks(entries);
});
ipcMain.handle('browser:import-bookmarks', async (event) => {
  assertTrustedUiSender(event);
  const result = await dialog.showOpenDialog(browserWindow, {
    title: 'Import exported bookmarks',
    properties: ['openFile'],
    filters: [{ name: 'Bookmarks', extensions: ['html', 'htm', 'json'] }],
  });
  if (result.canceled || result.filePaths.length !== 1) return 0;
  const selectedPath = result.filePaths[0];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path returned by the native file chooser.
  const stats = await fs.stat(selectedPath);
  if (!stats.isFile() || stats.size > BOOKMARK_IMPORT_MAX_BYTES) {
    throw new Error('Choose a bookmarks file smaller than 10 MB.');
  }
  const extension = path.extname(selectedPath).toLowerCase();
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path returned by the native file chooser.
  const entries = parseBookmarkImport(await fs.readFile(selectedPath, 'utf8'), extension);
  const imported = store.importBookmarks(entries);
  if (imported) await persistAndSendLibrary({ errorMessage: 'Imported bookmarks could not be saved.' });
  return imported;
});
ipcMain.on('privacy:frame-bootstrap', (event, rawUrl) => {
  const t0 = perfProbeState ? process.hrtime.bigint() : 0n;
  if (perfProbeState) perfProbeState.ipcCounts.frameBootstrap += 1;
  const frameUrl = event.senderFrame?.url || rawUrl;
  if (
    !storeReady
    || event.sender === browserWindow?.webContents
    || privateWindowControllers.has(event.sender?.id)
    || !isAllowedNavigation(frameUrl)
  ) {
    event.returnValue = null;
    return;
  }
  const { farbleSecret, privateController } = findWebTabAndSecret(event.sender.id);
  const policy = getEffectiveSitePolicy(frameUrl, privateController?.getShieldsSettings() || store.state.settings);
  const siteKey = getSiteKey(frameUrl) || getHostname(frameUrl);
  const cosmetics = privacyFilterEngine?.getCosmetics({ url: frameUrl, classes: [], ids: [], policy }) || { styles: '' };
  event.returnValue = {
    alignLocale: policy.alignLocaleHeaders,
    locale: getPrimaryLocale(),
    gpcEnabled: policy.gpcEnabled,
    dntEnabled: policy.dntEnabled,
    fingerprintProtection: policy.fingerprintProtection,
    fingerprintSeed: deriveOriginSeed(farbleSecret, siteKey),
    youtubeAdBlocking: Boolean(policy.youtubeAdBlocking && isYouTubeHostOrUrl(frameUrl)),
    cosmeticFiltering: policy.cosmeticFiltering,
    baseStyles: cosmetics.styles || '',
  };
  if (perfProbeState) perfProbeState.ipcCounts.frameBootstrapMs += Number(process.hrtime.bigint() - t0) / 1e6;
});
ipcMain.on('privacy:youtube-stat', (event, detail) => {
  if (perfProbeState) perfProbeState.ipcCounts.youtubeStat += 1;
  if (!storeReady || event.sender === browserWindow?.webContents || privateWindowControllers.has(event.sender?.id) || !detail || typeof detail !== 'object') return;
  const { tab } = findWebTabAndSecret(event.sender.id);
  if (!tab) return;
  tab.youtubeBlockedCount = (tab.youtubeBlockedCount || 0) + 1;
  scheduleShieldsState(tab);
});
ipcMain.handle('browser:bypass-malware-host', (event) => {
  const priv = assertTrustedUiSender(event);
  const tab = getActiveTab(event);
  if (tab.kind !== 'web' || !tab.error?.canBypassMalware || !tab.error?.url) return false;
  const domain = getHostname(tab.error.domain || tab.error.url);
  if (domain) {
    if (priv) priv.bypassedMalwareHosts.add(domain);
    else bypassedMalwareHosts.add(domain);
  }
  const targetUrl = tab.error.url;
  tab.malwareBlocked = null;
  tab.view.webContents.loadURL(targetUrl).catch((error) => {
    console.error('Unable to proceed to malware-flagged site:', error);
  });
  return true;
});
ipcMain.handle('perf:get-snapshot', async (event) => {
  assertTrustedUiSender(event);
  if (!perfProbeState) return null;
  const summarize = (arr) => {
    if (!arr.length) return { count: 0, totalMs: 0, p50: 0, p95: 0, p99: 0, max: 0 };
    const sorted = arr.map((x) => x.ms).sort((a, b) => a - b);
    const totalMs = sorted.reduce((s, v) => s + v, 0);
    const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
    return {
      count: sorted.length,
      totalMs: Number(totalMs.toFixed(3)),
      p50: Number(pick(0.5).toFixed(4)),
      p95: Number(pick(0.95).toFixed(4)),
      p99: Number(pick(0.99).toFixed(4)),
      max: Number(sorted[sorted.length - 1].toFixed(4)),
    };
  };
  const gpuInfo = await app.getGPUInfo('basic').catch(() => null);
  const bs = session.fromPartition(BROWSER_SESSION_PARTITION);
  const cacheSizeBytes = typeof bs.getCacheSize === 'function' ? await bs.getCacheSize().catch(() => null) : null;
  return {
    versions: { electron: process.versions.electron, chrome: process.versions.chrome },
    partition: BROWSER_SESSION_PARTITION,
    cacheSizeBytes,
    filterEngineMetrics: privacyFilterEngine?.lastMetrics || null,
    appMetrics: app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, cpu: m.cpu, memory: m.memory })),
    gpuFeatureStatus: app.getGPUFeatureStatus(),
    gpuInfo,
    ipcCounts: { ...perfProbeState.ipcCounts },
    eventLoopDelayMs: {
      min: Number((perfProbeState.eventLoop.min / 1e6).toFixed(2)),
      mean: Number((perfProbeState.eventLoop.mean / 1e6).toFixed(2)),
      p95: Number((perfProbeState.eventLoop.percentile(95) / 1e6).toFixed(2)),
      p99: Number((perfProbeState.eventLoop.percentile(99) / 1e6).toFixed(2)),
      max: Number((perfProbeState.eventLoop.max / 1e6).toFixed(2)),
    },
    pipelineErrorCount,
    pipelineTimings: {
      onBeforeRequest: summarize(perfProbeState.pipelineTimings.onBeforeRequest),
      onBeforeSendHeaders: summarize(perfProbeState.pipelineTimings.onBeforeSendHeaders),
      onHeadersReceived: summarize(perfProbeState.pipelineTimings.onHeadersReceived),
    },
  };
});
ipcMain.handle('perf:stop-artifacts', async (event) => {
  assertTrustedUiSender(event);
  if (!perfProbeState) return null;
  const out = {};
  if (perfProbeState.netLogActive) {
    perfProbeState.netLogActive = false;
    const bs = session.fromPartition(BROWSER_SESSION_PARTITION);
    out.netLogPath = await bs.netLog.stopLogging().catch(() => null);
  }
  if (perfProbeState.tracingActive) {
    perfProbeState.tracingActive = false;
    out.tracePath = await contentTracing.stopRecording(path.join(PERF_PROBE_DIR, 'trace.json')).catch(() => null);
  }
  return out;
});
ipcMain.handle('privacy:list-site-data', async (event) => {
  const priv = assertTrustedUiSender(event);
  const browserSession = priv ? priv.session : session.fromPartition(BROWSER_SESSION_PARTITION);
  const cookies = await browserSession.cookies.get({});
  const bySite = new Map();
  for (const cookie of cookies) {
    const cleanHost = String(cookie.domain || '').replace(/^\./, '').toLowerCase();
    const siteKey = getSiteKey(cleanHost) || cleanHost;
    if (!siteKey) continue;
    let entry = bySite.get(siteKey);
    if (!entry) {
      entry = { siteKey, cookieCount: 0, origins: new Set() };
      bySite.set(siteKey, entry);
    }
    entry.cookieCount += 1;
    entry.origins.add(`${cookie.secure ? 'https' : 'http'}://${cleanHost}`);
  }
  for (const [siteKey, origins] of (priv?.origins || trackedOriginsBySiteKey).entries()) {
    let entry = bySite.get(siteKey);
    if (!entry) {
      entry = { siteKey, cookieCount: 0, origins: new Set() };
      bySite.set(siteKey, entry);
    }
    for (const o of origins) entry.origins.add(o);
  }
  return [...bySite.values()]
    .map((entry) => ({ siteKey: entry.siteKey, cookieCount: entry.cookieCount, origins: [...entry.origins] }))
    .sort((a, b) => b.cookieCount - a.cookieCount || a.siteKey.localeCompare(b.siteKey));
});
ipcMain.handle('privacy:clear-site-data', async (event, siteKey) => {
  const priv = assertTrustedUiSender(event);
  const registry = priv?.origins || trackedOriginsBySiteKey;
  const cleanKey = getHostname(siteKey);
  if (!cleanKey) throw new TypeError('Invalid site domain.');
  const origins = new Set(registry.get(cleanKey) || []);
  origins.add(`https://${cleanKey}`);
  origins.add(`http://${cleanKey}`);
  await forgetSiteStorageNow(cleanKey, origins, priv ? priv.session : session.fromPartition(BROWSER_SESSION_PARTITION));
  registry.delete(cleanKey);
  return true;
});
ipcMain.handle('privacy:report-breakage', (event, payload) => {
  if (!privacyBreakageReporter) return null;
  let owner;
  try {
    owner = assertTrustedUiSender(event)?.win || browserWindow;
  } catch {
    owner = assertTrustedShieldsPanelSender(event);
  }
  if (getPrivateController(owner)) return null;
  const rawUrl = typeof payload?.urlOrHost === 'string' ? payload.urlOrHost : '';
  const policy = getEffectiveSitePolicy(rawUrl, store.state.settings);
  return privacyBreakageReporter.addReport({
    urlOrHost: rawUrl,
    category: payload?.category,
    note: payload?.note,
    policy,
  });
});
ipcMain.handle('privacy:get-breakage-reports', (event) => {
  assertTrustedUiSender(event);
  return privacyBreakageReporter?.list() || [];
});
ipcMain.handle('privacy:clear-breakage-reports', async (event) => {
  assertTrustedUiSender(event);
  if (privacyBreakageReporter) await privacyBreakageReporter.clear();
  return [];
});
function getPrivacyListsStatus() {
  if (!privacyListsManager || !privacyMalwareGuard) return null;
  return {
    ...privacyListsManager.getStatus(store.state.settings),
    malware: {
      enabled: store.state.settings.malwareProtection !== false,
      hostCount: privacyMalwareGuard.hostCount,
      importedCount: privacyMalwareGuard.importedCount,
    },
  };
}

ipcMain.handle('privacy:import-malware-list', async (event) => {
  const priv = assertTrustedUiSender(event);
  if (priv) throw new Error('Manage saved malware lists in a regular window.');
  const choice = await dialog.showOpenDialog(browserWindow, {
    title: 'Import malware host list',
    properties: ['openFile'],
    filters: [{ name: 'Host files', extensions: ['txt', 'hosts', '*'] }],
  });
  if (choice.canceled || choice.filePaths.length !== 1) return null;
  await privacyListsManager.importMalwareList(choice.filePaths[0]);
  privacyMalwareGuard.reload(store.state.settings);
  sendLibrary();
  return getPrivacyListsStatus();
});
ipcMain.handle('privacy:remove-imported-malware-list', async (event) => {
  if (assertTrustedUiSender(event)) throw new Error('Manage saved malware lists in a regular window.');
  await privacyListsManager.removeImportedMalwareList();
  privacyMalwareGuard.reload(store.state.settings);
  sendLibrary();
  return getPrivacyListsStatus();
});
ipcMain.handle('privacy:security', (event, action) => {
  const privateOwner = assertTrustedUiSender(event);
  if (privateOwner && action === 'lock') {
    privateOwner.lock.open();
    return true;
  }
  if (privateOwner) throw new Error('Open security tools in your regular window.');
  if (action === 'review') return openVault(true);
  if (action === 'vault') return openVault();
  if (action === 'protected') {
    openPrivateWindow(true);
    return true;
  }
  if (action === 'clear') permissionEvents.length = 0;
  return { engine: process.versions.chrome, permissionEvents, hosts: privacyMalwareGuard?.hostCount || 0 };
});
ipcMain.handle('privacy:get-lists-status', (event) => {
  assertTrustedUiSender(event);
  return getPrivacyListsStatus();
});
ipcMain.handle('privacy:update-lists-now', async (event) => {
  assertTrustedUiSender(event);
  if (!privacyListsManager) return null;
  const results = await privacyListsManager.updateEnabledLists(store.state.settings);
  privacyFilterEngine?.updateFromSettings(store.state.settings, { force: true });
  privacyMalwareGuard?.reload(store.state.settings);
  sendLibrary();
  return { results, status: getPrivacyListsStatus() };
});
ipcMain.handle('privacy:set-site-override', async (event, payload) => {
  assertTrustedUiSender(event);
  if (!payload || typeof payload !== 'object' || typeof payload.host !== 'string') {
    throw new TypeError('Invalid site override payload.');
  }
  const host = getHostname(payload.host);
  if (!host) throw new TypeError('Invalid hostname.');
  const current = store.state.settings.siteOverrides || {};
  const merged = sanitizeSiteOverrides({
    ...current,
    [host]: {
      // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
      ...(Object.hasOwn(current, host) ? current[host] : {}),
      ...(payload.patch && typeof payload.patch === 'object' ? payload.patch : {}),
    },
  });
  store.updateSettings({ siteOverrides: merged });
  await persistAndSendLibrary({ errorMessage: 'Site override could not be saved.' });
  applyWebRtcPoliciesToAllTabs();
  return store.snapshot().settings.siteOverrides;
});
ipcMain.handle('privacy:get-cosmetics', (event, payload) => {
  const t0 = perfProbeState ? process.hrtime.bigint() : 0n;
  if (perfProbeState) perfProbeState.ipcCounts.getCosmetics += 1;
  const frameUrl = event.senderFrame?.url || payload?.url;
  if (
    !storeReady
    || event.sender === browserWindow?.webContents
    || !isAllowedNavigation(frameUrl)
    || !payload
    || typeof payload !== 'object'
  ) {
    return { styles: '' };
  }
  const { privateController } = findWebTabAndSecret(event.sender.id);
  const policy = getEffectiveSitePolicy(frameUrl, privateController?.getShieldsSettings() || store.state.settings);
  const res = privacyFilterEngine?.getCosmetics({
    url: frameUrl,
    classes: Array.isArray(payload.classes) ? payload.classes : [],
    ids: Array.isArray(payload.ids) ? payload.ids : [],
    policy,
  }) || { styles: '' };
  if (perfProbeState) perfProbeState.ipcCounts.getCosmeticsMs += Number(process.hrtime.bigint() - t0) / 1e6;
  return res;
});
ipcMain.handle('browser:update-settings', async (event, settings) => {
  assertTrustedUiSender(event);
  store.updateSettings(settings);
  privacyFilterEngine?.updateFromSettings(store.state.settings);
  if (Object.hasOwn(settings, 'enabledOptionalLists')) privacyMalwareGuard?.reload(store.state.settings);
  applyDnsSettings();
  applyWebRtcPoliciesToAllTabs();
  await persistAndSendLibrary({ errorMessage: 'Browser settings could not be saved.' });
  syncNetPredictionFlag(store.state.settings.speculativePreconnect);
  if (settings && Object.hasOwn(settings, 'persistentHttpCache') && !settings.persistentHttpCache && !store.state.settings.extensionSupportEnabled) {
    const persistSess = session.fromPartition('persist:browser-session');
    await Promise.allSettled([persistSess.clearStorageData(), persistSess.clearCache(), persistSess.clearAuthCache()]);
  }
  updateViewBounds();
  syncBackgroundColor();
  if (settings && Object.hasOwn(settings, 'autoUpdateApp') && store.state.settings.autoUpdateApp !== false) {
    void checkForBrowserUpdates();
  }
  if (store.state.settings.swipeShowPreview === false) {
    snapshotStore.clearAll();
  }
  return store.snapshot().settings;
});
ipcMain.handle('browser:reset-settings', async (event) => {
  assertTrustedUiSender(event);
  store.resetSettings();
  store.state.sound = normalizeSound();
  soundManager.clearSites();
  privacyFilterEngine?.updateFromSettings(store.state.settings);
  privacyMalwareGuard?.reload(store.state.settings);
  applyDnsSettings();
  applyWebRtcPoliciesToAllTabs();
  await persistAndSendLibrary({ errorMessage: 'Browser settings could not be saved.' });
  syncNetPredictionFlag(store.state.settings.speculativePreconnect);
  if (!store.state.settings.persistentHttpCache && !store.state.settings.extensionSupportEnabled) {
    const persistSess = session.fromPartition('persist:browser-session');
    await Promise.allSettled([persistSess.clearStorageData(), persistSess.clearCache(), persistSess.clearAuthCache()]);
  }
  updateViewBounds();
  syncBackgroundColor();
  return store.snapshot().settings;
});
ipcMain.handle('browser:save-note', (event, notes) => {
  assertTrustedUiSender(event);
  // Stage each edit before the renderer can close. The normal quit flush now
  // includes it even if the debounced disk write has not yet started.
  store.updateStartPage({ notes });
  if (pendingNoteSave) {
    clearTimeout(pendingNoteSave.timer);
    pendingNoteSave.resolve(false);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingNoteSave = undefined;
      persistAndSendLibrary({ errorMessage: 'Your note could not be saved.' }).then(resolve, reject);
    }, 500);
    pendingNoteSave = { timer, resolve };
  });
});
function refreshPrivateShortcuts() {
  const { shortcuts, showShortcuts } = store.state.startPage;
  for (const { win } of privateWindowControllers.values()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('browser:shortcuts', { shortcuts, showShortcuts });
    }
  }
}
ipcMain.handle('browser:edit-shortcut', async (event, change) => {
  assertTrustedUiSender(event);
  store.editShortcut(change);
  refreshPrivateShortcuts();
  await persistAndSendLibrary({ errorMessage: 'The shortcut could not be saved.' });
});
ipcMain.handle('browser:update-start-page', async (event, patch) => {
  assertTrustedUiSender(event);
  store.updateStartPage(patch);
  if (Object.hasOwn(patch, 'shortcuts') || Object.hasOwn(patch, 'showShortcuts')) refreshPrivateShortcuts();
  await persistAndSendLibrary({ errorMessage: 'Start page settings could not be saved.' });
  return getLibraryState().startPage;
});
ipcMain.handle('browser:get-downloads', (event) => {
  assertTrustedUiSender(event);
  return getDownloadsPayload();
});
ipcMain.handle('browser:pause-download', (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const item = activeDownloads.get(id);
  if (!item || item.isPaused()) return false;
  item.pause();
  store.updateDownload(id, { paused: item.isPaused() });
  sendDownloads();
  return true;
});
ipcMain.handle('browser:resume-download', (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const item = activeDownloads.get(id);
  if (!item || !item.canResume()) return false;
  item.resume();
  store.updateDownload(id, { paused: item.isPaused(), state: 'progressing' });
  sendDownloads();
  return true;
});
ipcMain.handle('browser:cancel-download', (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const item = activeDownloads.get(id);
  if (!item) return false;
  item.cancel();
  return true;
});
ipcMain.handle('browser:retry-download', (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const entry = store.state.downloads.find((item) => item.id === id);
  if (!entry || !isAllowedNavigation(entry.url)) {
    throw new Error('This download cannot be retried.');
  }
  session.fromPartition(BROWSER_SESSION_PARTITION).downloadURL(entry.url);
  return true;
});
ipcMain.handle('browser:open-download', async (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const entry = store.state.downloads.find((item) => item.id === id);
  if (!entry || entry.state !== 'completed' || !entry.savePath) {
    throw new Error('Only completed downloads can be opened.');
  }
  const errorMessage = await shell.openPath(entry.savePath);
  if (errorMessage) throw new Error(errorMessage);
  return true;
});
ipcMain.handle('browser:show-download-in-folder', (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const entry = store.state.downloads.find((item) => item.id === id);
  if (!entry || !entry.savePath) {
    throw new Error('The downloaded file location is unavailable.');
  }
  shell.showItemInFolder(entry.savePath);
  return true;
});
ipcMain.handle('browser:open-downloads-folder', async (event) => {
  assertTrustedUiSender(event);
  const directory = getDefaultDownloadDirectory();
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Download directory chosen in the desktop process.
  await fs.mkdir(directory, { recursive: true });
  const errorMessage = await shell.openPath(directory);
  if (errorMessage) throw new Error(errorMessage);
  return true;
});
ipcMain.handle('browser:pick-download-folder', async (event) => {
  assertTrustedUiSender(event);
  const result = await dialog.showOpenDialog(browserWindow, {
    title: 'Choose download folder',
    defaultPath: getDefaultDownloadDirectory(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length !== 1) return null;
  store.updateSettings({ downloadPath: result.filePaths[0] });
  await persistAndSendLibrary({ errorMessage: 'The download folder could not be saved.' });
  sendDownloads();
  return store.snapshot().settings.downloadPath;
});
ipcMain.handle('browser:remove-download', async (event, id) => {
  assertTrustedUiSender(event);
  if (typeof id !== 'string') throw new TypeError('Download id must be a string.');
  const active = activeDownloads.get(id);
  if (active) active.cancel();
  const removed = store.removeDownload(id);
  if (removed) {
    await persistAndSendLibrary();
    sendDownloads();
  }
  return removed;
});
ipcMain.handle('browser:clear-downloads', async (event) => {
  assertTrustedUiSender(event);
  const cleared = store.clearCompletedDownloads(activeDownloads);
  if (cleared) {
    await persistAndSendLibrary();
    sendDownloads();
  }
  return cleared;
});
ipcMain.handle('browser:pick-wallpaper', async (event) => {
  assertTrustedUiSender(event);
  const result = await dialog.showOpenDialog(browserWindow, {
    title: 'Choose a start page wallpaper',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif'] }],
  });
  if (result.canceled || result.filePaths.length !== 1) return null;
  const selectedPath = result.filePaths[0];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path returned by the native file chooser.
  const stats = await fs.stat(selectedPath);
  if (!stats.isFile() || stats.size > 12 * 1024 * 1024) {
    throw new Error('Choose an image smaller than 12 MB.');
  }
  store.updateStartPage({ wallpaper: 'custom', wallpaperPath: selectedPath });
  await persistAndSendLibrary({ errorMessage: 'The wallpaper selection could not be saved.' });
  return getLibraryState().startPage;
});
ipcMain.handle('browser:clear-browsing-data', async (event, options = {}) => {
  const priv = assertTrustedUiSender(event);
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Clear data options must be an object.');
  }
  const timeRange = ['hour', 'day', 'week', 'month', 'all'].includes(options.timeRange) ? options.timeRange : 'all';
  const selected = {
    history: options.history !== false,
    websiteData: options.websiteData !== false,
    cache: options.cache !== false,
  };
  if (!Object.values(selected).some(Boolean)) throw new TypeError('Select at least one type of browsing data to clear.');
  if (priv) {
    priv.gestureController.clearPreviews();
    if (selected.history || selected.websiteData) soundManager.clearSites(priv.win);
    if (selected.history) {
      for (const tab of priv.tabs.values()) priv.navigationService.clearTabHistory(tab);
      priv.sendState();
    }
    if (selected.websiteData) {
      await priv.session.clearStorageData();
      priv.origins.clear();
    }
    if (selected.cache) await priv.session.clearCache();
    return true;
  }
  permissionEvents.length = 0;
  gestureController.clearPreviews();
  if (selected.history || selected.websiteData) soundManager.clearSites();
  if (selected.history) {
    const durations = { hour: 60 * 60 * 1000, day: 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000, month: 30 * 24 * 60 * 60 * 1000 };
    if (timeRange === 'all') {
      store.clearHistory();
      store.setLastSession([]);
      recentlyClosedTabs.length = 0;
      for (const tab of tabs.values()) navigationService.clearTabHistory(tab);
      sendState();
    } else {
      const cutoff = Date.now() - Object.getOwnPropertyDescriptor(durations, timeRange).value;
      store.clearHistorySince(cutoff);
      for (let i = recentlyClosedTabs.length - 1; i >= 0; i -= 1) {
        if (recentlyClosedTabs.at(i).closedAt >= cutoff) recentlyClosedTabs.splice(i, 1);
      }
    }
  }
  const saved = await persistAndSendLibrary();
  if (!saved) return false;
  try {
    const browserSession = session.fromPartition(BROWSER_SESSION_PARTITION);
    if (selected.websiteData) {
      await browserSession.clearStorageData();
      trackedOriginsBySiteKey.clear();
    }
    if (selected.cache) await browserSession.clearCache();
  } catch (error) {
    console.error('Unable to clear site data:', error);
    sendError('History was cleared, but some site data could not be removed.');
    return false;
  }
  sendLibrary();
  return true;
});
ipcMain.handle('browser:sound-panel', (event, state) => {
  const priv = assertTrustedUiSender(event);
  if (!state || typeof state.open !== 'boolean'
    || (state.open && (!Number.isFinite(state.y) || !Number.isFinite(state.right)))) throw new TypeError('Invalid sound panel state.');
  const win = priv?.win || browserWindow;
  const open = setSoundPanel(win, state.open, state, () => soundManager.panel(win, false));
  soundManager.panel(win, open);
  return open;
});
ipcMain.handle('browser:sound-close', (event) => {
  const win = soundPanelOwner(event);
  if (!win) return;
  setSoundPanel(win, false);
  if (!IS_MAC) win.focus();
});
ipcMain.handle('browser:sound-open-settings', (event) => {
  const win = soundPanelOwner(event);
  if (!win) return;
  setSoundPanel(win, false);
  if (!IS_MAC) win.focus();
  win.webContents.send('browser:sound-settings');
});
ipcMain.handle('browser:minimize', (event) => {
  const priv = assertTrustedUiSender(event);
  (priv ? priv.win : browserWindow).minimize();
});
ipcMain.handle('browser:toggle-maximize', (event) => {
  const priv = assertTrustedUiSender(event);
  const target = priv ? priv.win : browserWindow;
  if (target.isMaximized()) target.unmaximize();
  else target.maximize();
});
ipcMain.handle('browser:close-window', (event) => {
  const priv = assertTrustedUiSender(event);
  (priv ? priv.win : browserWindow).close();
});

function extractLaunchUrl(argv = []) {
  for (const arg of argv.slice(1)) {
    if (typeof arg === 'string' && !arg.startsWith('-') && isAllowedNavigation(arg)) {
      return arg;
    }
  }
  return null;
}

function shouldSaveTab(tab, serialized) {
  return serialized.entries.some((entry) => entry.kind === 'web') || serialized.entries.length > 1
    || ((tab.pinned || tab.group) && tab.kind === 'internal' && tab.page === 'home');
}

function captureLastSession() {
  if (!storeReady) return;
  const restorableTabs = [...tabs.values()].flatMap((tab) => {
    const serialized = navigationService.serializeTabHistory(tab);
    if (serialized && store.state.settings.clearHistoryOnExit) {
      const current = serialized.entries.at(serialized.cursor);
      serialized.entries = current ? [current] : [];
      serialized.cursor = 0;
    }
    return serialized && shouldSaveTab(tab, serialized) ? [{ id: tab.id, ...serialized, ...readTabOrganization(tab) }] : [];
  });
  const activeIndex = restorableTabs.findIndex((tab) => tab.id === activeTabId);
  const included = new Set();
  // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
  if (activeIndex >= 0) included.add(restorableTabs[activeIndex]);
  for (const tab of restorableTabs.filter((item) => item.pinned)) {
    if (included.size === 20) break;
    included.add(tab);
  }
  if (store.state.settings.startupBehavior === 'home' && updateStatus.state !== 'downloaded') {
    for (const tab of restorableTabs.filter((item) => item.group)) {
      if (included.size === 20) break;
      included.add(tab);
    }
  }
  const sessionStart = Math.max(0, activeIndex - 19);
  for (const tab of restorableTabs.slice(sessionStart)) {
    if (included.size === 20) break;
    included.add(tab);
  }
  const sessionTabs = restorableTabs.filter((tab) => included.has(tab));
  const pendingUpdate = SUPPORTS_APP_UPDATES && updateStatus.state === 'downloaded';
  store.setLastSession(sessionTabs, Math.max(0, sessionTabs.findIndex((tab) => tab.id === activeTabId)),
    pendingUpdate ? app.getVersion() : undefined);
}

// Native window creation can itself trigger another macOS activation.
let creatingPrimaryWindow = false;
function createWindow(launchUrl = null) {
  queueLaunch(launchUrl);
  if (creatingPrimaryWindow || (browserWindow && !browserWindow.isDestroyed())) return;
  creatingPrimaryWindow = true;
  try {
    openPrimaryWindow();
  } finally {
    creatingPrimaryWindow = false;
  }
}

function openPrimaryWindow() {
  primaryReady = false;
  findBarOpen = false;
  fullscreenChromeVisible = false;
  browserWindow = new BrowserWindow({
    acceptFirstMouse: IS_MAC,
    // Green button zooms in place. Dino handles full screen explicitly.
    fullscreenable: !IS_MAC,
    simpleFullscreen: IS_MAC,
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    icon: path.join(__dirname, 'assets', IS_MAC ? 'browser-icon.png' : 'browser-icon.ico'),
    frame: IS_MAC,
    ...(IS_MAC ? { vibrancy: 'sidebar', visualEffectState: 'followWindow' } : {}),
    autoHideMenuBar: true,
    backgroundColor: IS_MAC ? '#00000000' : getWindowBackgroundColor(),
    webPreferences: {
      ...(SHOW_THEME_GALLERY ? {} : { preload: path.join(__dirname, 'preload.js') }),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (!IS_MAC) {
    browserWindow.setMenuBarVisibility(false);
    if (!SHOW_THEME_GALLERY) browserWindow.maximize();
  }

  browserWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  browserWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUiUrl(url, UI_URL) && !(SHOW_THEME_GALLERY && url === THEME_GALLERY_URL)) {
      event.preventDefault();
      console.warn('Blocked navigation away from the trusted browser UI:', url);
    }
  });
  browserWindow.webContents.on('will-redirect', (event, url) => {
    if (!isTrustedUiUrl(url, UI_URL) && !(SHOW_THEME_GALLERY && url === THEME_GALLERY_URL)) {
      event.preventDefault();
      console.warn('Blocked redirect away from the trusted browser UI:', url);
    }
  });
  browserWindow.loadFile(SHOW_THEME_GALLERY
    ? path.join(__dirname, 'docs', 'design', 'theme-gallery.html')
    : path.join(__dirname, 'index.html'));
  if (!SHOW_THEME_GALLERY) {
    browserWindow.webContents.on('before-input-event', (event, input) => handleShortcut(event, input, browserWindow.webContents));
  }
  browserWindow.webContents.on('context-menu', (_event, params) => showPageContextMenu(browserWindow.webContents, params));
  browserWindow.webContents.on('found-in-page', (_event, result) => {
    browserWindow.webContents.send('browser:find-result', {
      requestId: result.requestId, matchCount: result.matches,
      activeMatchOrdinal: result.activeMatchOrdinal,
    });
  });
  browserWindow.on('resize', () => {
    gestureController.noteWindowResize();
    updateViewBounds();
    positionToastWindow();
    gestureOverlayManager.position();
    dismissOwnedPanels(browserWindow);
  });
  browserWindow.on('blur', () => {
    gestureController.cancelActive('blur');
  });
  browserWindow.on('move', () => {
    positionToastWindow();
    gestureOverlayManager.position();
    dismissOwnedPanels(browserWindow);
  });
  browserWindow.on('minimize', () => {
    gestureController.cancelActive('minimize');
    toastWindow?.hide();
    dismissOwnedPanels(browserWindow);
  });
  browserWindow.on('restore', syncToastOverlay);
  browserWindow.on('maximize', sendState);
  browserWindow.on('unmaximize', sendState);
  browserWindow.on('enter-full-screen', () => {
    traceWindow('native-enter');
    fullscreenChromeVisible = IS_MAC;
    updateViewBounds();
    sendState();
    if (!IS_MAC) sendError('Press F11 to exit full screen · Ctrl+L or move pointer to top to show bar.');
  });
  browserWindow.on('leave-full-screen', () => {
    traceWindow('native-leave');
    fullscreenChromeVisible = false;
    updateViewBounds();
    sendState();
  });
  browserWindow.on('app-command', (_event, command) => {
    const tab = tabs.get(activeTabId);
    if (command === 'browser-backward' || command === 'browser-back' || command === 'back') {
      gestureController.navigateFromPlatformCommand(tab, 'back');
    } else if (command === 'browser-forward' || command === 'forward') {
      gestureController.navigateFromPlatformCommand(tab, 'forward');
    }
  });
  const owner = browserWindow;
  owner.on('close', event => {
    if (IS_MAC && !closingLinks && browserWindow === owner) {
      const arrivals = [];
      closingLinks = arrivals;
      setImmediate(() => {
        if (!event.defaultPrevented || browserWindow !== owner || closingLinks !== arrivals) return;
        closingLinks = null;
        for (const url of arrivals) {
          if (primaryReady) createTab(url);
          else queueLaunch(url);
        }
      });
    }
    captureLastSession();
    if (IS_MAC && quitPhase === 'idle' && storeReady) scheduleLibrarySave();
  });
  traceWindow('window-open');
  browserWindow.on('closed', () => {
    if (browserWindow !== owner) return;
    clearTimeout(toastTimer);
    gestureController.clearPreviews();
    gestureOverlayManager.destroy();
    if (toastWindow && !toastWindow.isDestroyed()) toastWindow.destroy();
    toastWindow = undefined;
    const openTabs = [...tabs.values()];
    browserWindow = undefined;
    primaryReady = false;
    if (IS_MAC) {
      pendingLinks.length = 0;
      if (quitPhase === 'idle' && closingLinks?.length) {
        pendingLinks.push(...closingLinks);
        // Leave native teardown before opening a replacement. A concurrent
        // activation may already have claimed these links.
        setImmediate(() => {
          if (quitPhase === 'idle' && !browserWindow && pendingLinks.length) createWindow();
        });
      }
      closingLinks = null;
    }
    tabs.clear();
    traceWindow('window-close');
    activeTabId = undefined;
    for (const tab of openTabs) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.close();
      }
    }
  });
  browserWindow.webContents.once('did-finish-load', () => {
    if (browserWindow !== owner || SHOW_THEME_GALLERY) return;
    if (MAC_PREVIEW) {
      void require('./mac-update').pruneInstallers(path.join(app.getPath('userData'), 'MacUpdates'), app.getVersion())
        .catch(error => console.warn('Unable to prune old preview installers', error.message));
    }
    sendLibrary();
    const savedSession = store.state.lastSession;
    const afterUpdate = savedSession.resumeAfterUpdateFrom && savedSession.resumeAfterUpdateFrom !== app.getVersion();
    if (afterUpdate) {
      delete savedSession.resumeAfterUpdateFrom;
      scheduleLibrarySave();
    }
    const resume = (afterUpdate || store.state.settings.startupBehavior === 'continue') && savedSession.tabs.length;
    const initial = resume ? savedSession.tabs : savedSession.tabs.filter(item => item.pinned || item.group);
    if (initial.length) traceWindow('restore');
    const restored = initial.slice(0, 20).map(tab => restoreSerializedTab(tab, true));
    // Consume incoming links only after restore. Do not cover one with Home.
    const links = pendingLinks.splice(0);
    for (const url of links) createTab(url);
    if (!activeTabId && !resume && !links.length) createInternalTab('home');
    if (!activeTabId) {
      // A cooldown can reject Home after restoring pinned or grouped tabs.
      const preferred = restored.at(resume ? savedSession.activeIndex : 0);
      if (tabs.size) activateTab(tabs.has(preferred) ? preferred : tabs.keys().next().value);
      else createInternalTab('home');
    }
    primaryReady = true;
    traceWindow('ready');
  });
}

function syncNetPredictionFlag(enabled) {
  try {
    const legacyFlagPath = path.join(app.getPath('userData'), 'perf-net-prediction.flag');
    fsSync.rmSync(legacyFlagPath, { force: true });
    const disableFlagPath = path.join(app.getPath('userData'), 'disable-net-prediction.flag');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed flag in the user profile.
    if (enabled === false) fsSync.writeFileSync(disableFlagPath, '1', 'utf8');
    else fsSync.rmSync(disableFlagPath, { force: true });
  } catch {
    // Non-fatal marker error.
  }
}

function migrateLegacyProfileIfNeeded() {
  if (process.platform !== 'win32') return;
  const hasCustomProfile = process.argv.some((arg) => arg === '--user-data-dir' || arg.startsWith('--user-data-dir='));
  if (hasCustomProfile) return;
  const userDataPath = app.getPath('userData');
  const legacyDir = path.join(app.getPath('appData'), 'chromium-desktop-browser');
  migrateLegacyProfileData(userDataPath, legacyDir);
}

async function loadBrowserStore() {
  const userDataPath = app.getPath('userData');
  const filePath = path.join(userDataPath, 'browser-data.enc');
  const legacyFilePath = path.join(userDataPath, 'browser-data.json');
  // Publish the store only after the entire encrypted profile has opened.
  const candidate = new BrowserStore(filePath, safeStorage, legacyFilePath);
  await candidate.load();
  store = candidate;

  if (store.state.settings.extensionSupportEnabled) {
    BROWSER_SESSION_PARTITION = 'persist:browser-session';
    const extensionSession = session.fromPartition(BROWSER_SESSION_PARTITION);
    for (const extension of store.state.extensions) {
      if (!extension.enabled) continue;
      try {
        if (!await approveExtension(extension)) continue;
        const loaded = await extensionSession.extensions.loadExtension(extension.path, { allowFileAccess: false });
        store.updateExtension(extension.key, { electronId: loaded.id });
        extensionRuntimeErrors.delete(extension.key);
      } catch (error) {
        extensionRuntimeErrors.set(extension.key, 'Could not load this extension. Check that its folder still exists and is compatible.');
        console.error(`Could not load extension ${extension.name}:`, error);
      }
    }
    if (!await persistStore()) throw new Error('Extension state could not be saved securely.');
  } else if (store.state.settings.persistentHttpCache) {
    BROWSER_SESSION_PARTITION = 'persist:browser-session';
    await session.fromPartition(BROWSER_SESSION_PARTITION).clearStorageData({ storages: EPHEMERAL_STORAGES }).catch(() => {});
  }

  const legacySession = session.fromPartition(LEGACY_SESSION_PARTITION);
  await legacySession.clearStorageData();
  await legacySession.clearCache();
  await legacySession.clearAuthCache();
  legacySession.flushStorageData();
  syncNetPredictionFlag(store.state.settings.speculativePreconnect);
  storeReady = true;
}

if (hasSingleInstanceLock) {
  traceWindow('start');
  const receiveLaunch = url => {
    if (quitPhase !== 'idle') return;
    traceWindow(url ? 'link' : 'secondary');
    if (closingLinks) return queueLaunch(url, closingLinks);
    if (!browserWindow || browserWindow.isDestroyed()) {
      if (!url) return;
      if (!storeReady || creatingPrimaryWindow) queueLaunch(url);
      else createWindow(url);
      return;
    }
    // An untargeted relaunch should not jump from an active private window
    // to the regular window on a different desktop.
    if (IS_MAC && !url) {
      const focused = BrowserWindow.getFocusedWindow();
      if (focused && getPrivateController(focused.getParentWindow() || focused)) return;
    }
    if (browserWindow.isMinimized()) browserWindow.restore();
    browserWindow.focus();
    if (url && primaryReady) createTab(url);
    else queueLaunch(url);
  };
  app.on('second-instance', (_event, argv) => receiveLaunch(extractLaunchUrl(argv)));
  if (IS_MAC) {
    // Launch Services may send a URL before the encrypted profile is ready.
    app.on('open-url', (event, url) => {
      if (typeof url !== 'string' || !isAllowedNavigation(url)) return;
      event.preventDefault();
      traceWindow('open-url');
      receiveLaunch(url);
    });
  }

  const disableNetPredictionFlagPath = path.join(app.getPath('userData'), 'disable-net-prediction.flag');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed flag in the user profile.
  if (fsSync.existsSync(disableNetPredictionFlagPath)) {
    app.commandLine.appendSwitch('disable-features', 'NetworkPrediction');
  }
  migrateLegacyProfileIfNeeded();

  app.whenReady().then(async () => {
    try {
      const tReady0 = Date.now();
      if (IS_MAC) await require('./mac-keychain').waitForKeychain(safeStorage);
      await loadBrowserStore();
      const tStore = Date.now();
      configureRequestProtection();
      const tProtect = Date.now();
      Menu.setApplicationMenu(IS_MAC ? Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, {
          label: 'Toggle Full Screen', accelerator: 'Control+Command+F',
          click: () => {
            const focused = BrowserWindow.getFocusedWindow();
            const owner = focused?.getParentWindow() || focused;
            if (owner && (owner === browserWindow || getPrivateController(owner))) {
              dismissOwnedPanels(owner);
              stability.toggleFullscreen(owner);
            }
          },
        }] },
      ]) : null);
      createWindow(extractLaunchUrl(process.argv));
      const tWin = Date.now();
      if (perfProbeState) {
        perfProbeState.ipcCounts.startupMs = {
          loadStoreMs: tStore - tReady0,
          configureProtectMs: tProtect - tStore,
          createWindowMs: tWin - tProtect,
          totalReadyMs: tWin - tReady0,
        };
      }
      configureAutoUpdater();
    } catch (error) {
      console.error('Unable to load browser data:', error);
      if (IS_MAC && !store && /Keychain|could not be decrypted|device encryption is unavailable/.test(error.message)) {
        const choice = dialog.showMessageBoxSync({
          type: 'warning',
          message: 'Dino could not unlock your profile',
          detail: 'Your saved profile has not been replaced. Unlock your login keychain, then restart Dino. After a preview update, macOS may ask to use dino-browser Safe Storage. Check that you installed the expected app before granting access. If this continues, try the previous version with the same macOS account.',
          buttons: ['Quit', 'Restart Dino'],
          defaultId: 0,
          cancelId: 0,
        });
        if (choice === 1) app.relaunch();
        app.quit();
        return;
      }
      dialog.showErrorBox(
        'Dino Browser could not start',
        'Browser data could not be protected or previous website data could not be cleared. The browser stopped instead of starting with insecure storage.',
      );
      app.quit();
    }
  });
}
nativeTheme.on('updated', () => {
  if (
    browserWindow
    && !browserWindow.isDestroyed()
    && store?.state.settings.theme === 'system'
  ) {
    syncBackgroundColor();
  }
});
app.on('activate', () => {
  traceWindow('activate');
  if (hasSingleInstanceLock && IS_MAC && storeReady && !privateWindowControllers.size && quitPhase === 'idle' && (!browserWindow || browserWindow.isDestroyed())) {
    createWindow();
  }
});
app.on('window-all-closed', () => {
  if (!IS_MAC) {
    app.quit();
  }
});
app.on('before-quit', (event) => {
  if (!storeReady || quitPhase === 'ready') return;
  event.preventDefault();
  if (quitPhase === 'saving') return;
  quitPhase = 'saving';
  if (pendingNoteSave) {
    clearTimeout(pendingNoteSave.timer);
    pendingNoteSave.resolve(false);
    pendingNoteSave = undefined;
  }
  snapshotStore.clearAll();
  clearTimeout(shieldsStatsSaveTimer);
  clearTimeout(librarySaveTimer);
  clearInterval(listUpdateTimer);
  const flushTasks = [];
  traceWindow('quit');
  if (windowLog) flushTasks.push(windowLog.flush());
  for (const [siteKey, pending] of pendingForgetTimers.entries()) {
    clearTimeout(pending.timer);
    pendingForgetTimers.delete(siteKey);
    flushTasks.push(forgetSiteStorageNow(siteKey, pending.origins));
  }
  for (const tab of tabs.values()) {
    if (tab.view && tab.activeSiteKey && tab.activeOrigin) {
      const policy = getEffectiveSitePolicy(tab.activeOrigin, store.state.settings);
      if (policy.forgetOnClose) {
        const origins = trackedOriginsBySiteKey.get(tab.activeSiteKey) || new Set([tab.activeOrigin]);
        flushTasks.push(forgetSiteStorageNow(tab.activeSiteKey, origins));
      }
    }
  }
  if (tabs.size > 0) captureLastSession();
  const s = store.state.settings;
  if (s.clearHistoryOnExit) {
    store.clearHistory();
    // The last window may have closed before Quit.
    const saved = store.state.lastSession;
    store.setLastSession(saved.tabs.map(tab => tab.entries
      ? { ...tab, entries: [tab.entries.at(tab.cursor)], cursor: 0 } : tab), saved.activeIndex, saved.resumeAfterUpdateFrom);
  }
  const savingProfile = persistStore();
  flushTasks.push(savingProfile);
  const browserSession = session.fromPartition(BROWSER_SESSION_PARTITION);
  if (s.clearCookiesOnExit) {
    flushTasks.push(browserSession.clearStorageData().catch(() => {}));
  } else if (!s.extensionSupportEnabled && s.persistentHttpCache) {
    flushTasks.push(browserSession.clearStorageData({ storages: EPHEMERAL_STORAGES }).catch(() => {}));
  }
  if (s.clearCacheOnExit) {
    flushTasks.push(browserSession.clearCache().catch(() => {}));
  }
  void Promise.allSettled(flushTasks).then(async () => {
    const restart = restartOnQuit;
    restartOnQuit = false;
    const installUpdate = (restart || MAC_SIGNED) && SUPPORTS_APP_UPDATES && updateStatus.state === 'downloaded';
    if (SUPPORTS_APP_UPDATES && updateStatus.state === 'downloaded' && !await savingProfile) {
      if (installUpdate) {
        quitPhase = 'idle';
        setUpdateStatus('downloaded');
        return;
      }
      // A routine close can still finish, but an update must wait for a successful profile save.
      autoUpdater.autoInstallOnAppQuit = false;
    }
    quitPhase = 'ready';
    if (IS_MAC) {
      // Dispose non-interactive child windows before Cocoa starts closing owners.
      gestureController.clearPreviews();
      gestureOverlayManager.destroy();
      for (const priv of privateWindowControllers.values()) priv.gestureOverlayManager?.destroy();
      if (toastWindow && !toastWindow.isDestroyed()) toastWindow.destroy();
    }
    if (installUpdate) {
      setUpdateStatus('installing');
      if (MAC_SIGNED) autoUpdater.quitAndInstall();
      else autoUpdater.quitAndInstall(true, true);
      return;
    }
    if (restart) app.relaunch();
    app.quit();
  });
});
