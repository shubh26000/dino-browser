const browserChrome = document.querySelector('.browser-chrome');
const isMac = window.browser.platform === 'darwin';
if (isMac) document.body.classList.add('macos');
const desktopTabs = isMac || window.browser.platform === 'win32';
const tabsElement = document.querySelector('#tabs');
const addressInput = document.querySelector('#address');
const secureMark = document.querySelector('.secure-mark');
const backButton = document.querySelector('#back');
const forwardButton = document.querySelector('#forward');
const bookmarkButton = document.querySelector('#bookmark');
const shieldsButton = document.querySelector('#shields-button');
const shieldsCount = document.querySelector('#shields-count');
const extensionsButton = document.querySelector('#extensions-button');
const findBar = document.querySelector('#find-bar');
const findQuery = document.querySelector('#find-query');
const findCount = document.querySelector('#find-count');
const findMatchCase = document.querySelector('#find-match-case');
const menuButton = document.querySelector('#browser-menu-button');
menuButton.classList.toggle('dino-menu', desktopTabs);
const internalPage = document.querySelector('#internal-page');
let internalPageMotion;
const bookmarksBar = document.querySelector('#bookmarks-bar');
const toast = document.querySelector('#toast');
const wallpaperCatalog = window.DinoWallpapers;
const ICONS = {
  add: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  starFilled: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" fill="currentColor" stroke="none"/>',
  maximize: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  restore: '<path d="M8 8V5h11v11h-3M5 8h11v11H5z"/>',
  reload: '<path d="M20 13a8 8 0 1 1-2.3-6.7L20 8.6M20 4.5v4.1h-4.1"/>',
  stop: '<path d="M7 7h10v10H7z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  warning: '<path d="m12 3 9 17H3L12 3Z"/><path d="M12 9v4m0 3h.01"/>',
  appearance: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18Z"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  extensions: '<path d="M4 7h5a3 3 0 1 1 6 0h5v5a3 3 0 1 0 0 6v2h-6a3 3 0 1 1-6 0H4V7Z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v4h14v-4"/>',
  accessibility: '<circle cx="12" cy="4" r="1.5"/><path d="m5 8 7 2 7-2M12 10l-2 6-4 5m6-5 4 5m-4-5v-4"/>',
  reset: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  swipe: '<path d="M4 12h16M8 8l-4 4 4 4m8-8 4 4-4 4"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  inbox: '<path d="M4 4h16l2 11v5H2v-5L4 4Z"/><path d="M2 15h5l2 3h6l2-3h5M8 9h8"/>',
  pin: '<path d="M9 3h6l-1 6 3 4v2H7v-2l3-4-1-6Zm3 12v6"/>',
  groupChevron: '<path d="m9 5 7 7-7 7"/>',
};

const SETTINGS_SECTION_ICONS = {
  'get-started': 'profile',
  appearance: 'appearance',
  gestures: 'swipe',
  sound: 'sound',
  privacy: 'shield',
  'search-engine': 'search',
  extensions: 'extensions',
  downloads: 'download',
  accessibility: 'accessibility',
  reset: 'reset',
  about: 'info',
};

function makeIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = Object.getOwnPropertyDescriptor(ICONS, name)?.value || ICONS.close;
  return svg;
}

function setIcon(button, name) {
  if (button.dataset.icon === name) return;
  button.dataset.icon = name;
  button.replaceChildren(makeIcon(name));
}

const newTabButton = document.createElement('button');
newTabButton.id = 'new-tab';
newTabButton.className = 'new-tab chrome-button';
newTabButton.type = 'button';
newTabButton.append(makeIcon('add'));
newTabButton.setAttribute('aria-label', 'New tab');
newTabButton.setAttribute('aria-keyshortcuts', isMac ? 'Meta+T' : 'Control+T');
newTabButton.title = 'New tab';
newTabButton.addEventListener('click', event => run(window.browser.newTab(undefined, event.detail ? 'pointer' : 'shortcut')));
// The Mac frame supplies its own drag area. Keep the plus outside the moving,
// scrollable strip so it stays mounted across tab title and loading changes.
if (isMac) {
  tabsElement.after(newTabButton);
  newTabButton.addEventListener('keydown', (event) => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  });
}

let browserState = { tabs: [], recentlyClosedTabs: [], activeTabId: null, internalPage: null };
let isPrivateWindow = false;
let renderedTabIds = new Set();
let renderedTabsSignature = '';
let renderedActiveTabId;
let newTabMotion;
const loadingTimers = new Map();
const visibleLoadingTabs = new Set();
let library = {
  history: [],
  bookmarks: [],
  downloads: [],
  settings: {
    searchEngine: 'google',
    theme: 'night',
    accent: '#496fe8',
    accentMode: 'theme',
    density: 'comfortable',
    roundness: 'default',
    reduceEffects: false,
    shieldsEnabled: true,
    adsBlocking: true,
    trackersBlocking: true,
    shieldExceptions: [],
    httpsFirst: true,
    urlCleaning: true,
    customBlockedHosts: [],
    ambient: true,
    showBookmarksBar: true,
    highContrast: false,
    startupBehavior: 'home',
    downloadPath: null,
    askDownloadLocation: false,
  },
  shieldsStats: { ads: 0, trackers: 0, custom: 0 },
};
let downloadsPayload = { downloads: [], defaultDownloadPath: '' };
let downloadFolderLine;
let resetDownloadFolderButton;
let settingsDestination;
let settingsPageEvents;
let toastTimer;
let clockTimer;
let wallpaperTimer;
let noteRevision = 0;
let shortcutSequence = 0;
let tabSearchSignature = '';
let updateStatusLine;
let checkUpdateButton;
let restartUpdateButton;
const START_PAGE_WIDGET_MANIFEST = [
  { id: 'quote', name: 'Quote of the day', description: 'A short offline quote.', sizes: ['S'], settingsSchema: {}, permissions: [], dataSources: ['bundled'] },
  { id: 'bookmarks', name: 'Bookmarks', description: 'Your saved bookmarks.', sizes: ['S', 'M'], settingsSchema: {}, permissions: [], dataSources: ['local bookmarks'] },
  { id: 'recent', name: 'Recent pages', description: 'Pages from local history.', sizes: ['S', 'M'], settingsSchema: {}, permissions: [], dataSources: ['local history'] },
  { id: 'todo', name: 'To-do list', description: 'A private checklist stored on this device.', sizes: ['M'], settingsSchema: { maxItems: 50 }, permissions: [], dataSources: ['encrypted browser profile'] },
  { id: 'notes', name: 'Quick notes', description: 'Notes saved locally in your encrypted profile.', sizes: ['M', 'L'], settingsSchema: { maxCharacters: 5000 }, permissions: [], dataSources: ['encrypted browser profile'] },
];

function showToast(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!text) return;
  toast.setAttribute('aria-live', isWebPageActive() ? 'off' : 'polite');
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 4000);
  void window.browser.showToast(text).catch(() => {
    if (!toast.hidden) toast.setAttribute('aria-live', 'polite');
  });
}

function renderUpdateStatus(status) {
  if (!updateStatusLine?.isConnected || !status) return;
  const version = status.availableVersion ? ` ${status.availableVersion}` : '';
  const percent = Number.isFinite(status.percent) ? ` (${status.percent}%)` : '';
  const labels = {
    idle: library.settings.autoUpdateApp === false ? 'Automatic checks are off.' : 'Updates are checked automatically. You can also check now.',
    'installer-ready': status.error
      ? `The latest check failed. The verified Dino${version} installer is still available.`
      : `Dino${version} is verified. Open the disk image, quit Dino and drag the app to Applications.`,
    checking: 'Checking for updates…',
    downloading: `Downloading update${version}${percent}…`,
    downloaded: `Update${version} will install in the background when you restart or close Dino Browser.`,
    installing: 'Installing the update and restarting Dino Browser…',
    'install-error': 'Could not start the update. Check for updates and try again.',
    'not-available': 'Dino Browser is up to date.',
    unsupported: isMac ? 'Automatic updates are unavailable in the Mac preview.' : 'Updates are available in installed versions of Dino Browser.',
    error: 'Could not check for updates. Check your connection and try again.',
  };
  updateStatusLine.textContent = labels[status.state] || labels.idle;
  const busy = ['checking', 'downloading'].includes(status.state);
  checkUpdateButton.disabled = busy || status.state === 'unsupported' || status.state === 'installing';
  checkUpdateButton.textContent = busy ? 'Checking…' : 'Check for updates';
  restartUpdateButton.textContent = status.state === 'installer-ready' ? 'Open installer' : 'Restart to update';
  restartUpdateButton.hidden = !['downloaded', 'installer-ready'].includes(status.state);
  restartUpdateButton.disabled = restartUpdateButton.hidden;
}

function isWebPageActive(state = browserState) {
  const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
  return Boolean(activeTab && !activeTab.internalPage && !activeTab.error && state.internalPage === null);
}

function run(action) {
  return action.catch((error) => {
    showToast(error.message || 'The browser action could not be completed.');
  });
}

let closingToolbarMenuButton = null;

function openToolbarMenu(button, width, openMenu) {
  const suppressReopen = closingToolbarMenuButton === button || button.getAttribute('aria-expanded') === 'true';
  closingToolbarMenuButton = null;
  if (suppressReopen) {
    button.setAttribute('aria-expanded', 'false');
  }
  const origin = button.offsetParent.getBoundingClientRect();
  const position = {
    x: Math.max(0, Math.floor(origin.left + button.offsetLeft + button.offsetWidth - width)),
    y: Math.ceil(origin.top + button.offsetTop + button.offsetHeight),
    suppressReopen,
  };
  run(openMenu(position).then((result) => {
    button.setAttribute('aria-expanded', result?.open ? 'true' : 'false');
  }));
}

function openFindBar() {
  findBar.hidden = false;
  document.body.classList.add('find-open');
  run(window.browser.setFindOpen(true));
  findQuery.focus();
  findQuery.select();
}

let pendingFind;
function closeFindBar(returnFocus = true) {
  pendingFind = undefined;
  findBar.hidden = true;
  document.body.classList.remove('find-open');
  findCount.textContent = '0 of 0';
  run(window.browser.stopFind());
  run(window.browser.setFindOpen(false));
  if (returnFocus) run(window.browser.focusPage());
}

function submitFind(forward = true, findNext = true) {
  if (!findQuery.value) {
    pendingFind = undefined;
    findCount.textContent = '0 of 0';
    run(window.browser.stopFind());
    return;
  }
  findCount.textContent = 'Searching…';
  pendingFind = window.browser.findPage(findQuery.value, { forward, findNext, matchCase: findMatchCase.checked });
  run(pendingFind);
}

function cycleChromeFocus(reverse = false) {
  const active = document.activeElement;
  const inBookmarks = Boolean(active?.closest('#bookmarks-bar'));
  const inToolbar = Boolean(active?.closest('.browser-chrome'));
  const inPage = Boolean(active?.closest('#internal-page'));
  if (reverse) {
    if (inBookmarks) addressInput.focus();
    else if (inPage) {
      if (!bookmarksBar.hidden) bookmarksBar.querySelector('button')?.focus();
      else addressInput.focus();
    } else run(window.browser.focusPage());
    return;
  }
  if (inToolbar && !inBookmarks && !bookmarksBar.hidden) {
    (bookmarksBar.querySelector('button') || addressInput).focus();
  } else if (inToolbar && !inBookmarks) {
    run(window.browser.focusPage());
  } else if (inBookmarks || inPage) {
    if (inBookmarks) run(window.browser.focusPage());
    else addressInput.focus();
  } else {
    addressInput.focus();
  }
}

function renameTabGroup(group, returnFocus) {
  if (document.querySelector('.tab-group-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog tab-group-dialog';
  dialog.setAttribute('aria-label', 'Rename tab group');
  const form = document.createElement('form');
  form.method = 'dialog';
  const label = document.createElement('label');
  label.textContent = 'Group name';
  const input = document.createElement('input');
  input.value = group.name;
  input.maxLength = 40;
  input.required = true;
  input.autofocus = true;
  label.append(input);
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'secondary-button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  const save = document.createElement('button');
  save.className = 'primary-button';
  save.textContent = 'Save';
  actions.append(cancel, save);
  form.append(label, actions);
  dialog.append(form);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!input.value.trim()) return;
    dialog.close();
    run(window.browser.updateTabGroup(group.id, 'rename', input.value));
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (returnFocus.isConnected) returnFocus.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  input.select();
}

function makeTabGroupButton(group, members) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tab-group-button';
  button.dataset.groupId = group.id;
  button.setAttribute('aria-expanded', String(!group.collapsed));
  button.setAttribute('aria-label', `${group.name}, ${members} ${members === 1 ? 'tab' : 'tabs'}`);
  button.title = `${group.name} · Right-click to rename`;
  const name = document.createElement('span');
  name.textContent = group.name;
  button.append(makeIcon('groupChevron'), name);
  button.addEventListener('click', () => run(window.browser.updateTabGroup(group.id, 'toggle')));
  button.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    renameTabGroup(group, button);
  });
  return button;
}

// A title/favicon update must not replace the target between down and click.
let pressedTabPointer = null;
let tabsDirty = false;
tabsElement.addEventListener('pointerdown', event => {
  if (event.isPrimary) pressedTabPointer = event.pointerId;
}, true);
function releaseTabPointer(event) {
  if (event.pointerId !== undefined && event.pointerId !== pressedTabPointer) return;
  pressedTabPointer = null;
  if (tabsDirty) window.setTimeout(renderTabs, 0);
}
for (const type of ['pointerup', 'pointercancel', 'blur', 'dragend']) {
  window.addEventListener(type, releaseTabPointer);
}

function renderTabs() {
  if (pressedTabPointer !== null) {
    tabsDirty = true;
    return;
  }
  tabsDirty = false;
  const signature = JSON.stringify({
    activeTabId: browserState.activeTabId,
    tabs: browserState.tabs.map((tab) => [tab.id, tab.title, tab.url, tab.favicon || '', tab.isLoading, tab.loadingPhase, tab.isBookmarked, Boolean(tab.error), tab.pinned, tab.group]),
  });
  if (signature === renderedTabsSignature) return;
  renderedTabsSignature = signature;
  if (tabHoverCard) {
    tabHoverCard.classList.remove('visible');
    tabHoverCard.setAttribute('aria-hidden', 'true');
    document.querySelector('.tab-title[aria-describedby="tab-hover-card"]')?.removeAttribute('aria-describedby');
  }
  const animate = !document.body.classList.contains('reduce-motion');
  const previousTabs = animate ? new Map([...tabsElement.querySelectorAll('.tab[data-tab-id], .tab-group-button')]
    .map((element) => {
      const entering = element.classList.contains('tab-entering')
        && element.getAnimations().find((motion) => motion.animationName === 'tab-enter' && motion.playState === 'running');
      return [element.dataset.tabId || `group:${element.dataset.groupId}`, {
        left: element.getBoundingClientRect().left,
        entranceTime: entering ? entering.currentTime : null,
      }];
    })) : null;
  const previousNewTab = animate && newTabButton.isConnected ? newTabButton.getBoundingClientRect() : null;
  newTabMotion?.cancel();
  newTabMotion = null;
  const focusedGroupId = document.activeElement?.dataset.groupId;
  tabsElement.replaceChildren();
  const currentTabIds = new Set();
  const renderedGroups = new Set();
  const groupSizes = new Map();
  for (const { group } of browserState.tabs) {
    if (group) groupSizes.set(group.id, (groupSizes.get(group.id) || 0) + 1);
  }

  for (const tab of browserState.tabs) {
    if (tab.isLoading && !visibleLoadingTabs.has(tab.id) && !loadingTimers.has(tab.id)) {
      const timer = window.setTimeout(() => {
        loadingTimers.delete(tab.id);
        const current = browserState.tabs.find((candidate) => candidate.id === tab.id);
        if (current?.isLoading) {
          visibleLoadingTabs.add(tab.id);
          const spinner = tabsElement.querySelector(`.tab[data-tab-id="${CSS.escape(tab.id)}"] .tab-loading-spinner`);
          if (spinner) spinner.hidden = false;
        }
      }, 150);
      loadingTimers.set(tab.id, timer);
    } else if (!tab.isLoading) {
      window.clearTimeout(loadingTimers.get(tab.id));
      loadingTimers.delete(tab.id);
      visibleLoadingTabs.delete(tab.id);
    }

    const wasRendered = renderedTabIds.has(tab.id);
    currentTabIds.add(tab.id);
    if (tab.group && !renderedGroups.has(tab.group.id)) {
      tabsElement.append(makeTabGroupButton(tab.group, groupSizes.get(tab.group.id)));
      renderedGroups.add(tab.group.id);
    }
    if (tab.group?.collapsed && tab.id !== browserState.activeTabId) continue;
    const element = document.createElement('div');
    element.className = `tab${tab.id === browserState.activeTabId ? ' active' : ''}`;
    element.classList.toggle('pinned-tab', Boolean(tab.pinned));
    element.classList.toggle('grouped-tab', Boolean(tab.group));
    element.dataset.tabId = tab.id;
    element.draggable = true;
    element.classList.toggle('tab-entering', !wasRendered || previousTabs?.get(tab.id)?.entranceTime != null);
    element.classList.toggle('tab-activated', wasRendered && tab.id === browserState.activeTabId && tab.id !== renderedActiveTabId);

    const title = document.createElement('button');
    title.className = 'tab-title';
    title.type = 'button';
    const loadingIcon = document.createElement('span');
    loadingIcon.className = 'tab-loading-spinner';
    loadingIcon.hidden = !tab.isLoading || !visibleLoadingTabs.has(tab.id);
    loadingIcon.classList.toggle('waiting', tab.loadingPhase !== 'loading');
    loadingIcon.classList.toggle('receiving', tab.loadingPhase === 'loading');
    loadingIcon.setAttribute('aria-hidden', 'true');
    const titleText = document.createElement('span');
    titleText.className = 'tab-title-text';
    titleText.textContent = tab.isLoading ? 'Loading…' : tab.title;
    if (!tab.isLoading && tab.favicon) {
      const faviconImg = document.createElement('img');
      faviconImg.className = 'tab-favicon';
      faviconImg.src = tab.favicon;
      faviconImg.alt = '';
      faviconImg.setAttribute('aria-hidden', 'true');
      title.append(loadingIcon, faviconImg, titleText);
    } else {
      title.append(loadingIcon);
      if (tab.pinned && !tab.isLoading) title.append(makeIcon('pin'));
      title.append(titleText);
    }
    title.title = tab.title;
    title.setAttribute('aria-label', tab.pinned ? `${tab.title} (pinned)` : tab.isLoading ? 'Loading page' : tab.title);
    title.setAttribute('aria-current', tab.id === browserState.activeTabId ? 'page' : 'false');
    title.tabIndex = tab.id === browserState.activeTabId ? 0 : -1;
    element.addEventListener('click', () => run(window.browser.switchTab(tab.id)));
    title.addEventListener('keydown', (event) => {
      const tabButtons = [...tabsElement.querySelectorAll('.tab-title')];
      const index = tabButtons.indexOf(title);
      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabButtons.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabButtons.length - 1;
      else return;
      event.preventDefault();
      tabButtons.at(nextIndex)?.focus();
    });

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.append(makeIcon('close'));
    close.setAttribute('aria-label', `Close ${tab.title}`);
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      close.blur();
      run(window.browser.closeTab(tab.id));
    });

    let hoverCardTimer;
    const showHoverCard = () => {
      window.clearTimeout(hoverCardTimer);
      hoverCardTimer = window.setTimeout(() => showTabHoverCard(element, tab), 500);
    };
    element.addEventListener('pointerenter', showHoverCard);
    element.addEventListener('pointerleave', () => {
      window.clearTimeout(hoverCardTimer);
      hideTabHoverCard();
    });
    element.addEventListener('focusin', showHoverCard);
    element.addEventListener('focusout', () => {
      window.clearTimeout(hoverCardTimer);
      hideTabHoverCard();
    });

    element.append(title);
    if (!tab.pinned) element.append(close);
    element.addEventListener('auxclick', (event) => {
      if (event.button === 1) {
        event.preventDefault();
        run(window.browser.closeTab(tab.id));
      }
    });
    element.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      run(window.browser.showTabContextMenu(tab.id));
    });
    element.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('text/browser-tab-id', tab.id);
      event.dataTransfer.effectAllowed = 'move';
      element.classList.add('dragging');
    });
    element.addEventListener('dragend', () => element.classList.remove('dragging'));
    element.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    });
    element.addEventListener('drop', (event) => {
      event.preventDefault();
      const fromId = event.dataTransfer.getData('text/browser-tab-id');
      if (fromId && fromId !== tab.id) run(window.browser.reorderTab(fromId, tab.id));
    });
    tabsElement.append(element);
  }

  for (const id of renderedTabIds) {
    if (currentTabIds.has(id)) continue;
    window.clearTimeout(loadingTimers.get(id));
    loadingTimers.delete(id);
    visibleLoadingTabs.delete(id);
  }
  if (!isMac) tabsElement.append(newTabButton);
  if (focusedGroupId) tabsElement.querySelector(`[data-group-id="${CSS.escape(focusedGroupId)}"]`)?.focus({ preventScroll: true });
  renderedTabIds = currentTabIds;
  if (isMac && renderedActiveTabId !== browserState.activeTabId) {
    tabsElement.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
  }
  renderedActiveTabId = browserState.activeTabId;

  if (previousTabs) {
    const style = window.getComputedStyle(tabsElement);
    const timing = { duration: Number.parseFloat(style.getPropertyValue('--motion-tab')), easing: style.getPropertyValue('--ease-enter').trim() };
    const moves = [...tabsElement.children].flatMap((element) => {
      const before = element === newTabButton ? previousNewTab : previousTabs.get(element.dataset.tabId || `group:${element.dataset.groupId}`);
      if (!before) return [];
      if (before.entranceTime != null) {
        const entrance = element.getAnimations().find((motion) => motion.animationName === 'tab-enter');
        if (entrance) entrance.currentTime = before.entranceTime;
      }
      const offset = before.left - element.getBoundingClientRect().left;
      return Math.abs(offset) >= 1 ? [{ element, offset }] : [];
    });
    for (const { element, offset } of moves) {
      const motion = element.animate([{ translate: `${offset}px` }, { translate: '0px' }], timing);
      motion.id = 'tab-slide';
      if (element === newTabButton) newTabMotion = motion;
    }
  }
}

let tabHoverCard;
let tabHoverCardHideTimer;
function showTabHoverCard(tabElement, tab) {
  if (!tabElement.isConnected) return;
  window.clearTimeout(tabHoverCardHideTimer);
  if (!tabHoverCard) {
    tabHoverCard = document.createElement('div');
    tabHoverCard.className = 'tab-hover-card';
    tabHoverCard.setAttribute('aria-hidden', 'true');
    tabHoverCard.setAttribute('role', 'tooltip');
    tabHoverCard.id = 'tab-hover-card';
    document.querySelector('.browser-chrome').append(tabHoverCard);
  }
  const title = document.createElement('strong');
  title.textContent = tab.title || 'New tab';
  const url = document.createElement('span');
  url.textContent = tab.url || 'Blank page';
  tabHoverCard.replaceChildren(title, url);
  tabHoverCard.setAttribute('aria-hidden', 'false');
  tabElement.querySelector('.tab-title')?.setAttribute('aria-describedby', tabHoverCard.id);
  const chrome = document.querySelector('.browser-chrome');
  const chromeRect = chrome.getBoundingClientRect();
  const tabRect = tabElement.getBoundingClientRect();
  const width = Math.min(280, chromeRect.width - 20);
  const left = Math.max(10, Math.min(tabRect.left - chromeRect.left, chromeRect.width - width - 10));
  const top = Math.min(tabRect.bottom - chromeRect.top + 3, chromeRect.height - 52);
  tabHoverCard.style.left = `${left}px`;
  tabHoverCard.style.top = `${top}px`;
  tabHoverCard.classList.add('visible');
}

function hideTabHoverCard() {
  if (!tabHoverCard) return;
  window.clearTimeout(tabHoverCardHideTimer);
  tabHoverCardHideTimer = window.setTimeout(() => {
    tabHoverCard?.classList.remove('visible');
    tabHoverCard?.setAttribute('aria-hidden', 'true');
    document.querySelector('.tab-title[aria-describedby="tab-hover-card"]')?.removeAttribute('aria-describedby');
  }, 80);
}

function makeBookmarkIconNode(bookmark, fallbackClass = 'bookmark-icon-fallback', imgClass = 'bookmark-icon') {
  if (bookmark?.favicon) {
    const img = document.createElement('img');
    img.className = imgClass;
    img.src = bookmark.favicon;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    return img;
  }
  const fallback = makeIcon('globe');
  fallback.classList.add(fallbackClass);
  return fallback;
}

function renderBookmarksBar() {
  bookmarksBar.replaceChildren();
  const barBookmarks = Array.isArray(library.bookmarks)
    ? library.bookmarks.filter((entry) => (entry.folder || 'bar') === 'bar')
    : [];
  bookmarksBar.hidden = library.settings.showBookmarksBar === false || !barBookmarks.length;
  document.body.classList.toggle('bookmarks-hidden', bookmarksBar.hidden);
  for (const bookmark of barBookmarks) {
    const button = document.createElement('button');
    button.className = 'bookmark-link';
    button.type = 'button';
    const label = document.createElement('span');
    label.className = 'bookmark-label';
    label.textContent = bookmark.title || bookmark.url;
    button.append(makeBookmarkIconNode(bookmark), label);
    button.title = bookmark.url;
    button.dataset.bookmarkId = bookmark.id;
    button.addEventListener('click', () => run(window.browser.navigate(bookmark.url)));
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      run(window.browser.showBookmarkContextMenu(bookmark.id));
    });
    bookmarksBar.append(button);
  }
}

function makePageHeading(title, description) {
  const heading = document.createElement('header');
  heading.className = 'page-heading';
  const titleElement = document.createElement('h1');
  titleElement.textContent = title;
  titleElement.tabIndex = -1;
  const descriptionElement = document.createElement('p');
  descriptionElement.textContent = description;
  heading.append(titleElement, descriptionElement);
  return heading;
}

function makeEmptyState(message) {
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  const icon = makeIcon('inbox');
  icon.classList.add('empty-state-icon');
  const description = document.createElement('p');
  description.textContent = message;
  empty.append(icon, description);
  return empty;
}

// Session-only assignments. Repainting the library must not advance the photos.
const tabPhotos = new Map();
let remainingPhotos = [];
let lastPhoto;

function startWallpaper(settings) {
  if (!desktopTabs || !settings.rotateWallpapers) return settings.wallpaper;
  const id = browserState.activeTabId;
  if (!tabPhotos.has(id)) {
    if (!remainingPhotos.length) remainingPhotos = wallpaperCatalog.photos.map((photo) => photo.id);
    const choices = remainingPhotos.filter((photo) => photo !== lastPhoto);
    const next = !lastPhoto ? settings.wallpaper
      : choices.at(Math.floor(Math.random() * choices.length))
        || wallpaperCatalog.photos.find((photo) => photo.id !== lastPhoto)?.id || settings.wallpaper;
    remainingPhotos = remainingPhotos.filter((photo) => photo !== next);
    tabPhotos.set(id, next);
  }
  lastPhoto = tabPhotos.get(id);
  return lastPhoto;
}

function renderHomePage() {
  const root = document.createElement('div');
  root.id = 'start-page';
  root.className = 'start-page';
  internalPage.append(root);
  renderStartPageContent(true);
  renderCustomizeDrawer();
}

function startPageValues() {
  return library.startPage || {
    wallpaper: wallpaperCatalog.defaultId, wallpaperUrl: null, wallpaperDim: 18, wallpaperBlur: 0, cardOpacity: 13, layout: 'clean', greetingName: '',
    showGreeting: true, showClock: true, use24Hour: false, showPrivacyStats: true,
    showShortcuts: true, widgets: [], widgetSizes: {}, shortcuts: [], todoItems: [], notes: '',
  };
}

function getStartPageTopSites() {
  const used = new Set();
  return [...library.history]
    .filter((entry) => {
      try {
        const url = new URL(entry.url);
        return ['http:', 'https:'].includes(url.protocol) && !used.has(entry.url) && used.add(entry.url);
      } catch {
        return false;
      }
    })
    .sort((first, second) => second.visits - first.visits || second.visitedAt - first.visitedAt)
    .slice(0, 10);
}

function getStartShortcutFavicons() {
  const icons = new Map();
  for (const entry of [...browserState.tabs, ...library.bookmarks, ...library.history]) {
    if (!entry.favicon) continue;
    const origin = URL.parse(entry.url)?.origin;
    if (origin && !icons.has(origin)) icons.set(origin, entry.favicon);
  }
  return icons;
}

function buildStartPageStats() {
  const stats = library.shieldsStats || { ads: 0, trackers: 0, custom: 0 };
  const totalBlocked = stats.ads + stats.trackers + stats.custom;
  const panel = document.createElement('section');
  panel.className = 'privacy-stats';
  panel.setAttribute('aria-label', 'Local privacy statistics');
  panel.hidden = !startPageValues().showPrivacyStats;

  const unifiedCard = document.createElement('div');
  unifiedCard.className = 'privacy-stats-card';

  const headerRow = document.createElement('div');
  headerRow.className = 'privacy-stats-header';
  const heading = document.createElement('h2');
  heading.textContent = 'Privacy activity';
  headerRow.append(makeIcon('shield'), heading);

  const metricsRow = document.createElement('div');
  metricsRow.className = 'privacy-stats-metrics';
  const values = [
    ['Trackers & ads blocked', totalBlocked.toLocaleString(), 'blocked'],
    ['Bandwidth saved (est.)', formatBytes(totalBlocked * 50 * 1024), 'bandwidth'],
    ['Time saved (est.)', formatSavedTime(totalBlocked * 100), 'time'],
  ];
  for (const [index, [label, value, tone]] of values.entries()) {
    const metric = document.createElement('div');
    metric.className = `privacy-stat privacy-stat-${tone}`;
    const number = document.createElement('strong');
    number.dataset.privacyStat = String(index);
    number.textContent = value;
    const caption = document.createElement('span');
    caption.textContent = label;
    metric.append(number, caption);
    metricsRow.append(metric);
  }
  unifiedCard.append(headerRow, metricsRow, buildPrivacyWeekChart(stats));
  panel.append(unifiedCard);
  return panel;
}

function getPrivacyWeekData(stats) {
  const byDate = new Map((Array.isArray(stats.daily) ? stats.daily : []).map((day) => [day.date, day]));
  const today = new Date();
  return Array.from({ length: 7 }, (_unused, index) => {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 6 + index));
    const key = date.toISOString().slice(0, 10);
    const day = byDate.get(key) || { ads: 0, trackers: 0, custom: 0 };
    const total = day.ads + day.trackers + day.custom;
    const label = date.toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' });
    return { date: key, label, total };
  });
}

function buildPrivacyWeekChart(stats) {
  const chart = document.createElement('div');
  chart.className = 'privacy-week-chart';
  chart.dataset.privacyWeekChart = 'true';
  const title = document.createElement('span');
  title.className = 'privacy-week-title';
  title.textContent = 'Requests blocked · 7 days';
  chart.append(title);
  renderPrivacyWeekChart(chart, stats);
  return chart;
}

function renderPrivacyWeekChart(chart, stats) {
  const days = getPrivacyWeekData(stats);
  const peak = Math.max(1, ...days.map((day) => day.total));
  const total = days.reduce((sum, day) => sum + day.total, 0);
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', `Requests blocked over the last seven days: ${days.map((day) => `${day.label} ${day.total}`).join(', ')}. Total ${total}.`);
  chart.querySelector('.privacy-week-days')?.remove();
  const columns = document.createElement('div');
  columns.className = 'privacy-week-days';
  for (const day of days) {
    const column = document.createElement('div');
    column.className = 'privacy-week-day';
    const track = document.createElement('span');
    track.className = 'privacy-week-track';
    const fill = document.createElement('i');
    fill.style.setProperty('--activity-scale', String(day.total ? Math.max(.08, day.total / peak) : .035));
    track.append(fill);
    const label = document.createElement('time');
    label.dateTime = day.date;
    label.textContent = day.label;
    column.title = `${day.label}: ${day.total} requests blocked`;
    column.append(track, label);
    columns.append(column);
  }
  chart.append(columns);
}

function buildShortcut(entry, faviconUrl) {
  const tile = document.createElement('article');
  tile.className = 'start-shortcut';
  const shortcutId = entry.custom ? entry.id : null;
  if (shortcutId) {
    tile.dataset.shortcutId = shortcutId;
    tile.draggable = true;
  }
  const open = document.createElement('button');
  open.className = 'start-shortcut-open';
  open.type = 'button';
  open.title = entry.url;
  open.setAttribute('aria-label', `${entry.title || entry.url}, ${entry.url}`);
  if (shortcutId) open.setAttribute('aria-keyshortcuts', isMac ? 'Meta+ArrowLeft Meta+ArrowRight' : 'Control+ArrowLeft Control+ArrowRight');
  const favicon = document.createElement('span');
  favicon.className = 'start-shortcut-icon';
  favicon.setAttribute('aria-hidden', 'true');
  const initial = document.createTextNode((entry.title || entry.url).trim().slice(0, 1).toUpperCase());
  favicon.append(initial);
  const shortcutColors = ['#28385d', '#264253', '#3d315c', '#3f3545', '#31503f', '#4a3830', '#29465a', '#34424d'];
  const shortcutHash = [...(entry.url || entry.title || '')].reduce((hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0, 7);
  favicon.style.setProperty('--shortcut-color', shortcutColors[shortcutHash % shortcutColors.length]);
  if (faviconUrl) {
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.addEventListener('load', () => initial.remove(), { once: true });
    image.addEventListener('error', () => image.remove(), { once: true });
    favicon.append(image);
    image.src = faviconUrl;
  }
  const label = document.createElement('span');
  label.className = 'start-shortcut-label';
  label.textContent = entry.title || entry.url;
  open.append(favicon, label);
  open.addEventListener('click', () => run(window.browser.navigate(entry.url)));
  tile.append(open);
  if (shortcutId) {
    const actions = document.createElement('details');
    actions.className = 'start-shortcut-actions';
    const summary = document.createElement('summary');
    summary.textContent = '⋯';
    summary.setAttribute('aria-label', `More options for ${entry.title}`);
    const actionList = document.createElement('div');
    actionList.className = 'start-shortcut-action-list';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => {
      actions.open = false;
      openShortcutDialog(entry);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove shortcut ${entry.title}`);
    remove.addEventListener('click', () => {
      run(window.browser.editShortcut({ action: 'remove', id: entry.id }));
    });
    actionList.append(edit, remove);
    actions.append(summary, actionList);
    tile.append(actions);
    tile.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('text/dino-shortcut-id', shortcutId);
      event.dataTransfer.effectAllowed = 'move';
      tile.classList.add('dragging');
    });
    tile.addEventListener('dragend', () => tile.classList.remove('dragging'));
    tile.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      tile.classList.add('drop-target');
    });
    tile.addEventListener('dragleave', () => tile.classList.remove('drop-target'));
    tile.addEventListener('drop', (event) => {
      event.preventDefault();
      tile.classList.remove('drop-target');
      const sourceId = event.dataTransfer.getData('text/dino-shortcut-id');
      if (!sourceId || sourceId === shortcutId) return;
      moveStartShortcut(sourceId, shortcutId);
    });
    open.addEventListener('keydown', (event) => {
      if (!(event.ctrlKey || (isMac && event.metaKey)) || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const shortcuts = [...startPageValues().shortcuts];
      const index = shortcuts.findIndex((shortcut) => shortcut.id === shortcutId);
      const nextIndex = Math.max(0, Math.min(shortcuts.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)));
      if (index < 0 || nextIndex === index) return;
      run(window.browser.editShortcut({ action: 'move', id: shortcutId, targetId: shortcuts.at(nextIndex).id })
        .then(() => showToast(`Moved ${entry.title || 'shortcut'}.`)));
    });
  }
  return tile;
}

function moveStartShortcut(sourceId, targetId) {
  run(window.browser.editShortcut({ action: 'move', id: sourceId, targetId }));
}


function makeShortcutDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'shortcut-dialog';
  dialog.className = 'shortcut-dialog';
  const form = document.createElement('form');
  const heading = document.createElement('h2');
  heading.textContent = 'Add shortcut';
  const name = document.createElement('input');
  name.maxLength = 50;
  name.required = true;
  name.placeholder = 'Name';
  name.setAttribute('aria-label', 'Shortcut name');
  const url = document.createElement('input');
  url.type = 'url';
  url.required = true;
  url.placeholder = 'https://example.com';
  url.setAttribute('aria-label', 'Shortcut address');
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const cancel = document.createElement('button');
  cancel.className = 'secondary-button';
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  const save = document.createElement('button');
  save.className = 'primary-button';
  save.type = 'submit';
  save.textContent = 'Add';
  actions.append(cancel, save);
  form.append(heading, name, url, actions);
  dialog._shortcutForm = { heading, name, url, save };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    let parsed;
    try { parsed = new URL(url.value); } catch { parsed = null; }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      showToast('Enter a valid HTTP or HTTPS address.');
      return;
    }
    const title = name.value.trim();
    if (!title) {
      showToast('Enter a name for this shortcut.');
      name.focus();
      return;
    }
    const editingId = dialog.dataset.editingShortcutId;
    if (!editingId && startPageValues().shortcuts.length >= 20) {
      showToast('You can save up to 20 custom shortcuts.');
      return;
    }
    if (save.disabled) return;
    save.disabled = true;
    window.browser.editShortcut({ action: editingId ? 'edit' : 'add', id: editingId, title, url: parsed.href }).then(() => {
      dialog.close();
      showToast(editingId ? 'Shortcut updated.' : 'Shortcut added.');
    }, (error) => showToast(error.message || 'The shortcut could not be saved.')).finally(() => { save.disabled = false; });
  });
  dialog.append(form);
  return dialog;
}

function openShortcutDialog(shortcut = null) {
  const dialog = document.querySelector('#shortcut-dialog');
  if (!dialog?._shortcutForm) return;
  const { heading, name, url, save } = dialog._shortcutForm;
  dialog.dataset.editingShortcutId = shortcut?.id || '';
  heading.textContent = shortcut ? 'Edit shortcut' : 'Add shortcut';
  name.value = shortcut?.title || '';
  url.value = shortcut?.url || '';
  save.textContent = shortcut ? 'Save' : 'Add';
  dialog.showModal();
}

function createWidgetCard(widget) {
  const card = document.createElement('article');
  const size = startPageValues().widgetSizes?.[widget.id] || 'm';
  card.className = `start-widget widget-${widget.id} widget-size-${size}`;
  card.dataset.widgetId = widget.id;
  const headingRow = document.createElement('header');
  headingRow.className = 'start-widget-heading';
  const heading = document.createElement('h2');
  heading.textContent = widget.name;
  const dragHandle = document.createElement('button');
  dragHandle.className = 'start-widget-drag';
  dragHandle.type = 'button';
  dragHandle.draggable = true;
  dragHandle.textContent = '⠿';
  dragHandle.title = 'Drag to reorder widget';
  dragHandle.setAttribute('aria-label', `Drag to reorder ${widget.name} widget`);
  dragHandle.setAttribute('aria-keyshortcuts', isMac ? 'Meta+ArrowUp Meta+ArrowDown' : 'Control+ArrowUp Control+ArrowDown');
  dragHandle.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || (isMac && event.metaKey)) || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const widgets = [...startPageValues().widgets];
    const index = widgets.indexOf(widget.id);
    const nextIndex = Math.max(0, Math.min(widgets.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)));
    if (index < 0 || nextIndex === index) return;
    const [moved] = widgets.splice(index, 1);
    widgets.splice(nextIndex, 0, moved);
    run(window.browser.updateStartPage({ widgets }).then(() => showToast(`Moved ${widget.name} widget.`)));
  });
  dragHandle.addEventListener('dragstart', (event) => {
    event.dataTransfer.setData('text/dino-widget-id', widget.id);
    event.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  dragHandle.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('dragover', (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    card.classList.add('drop-target');
  });
  card.addEventListener('dragleave', () => card.classList.remove('drop-target'));
  card.addEventListener('drop', (event) => {
    event.preventDefault();
    card.classList.remove('drop-target');
    const sourceId = event.dataTransfer.getData('text/dino-widget-id');
    if (!sourceId || sourceId === widget.id) return;
    moveStartWidget(sourceId, widget.id);
  });
  headingRow.append(heading, dragHandle);
  card.append(headingRow);
  if (widget.id === 'quote') {
    const quotes = [
      'The secret of getting ahead is getting started.',
      'Great things are done by a series of small things brought together.',
      'It always seems impossible until it is done.',
      'Simplicity boils down to two steps: identify the essential, eliminate the rest.',
    ];
    const day = Math.floor(Date.now() / 86400000);
    const quote = document.createElement('p');
    quote.textContent = `“${quotes[day % quotes.length]}”`;
    card.append(quote);
  } else if (widget.id === 'bookmarks' || widget.id === 'recent') {
    const entries = widget.id === 'bookmarks' ? library.bookmarks.slice(0, 5) : library.history.slice(0, 5);
    const list = document.createElement('ul');
    list.className = 'start-widget-list';
    for (const entry of entries) {
      const item = document.createElement('li');
      const link = document.createElement('button');
      link.type = 'button';
      link.textContent = entry.title || entry.url;
      link.title = entry.url;
      link.addEventListener('click', () => run(window.browser.navigate(entry.url)));
      item.append(link);
      list.append(item);
    }
    if (!entries.length) list.append(makeEmptyState(widget.id === 'bookmarks' ? 'No bookmarks yet.' : 'No recent pages yet.'));
    card.append(list);
  } else if (widget.id === 'todo') {
    const form = document.createElement('form');
    form.className = 'todo-form';
    const input = document.createElement('input');
    input.maxLength = 140;
    input.placeholder = 'Add a task';
    input.setAttribute('aria-label', 'New to-do item');
    const add = document.createElement('button');
    add.type = 'submit';
    add.textContent = 'Add';
    form.append(input, add);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const tasks = startPageValues().todoItems;
      if (tasks.length >= widget.settingsSchema.maxItems) {
        showToast(`Your list has ${widget.settingsSchema.maxItems} tasks. Remove a task to make room.`);
        input.focus();
        return;
      }
      const todoItems = [...tasks, { id: `todo-${Date.now()}-${++shortcutSequence}`, text, done: false }];
      run(window.browser.updateStartPage({ todoItems }).then((startPage) => {
        library.startPage = startPage;
        renderStartPageContent();
      }));
    });
    const list = document.createElement('ul');
    list.className = 'todo-list';
    for (const todo of startPageValues().todoItems) {
      const item = document.createElement('li');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = todo.done;
      toggle.setAttribute('aria-label', `Complete ${todo.text}`);
      const text = document.createElement('span');
      text.textContent = todo.text;
      text.classList.toggle('todo-done', todo.done);
      item.classList.toggle('is-done', todo.done);
      toggle.addEventListener('change', () => {
        const todoItems = startPageValues().todoItems.map((saved) => saved.id === todo.id ? { ...saved, done: toggle.checked } : saved);
        text.classList.toggle('todo-done', toggle.checked);
        item.classList.toggle('is-done', toggle.checked);
        run(window.browser.updateStartPage({ todoItems }));
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'todo-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove ${todo.text}`);
      remove.addEventListener('click', () => {
        const todoItems = startPageValues().todoItems.filter((saved) => saved.id !== todo.id);
        run(window.browser.updateStartPage({ todoItems }).then((startPage) => {
          library.startPage = startPage;
          const draft = input.value;
          renderStartPageContent();
          const nextInput = document.querySelector('.todo-form input');
          if (draft && nextInput) nextInput.value = draft;
        }));
      });
      item.append(toggle, text, remove);
      list.append(item);
    }
    if (!list.childElementCount) list.append(makeEmptyState('You’re all caught up. Add a task above when you need one.'));
    card.append(form, list);
  } else if (widget.id === 'notes') {
    const notesEditor = document.createElement('div');
    notesEditor.className = 'quick-notes-editor';
    const notes = document.createElement('textarea');
    notes.className = 'quick-notes';
    notes.maxLength = 5000;
    notes.value = startPageValues().notes;
    notes.placeholder = 'Write a note…';
    notes.setAttribute('aria-label', 'Quick notes');
    const saveStatus = document.createElement('span');
    saveStatus.className = 'quick-notes-status';
    saveStatus.setAttribute('role', 'status');
    saveStatus.setAttribute('aria-live', 'polite');
    saveStatus.textContent = 'Saved locally';
    notes.addEventListener('input', () => {
      const revision = ++noteRevision;
      library.startPage.notes = notes.value;
      saveStatus.textContent = 'Saving…';
      window.browser.saveNote(notes.value).then(
        (saved) => {
          if (saved && revision === noteRevision) saveStatus.textContent = 'Saved locally';
        },
        (error) => {
          if (revision !== noteRevision) return;
          saveStatus.textContent = 'Could not save';
          showToast(error.message || 'Your note could not be saved.');
        },
      );
    });
    notesEditor.append(notes, saveStatus);
    card.append(notesEditor);
  }
  return card;
}

function moveStartWidget(sourceId, targetId) {
  const widgets = [...startPageValues().widgets];
  const sourceIndex = widgets.indexOf(sourceId);
  const targetIndex = widgets.indexOf(targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
  const [moved] = widgets.splice(sourceIndex, 1);
  widgets.splice(targetIndex, 0, moved);
  run(window.browser.updateStartPage({ widgets }));
}

function syncHomeSearchProvider(provider) {
  if (!provider || provider.dataset.engine === library.settings.searchEngine) return;
  provider.dataset.engine = library.settings.searchEngine;
  const google = provider.dataset.engine === 'google';
  provider.closest('form').setAttribute('aria-label', google ? 'Google search' : 'Web search');
  if (google) {
    const logo = document.createElement('img');
    logo.src = 'assets/google-g.png';
    logo.alt = '';
    provider.replaceChildren(logo);
  } else {
    provider.replaceChildren(makeIcon('search'));
  }
}

function renderStartPageContent(focusSearch = false) {
  const root = document.querySelector('#start-page');
  if (!root) return;
  const changedTab = desktopTabs && root.dataset.activeTab !== String(browserState.activeTabId);
  if (changedTab) {
    root.dataset.activeTab = String(browserState.activeTabId);
    delete root.dataset.entrancePlayed;
    if (root.querySelector('#customize-drawer:not([hidden])')) closeCustomizeDrawer();
    root.querySelector('#shortcut-dialog[open]')?.close();
  }
  const previousSearch = root.querySelector('.home-search-input');
  const previousSearchValue = changedTab ? '' : previousSearch?.value || '';
  const shouldRefocusSearch = document.activeElement === previousSearch;
  const focusedShortcutId = document.activeElement?.closest('.start-shortcut')?.dataset.shortcutId;
  const focusedWidgetId = document.activeElement?.closest('.start-widget')?.dataset.widgetId;
  const playEntrance = !root.dataset.entrancePlayed
    && !document.body.classList.contains('reduce-motion')
    && !document.body.classList.contains('reduce-effects');
  root.dataset.entrancePlayed = 'true';
  const settings = startPageValues();
  const wallpaper = startWallpaper(settings);
  const photo = wallpaperCatalog.photos.find(({ id }) => id === wallpaper);
  if (changedTab && settings.rotateWallpapers && library.settings.accentMode === 'wallpaper') {
    void updateWallpaperAccent(wallpaper);
  }
  const wallpaperSource = photo?.image || (settings.wallpaper === 'custom' ? settings.wallpaperUrl : null);
  root.dataset.wallpaper = wallpaper;
  root.dataset.layout = settings.layout;
  window.clearInterval(wallpaperTimer);
  if (settings.wallpaper === 'time') {
    wallpaperTimer = window.setInterval(() => updateStartWallpaper(root, null), 60000);
  }
  applyStartPageVisualSettings(settings);
  let contentHost = root.querySelector('#start-content-layer');
  if (!contentHost) {
    contentHost = document.createElement('div');
    contentHost.id = 'start-content-layer';
    contentHost.className = 'start-content-layer';
    root.prepend(contentHost);
  }
  const previousScrollTop = changedTab ? 0 : contentHost.querySelector('.start-content')?.scrollTop || 0;
  const previousPageScrollTop = changedTab ? 0 : contentHost.scrollTop;
  contentHost.replaceChildren();
  let backdrop = root.querySelector('.start-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.className = 'start-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    root.prepend(backdrop);
  }
  bindStartPageParallax(root, backdrop);
  updateStartWallpaper(root, wallpaperSource);
  const content = document.createElement('div');
  content.className = 'start-content';
  const center = document.createElement('section');
  center.className = 'start-center';
  const overview = document.createElement('div');
  overview.className = 'start-overview';
  const greeting = document.createElement('h1');
  if (settings.showGreeting) {
    greeting.className = 'start-greeting';
    const hour = new Date().getHours();
    const salutation = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    greeting.textContent = `${salutation}${settings.greetingName ? `, ${settings.greetingName}` : ''}`;
  } else {
    greeting.className = 'sr-only';
    greeting.textContent = 'Start page';
  }
  overview.append(greeting);
  if (settings.showClock) {
    const time = document.createElement('div');
    time.className = 'start-time';
    const clock = document.createElement('time');
    clock.id = 'start-clock';
    clock.className = 'start-clock';
    const date = document.createElement('time');
    date.id = 'start-date';
    date.className = 'start-date';
    time.append(clock, date);
    overview.prepend(time);
  }
  content.append(settings.showGreeting || settings.showClock ? overview : greeting);
  const form = document.createElement('form');
  form.className = 'home-search';
  form.setAttribute('role', 'search');
  const search = document.createElement('input');
  search.className = 'home-search-input';
  search.type = 'search';
  search.autocomplete = 'off';
  search.placeholder = 'Search the web or enter an address';
  search.value = previousSearchValue;
  search.setAttribute('aria-label', search.placeholder);
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'home-search-submit';
  submit.textContent = 'Search';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = search.value.trim();
    if (query) submitAddress(query);
  });
  const provider = document.createElement('span');
  provider.className = 'home-search-provider';
  provider.setAttribute('aria-hidden', 'true');
  form.append(provider, search, submit);
  syncHomeSearchProvider(provider);
  center.append(form);
  content.append(center);

  if (isPrivateWindow) {
    const notice = document.createElement('section');
    notice.className = 'private-home-notice';
    const title = document.createElement('strong');
    title.textContent = 'Private Window';
    const body = document.createElement('p');
    body.textContent = 'Pages you browse in this window are not saved to History, and cookies/site data stay in memory until this window closes. This is not a Tor window and does not hide your IP address from websites or your ISP.';
    notice.append(title, body);
    content.append(notice);
  }

  if (settings.showShortcuts) {
    const shortcutSection = document.createElement('section');
    shortcutSection.className = 'start-shortcuts';
    shortcutSection.setAttribute('aria-label', 'Shortcuts');
    const customEntries = settings.shortcuts.map((shortcut) => ({ ...shortcut, custom: true }));
    const customUrls = new Set(settings.shortcuts.map((shortcut) => shortcut.url));
    const topSites = getStartPageTopSites()
      .filter((entry) => !customUrls.has(entry.url))
      .slice(0, Math.max(0, 10 - customEntries.length));
    const add = document.createElement('button');
    add.className = 'start-shortcut-open start-shortcut-add';
    add.type = 'button';
    const addIcon = document.createElement('span');
    addIcon.className = 'start-shortcut-icon';
    addIcon.append(makeIcon('add'));
    const addLabel = document.createElement('span');
    addLabel.className = 'start-shortcut-label';
    addLabel.textContent = 'Add shortcut';
    add.append(addIcon, addLabel);
    add.addEventListener('click', () => openShortcutDialog());
    const icons = getStartShortcutFavicons();
    for (const entry of [...customEntries, ...topSites]) {
      const origin = URL.parse(entry.url)?.origin;
      shortcutSection.append(buildShortcut(entry, entry.favicon || icons.get(origin)));
    }
    shortcutSection.append(add);
    content.append(shortcutSection);
  }

  if (settings.layout === 'cards' && settings.widgets.length) {
    const widgets = document.createElement('section');
    widgets.className = 'start-widget-grid';
    widgets.setAttribute('aria-label', 'Start page widgets');
    for (const id of settings.widgets) {
      const definition = START_PAGE_WIDGET_MANIFEST.find((item) => item.id === id);
      if (definition) widgets.append(createWidgetCard(definition));
    }
    content.append(widgets);
  }
  contentHost.append(content);
  if (photo || settings.showPrivacyStats) {
    const footer = document.createElement('div');
    footer.className = 'start-footer';
    if (photo) {
      const credit = document.createElement('button');
      credit.className = 'start-photo-credit';
      credit.type = 'button';
      credit.textContent = `Photo by ${photo.credit}`;
      credit.title = 'Open the photo source and license';
      credit.addEventListener('click', () => run(window.browser.newTab(photo.source)));
      footer.append(credit);
    }
    if (settings.showPrivacyStats) footer.append(buildStartPageStats());
    contentHost.append(footer);
  }
  content.scrollTop = previousScrollTop;
  contentHost.scrollTop = previousPageScrollTop;
  if (playEntrance) {
    if (changedTab) {
      const glint = document.createElement('div');
      glint.className = 'tab-glint';
      glint.setAttribute('aria-hidden', 'true');
      root.querySelector('.tab-glint')?.remove();
      root.append(glint);
      glint.addEventListener('animationend', () => glint.remove(), { once: true });
    }
    const centerChildren = [...center.children];
    const entranceItems = [
      ...centerChildren,
      ...[...content.children].filter((child) => child !== center),
    ];
    entranceItems.forEach((item, index) => {
      item.classList.add('start-entrance-item');
      item.style.setProperty('--entrance-delay', `${Math.min(index * 24, 100)}ms`);
    });
    window.setTimeout(() => entranceItems.forEach((item) => item.classList.remove('start-entrance-item')), 500);
  }
  if (!root.querySelector('#shortcut-dialog')) root.append(makeShortcutDialog());
  updatePrivacyStats();
  syncStartPageControls();
  window.clearInterval(clockTimer);
  if (settings.showClock) {
    const updateClock = () => {
      const clock = document.querySelector('#start-clock');
      const date = document.querySelector('#start-date');
      if (!clock || !date) return;
      const now = new Date();
      clock.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !settings.use24Hour });
      clock.dateTime = now.toTimeString().slice(0, 5);
      date.textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
      date.dateTime = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    };
    updateClock();
    clockTimer = window.setInterval(updateClock, 1000);
  }
  const searchInput = root.querySelector('.home-search-input');
  if (
    searchInput
    && (focusSearch || shouldRefocusSearch)
    && !document.querySelector('#customize-drawer:not([hidden])')
  ) searchInput.focus({ preventScroll: !focusSearch });
  else if (focusedShortcutId) {
    root.querySelector(`[data-shortcut-id="${CSS.escape(focusedShortcutId)}"] .start-shortcut-open`)?.focus();
  } else if (focusedWidgetId) {
    root.querySelector(`.start-widget[data-widget-id="${CSS.escape(focusedWidgetId)}"] .start-widget-drag`)?.focus();
  }
}

function bindStartPageParallax(root, backdrop) {
  if (root.dataset.parallaxBound) return;
  root.dataset.parallaxBound = 'true';
  let frame;
  let pointer;
  root.addEventListener('pointermove', (event) => {
    if (document.body.matches('.reduce-motion, .reduce-effects')) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (frame !== undefined) return;
    frame = window.requestAnimationFrame(() => {
      frame = undefined;
      if (!root.isConnected) return;
      const bounds = root.getBoundingClientRect();
      const x = ((pointer.x - bounds.left) / Math.max(1, bounds.width) - 0.5) * -12;
      const y = ((pointer.y - bounds.top) / Math.max(1, bounds.height) - 0.5) * -12;
      backdrop.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    });
  });
  root.addEventListener('pointerleave', () => {
    window.cancelAnimationFrame(frame);
    frame = undefined;
    backdrop.style.translate = '';
  });
}

function updateStartWallpaper(root, source) {
  const backdrop = root.querySelector('.start-backdrop');
  const wallpaper = root.dataset.wallpaper;
  const hour = new Date().getHours();
  const time = wallpaper === 'time' ? (hour < 11 ? 'morning' : hour < 17 ? 'day' : hour < 21 ? 'evening' : 'night') : '';
  const key = JSON.stringify([wallpaper, time, source]);
  if (backdrop.dataset.wallpaperKey === key) return;
  backdrop.dataset.wallpaperKey = key;
  if (backdrop.lastElementChild?.hidden) backdrop.lastElementChild.remove();

  const layer = document.createElement('div');
  layer.className = 'start-wallpaper-layer';
  layer.dataset.wallpaper = wallpaper;
  layer.dataset.timeOfDay = time;
  layer.hidden = Boolean(source);
  backdrop.append(layer);

  const reveal = () => {
    if (!layer.isConnected || layer !== backdrop.lastElementChild) return;
    const outgoing = [...backdrop.children].slice(0, -1);
    const retire = () => outgoing.forEach((item) => item.remove());
    layer.hidden = false;
    if (document.body.matches('.reduce-motion, .reduce-effects') || (!outgoing.length && !source)) {
      retire();
      return;
    }
    // Keep the current wallpaper underneath until the new layer is opaque.
    const style = window.getComputedStyle(layer);
    const frames = desktopTabs && source
      ? [{ opacity: 0, transform: 'scale(1.025)' }, { opacity: 1, transform: 'scale(1)' }]
      : [{ opacity: 0 }, { opacity: 1 }];
    const motion = layer.animate(frames, {
      duration: Number.parseFloat(style.getPropertyValue('--motion-wallpaper')),
      easing: style.getPropertyValue('--ease-out').trim(),
    });
    motion.id = 'wallpaper-crossfade';
    void motion.finished.then(retire, retire);
  };

  if (!source) {
    reveal();
    return;
  }
  const image = document.createElement('img');
  image.className = 'start-wallpaper';
  image.alt = '';
  image.src = source;
  layer.append(image);
  void image.decode().then(() => {
    image.classList.add('is-loaded');
    reveal();
  }, () => {
    if (layer === backdrop.lastElementChild) delete backdrop.dataset.wallpaperKey;
    layer.remove();
  });
}

function applyStartPageVisualSettings(settings) {
  const root = document.querySelector('#start-page');
  if (!root) return;
  root.style.setProperty('--wallpaper-dim', String(settings.wallpaperDim / 100));
  root.style.setProperty('--wallpaper-blur', `${settings.wallpaperBlur}px`);
  root.style.setProperty('--start-card-opacity', `${settings.cardOpacity}%`);
  root.style.setProperty('--start-card-opacity-hover', `${settings.cardOpacity + 5}%`);
}

function renderCustomizeDrawer() {
  const root = document.querySelector('#start-page');
  const customize = document.createElement('button');
  customize.className = 'start-customize-button';
  customize.type = 'button';
  customize.append(makeIcon('appearance'), 'Wallpapers');
  customize.setAttribute('aria-expanded', 'false');
  customize.setAttribute('aria-controls', 'customize-drawer');
  customize.setAttribute('aria-haspopup', 'dialog');
  const backdrop = document.createElement('button');
  backdrop.className = 'customize-backdrop';
  backdrop.type = 'button';
  backdrop.setAttribute('aria-label', 'Close customize drawer');
  backdrop.hidden = true;
  const drawer = document.createElement('aside');
  drawer.id = 'customize-drawer';
  drawer.className = 'customize-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'true');
  drawer.setAttribute('aria-label', 'Customize start page');
  drawer.hidden = true;
  const close = document.createElement('button');
  close.className = 'customize-close';
  close.type = 'button';
  close.textContent = 'Done';
  close.addEventListener('click', () => closeCustomizeDrawer());
  const heading = document.createElement('h2');
  heading.textContent = 'Customize';
  drawer.append(close, heading);
  if (desktopTabs) {
    const label = 'Shuffle photos on new tabs';
    const shuffle = makeToggle(startPageValues().rotateWallpapers, label, (enabled) => {
      const current = wallpaperCatalog.photos.find(({ id }) => id === root.dataset.wallpaper);
      run(window.browser.updateStartPage({
        rotateWallpapers: enabled,
        wallpaper: current?.id || wallpaperCatalog.defaultId,
        wallpaperPath: null,
      }));
    });
    shuffle.dataset.startKey = 'rotateWallpapers';
    addDrawerSetting(drawer, label, 'Choose a wallpaper below to keep it on every tab.', shuffle);
  }
  for (const [name, wallpapers] of [['Photo wallpapers', wallpaperCatalog.photos], ['Gradients', wallpaperCatalog.colors]]) {
    const title = document.createElement('h3');
    title.textContent = name;
    const gallery = document.createElement('div');
    gallery.className = wallpapers === wallpaperCatalog.photos ? 'wallpaper-presets wallpaper-photos' : 'wallpaper-presets';
    for (const { id, name: label, image } of wallpapers) {
      const button = document.createElement('button');
      button.className = 'wallpaper-preset';
      button.type = 'button';
      button.dataset.startWallpaper = id;
      const thumbnail = document.createElement('span');
      thumbnail.className = 'wallpaper-thumbnail';
      thumbnail.dataset.wallpaper = id;
      if (image) {
        const preview = document.createElement('img');
        preview.src = image;
        preview.alt = '';
        thumbnail.append(preview);
      }
      const caption = document.createElement('span');
      caption.textContent = label;
      button.append(thumbnail, caption);
      button.addEventListener('click', () => run(window.browser.updateStartPage({ wallpaper: id, wallpaperPath: null })));
      gallery.append(button);
    }
    drawer.append(title, gallery);
  }
  const customWallpaper = document.createElement('button');
  customWallpaper.className = 'secondary-button';
  customWallpaper.type = 'button';
  customWallpaper.textContent = 'Use your own image…';
  customWallpaper.addEventListener('click', () => run(window.browser.pickWallpaper().then((result) => {
    if (result) showToast('Wallpaper updated.');
  })));
  drawer.append(customWallpaper);
  const dim = makeStartRange('wallpaperDim', 'Background dim', 0, 65, '%', 'Darken the wallpaper to keep text readable.');
  addDrawerSetting(drawer, 'Background dim', 'Darken the wallpaper to keep text readable.', dim);
  const blur = makeStartRange('wallpaperBlur', 'Wallpaper blur', 0, 8, 'px', 'Blur stays off when Reduce effects is enabled.');
  blur.querySelector('input').disabled = Boolean(library.settings.reduceEffects);
  addDrawerSetting(drawer, 'Wallpaper blur', 'Soften the wallpaper behind the page content.', blur);
  const cardOpacity = makeStartRange('cardOpacity', 'Card opacity', 8, 45, '%', 'Adjust privacy and widget card surfaces.');
  addDrawerSetting(drawer, 'Card opacity', 'Adjust privacy and widget card surfaces.', cardOpacity);

  const savedTheme = library.settings.theme === 'dark' ? 'night'
    : library.settings.theme === 'light' ? 'daylight' : library.settings.theme;
  const theme = makeSelect(
    [['system', 'System'], ['daylight', 'Daylight'], ['night', 'Dino Night'], ['aurora', 'Aurora'], ['ember', 'Ember'], ['green', 'Dino Green'], ['high-contrast', 'High contrast']],
    savedTheme,
    (value) => window.browser.updateSettings({ theme: value }),
  );
  theme.dataset.startTheme = 'true';
  theme.setAttribute('aria-label', 'Start page color theme');
  addDrawerSetting(drawer, 'Theme', 'Apply a browser theme without leaving the start page.', theme);

  const layout = makeSelect([['clean', 'Clean'], ['cards', 'Cards']], startPageValues().layout, (value) => window.browser.updateStartPage({ layout: value }));
  layout.dataset.startKey = 'layout';
  addDrawerSetting(drawer, 'Layout', 'Choose a clean page or show widget cards.', layout);
  const name = document.createElement('input');
  name.className = 'greeting-name';
  name.maxLength = 40;
  name.value = startPageValues().greetingName;
  name.placeholder = 'Your name (optional)';
  name.setAttribute('aria-label', 'Greeting name');
  name.dataset.startKey = 'greetingName';
  name.addEventListener('change', () => run(window.browser.updateStartPage({ greetingName: name.value.trim() })));
  addDrawerSetting(drawer, 'Greeting', 'Use a name on your welcome line.', name);
  for (const [key, label] of [
    ['showGreeting', 'Show greeting'], ['showClock', 'Show clock and date'],
    ['use24Hour', 'Use 24-hour clock'], ['showPrivacyStats', 'Show privacy statistics'],
    ['showShortcuts', 'Show shortcut tiles'],
  ]) {
    // eslint-disable-next-line security/detect-object-injection -- Start page control key defined by the UI.
    const control = makeToggle(startPageValues()[key], label, (value) => run(window.browser.updateStartPage({ [key]: value })));
    control.dataset.startKey = key;
    addDrawerSetting(drawer, label, '', control);
  }
  const widgetHeading = document.createElement('h3');
  widgetHeading.textContent = 'Widgets';
  drawer.append(widgetHeading);
  const widgetGallery = document.createElement('div');
  widgetGallery.className = 'widget-gallery';
  for (const widget of START_PAGE_WIDGET_MANIFEST) {
    const row = document.createElement('div');
    row.className = 'widget-gallery-item';
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = widget.name;
    const description = document.createElement('small');
    description.textContent = widget.description;
    copy.append(title, description);
    const toggle = makeToggle(startPageValues().widgets.includes(widget.id), `Show ${widget.name}`, (enabled) => {
      const widgets = startPageValues().widgets.filter((id) => id !== widget.id);
      if (enabled) widgets.push(widget.id);
      run(window.browser.updateStartPage({ widgets, layout: 'cards' }));
    });
    toggle.dataset.widgetId = widget.id;
    const size = makeSelect(
      [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']],
      startPageValues().widgetSizes?.[widget.id] || 'm',
      (value) => window.browser.updateStartPage({ widgetSizes: { ...startPageValues().widgetSizes, [widget.id]: value } }),
    );
    size.dataset.widgetSizeId = widget.id;
    size.setAttribute('aria-label', `${widget.name} widget size`);
    const controls = document.createElement('div');
    controls.className = 'widget-gallery-controls';
    controls.append(size, toggle);
    row.append(copy, controls);
    widgetGallery.append(row);
  }
  drawer.append(widgetGallery);
  const reset = document.createElement('button');
  reset.className = 'secondary-button start-reset';
  reset.type = 'button';
  reset.textContent = 'Reset start page';
  reset.addEventListener('click', () => {
    showConfirmDialog({
      title: 'Reset start page?',
      message: 'This restores the wallpaper and layout, and removes custom shortcuts, tasks, and notes.',
      confirmLabel: 'Reset start page',
      onConfirm: () => run(window.browser.updateStartPage({
        wallpaper: wallpaperCatalog.defaultId, wallpaperPath: null, layout: 'clean', greetingName: '',
        wallpaperDim: 18, wallpaperBlur: 0, cardOpacity: 13,
        showGreeting: true, showClock: true, use24Hour: false, showPrivacyStats: true,
        showShortcuts: true, widgets: [], widgetSizes: {}, shortcuts: [], todoItems: [], notes: '',
      }).then(() => showToast('Start page reset.'))),
    });
  });
  drawer.append(reset);
  customize.addEventListener('click', () => openCustomizeDrawer());
  backdrop.addEventListener('click', () => closeCustomizeDrawer());
  root.append(customize, backdrop, drawer);
  syncStartPageControls();
}

function addDrawerSetting(drawer, titleText, descriptionText, control) {
  const row = document.createElement('div');
  row.className = 'drawer-setting';
  const copy = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = titleText;
  copy.append(title);
  if (descriptionText) {
    const description = document.createElement('small');
    description.textContent = descriptionText;
    copy.append(description);
  }
  row.append(copy, control);
  drawer.append(row);
}

function syncStartPageControls() {
  const settings = startPageValues();
  const drawer = document.querySelector('#customize-drawer');
  if (!drawer) return;
  drawer.querySelectorAll('[data-start-key]').forEach((control) => {
    const value = settings[control.dataset.startKey];
    if (control.type === 'checkbox') control.checked = Boolean(value);
    else control.value = value;
    if (control.dataset.startKey === 'wallpaperBlur') control.disabled = Boolean(library.settings.reduceEffects);
  });
  drawer.querySelectorAll('[data-start-range-output]').forEach((output) => {
    const value = settings[output.dataset.startRangeOutput];
    output.value = `${value}${output.dataset.suffix || ''}`;
    output.textContent = output.value;
  });
  drawer.querySelectorAll('[data-widget-id]').forEach((control) => {
    control.checked = settings.widgets.includes(control.dataset.widgetId);
  });
  drawer.querySelectorAll('[data-widget-size-id]').forEach((control) => {
    control.value = settings.widgetSizes?.[control.dataset.widgetSizeId] || 'm';
  });
  drawer.querySelectorAll('[data-start-theme]').forEach((control) => {
    control.value = library.settings.theme === 'dark' ? 'night'
      : library.settings.theme === 'light' ? 'daylight' : library.settings.theme;
  });
  drawer.querySelectorAll('[data-start-wallpaper]').forEach((control) => {
    control.setAttribute('aria-pressed', String(drawer.closest('#start-page').dataset.wallpaper === control.dataset.startWallpaper));
  });
}

function makeStartRange(key, label, min, max, suffix, description) {
  const wrapper = document.createElement('div');
  wrapper.className = 'start-range-control';
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = '1';
  // eslint-disable-next-line security/detect-object-injection -- Start page control key defined by the UI.
  input.value = String(startPageValues()[key]);
  input.dataset.startKey = key;
  input.setAttribute('aria-label', `${label}. ${description}`);
  const output = document.createElement('output');
  output.dataset.startRangeOutput = key;
  output.dataset.suffix = suffix;
  output.value = `${input.value}${suffix}`;
  output.textContent = output.value;
  input.addEventListener('input', () => {
    output.value = `${input.value}${suffix}`;
    output.textContent = output.value;
    applyStartPageVisualSettings({ ...startPageValues(), [key]: Number(input.value) });
  });
  input.addEventListener('change', () => {
    run(window.browser.updateStartPage({ [key]: Number(input.value) }));
  });
  wrapper.append(input, output);
  return wrapper;
}

function openCustomizeDrawer() {
  const drawer = document.querySelector('#customize-drawer');
  const backdrop = document.querySelector('.customize-backdrop');
  if (!drawer || !backdrop) return;
  drawer.inert = false;
  backdrop.inert = false;
  drawer.hidden = false;
  backdrop.hidden = false;
  document.querySelector('.start-customize-button')?.setAttribute('aria-expanded', 'true');
  drawer.querySelector('.customize-close')?.focus({ preventScroll: true });
}

function closeCustomizeDrawer() {
  const drawer = document.querySelector('#customize-drawer');
  const backdrop = document.querySelector('.customize-backdrop');
  if (!drawer || !backdrop) return;
  drawer.inert = true;
  backdrop.inert = true;
  drawer.hidden = true;
  backdrop.hidden = true;
  document.querySelector('.start-customize-button')?.setAttribute('aria-expanded', 'false');
  document.querySelector('.start-customize-button')?.focus({ preventScroll: true });
}

function updatePrivacyStats() {
  const stats = library.shieldsStats || { ads: 0, trackers: 0, custom: 0 };
  const totalBlocked = stats.ads + stats.trackers + stats.custom;
  const values = [
    totalBlocked.toLocaleString(),
    formatBytes(totalBlocked * 50 * 1024),
    formatSavedTime(totalBlocked * 100),
  ];
  internalPage.querySelectorAll('[data-privacy-stat]').forEach((element) => {
    element.textContent = values[Number(element.dataset.privacyStat)] || '';
  });
  internalPage.querySelectorAll('[data-privacy-week-chart]').forEach((chart) => renderPrivacyWeekChart(chart, stats));
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let scaled = value / 1024;
  let index = 0;
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${scaled.toFixed(scaled >= 10 || index === 0 ? 0 : 1)} ${units.at(index)}`;
}

function formatSavedTime(milliseconds) {
  if (milliseconds < 1000) return `${milliseconds} ms`;
  if (milliseconds < 60000) return `${(milliseconds / 1000).toFixed(1)} sec`;
  return `${Math.round(milliseconds / 60000)} min`;
}

function getActiveSite() {
  const tab = browserState.tabs.find((candidate) => candidate.id === browserState.activeTabId);
  try {
    const parsed = new URL(tab?.url || '');
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return { tab, host: parsed.hostname.toLowerCase(), url: parsed.href };
  } catch {
    return null;
  }
}

function renderShieldsButton() {
  const site = getActiveSite();
  const tab = site?.tab;
  const count = tab?.shieldsBlockedCount || 0;
  shieldsCount.textContent = count > 99 ? '99+' : String(count);
  shieldsCount.hidden = !tab || count === 0;
  const enabled = Boolean(tab?.shieldsActive);
  shieldsButton.classList.toggle('shields-off', !enabled);
  shieldsButton.setAttribute('aria-label', `Shields${enabled ? ' on' : ' off'}${count ? `, ${count} blocked` : ''}`);
  shieldsButton.title = enabled ? `Shields · ${count} blocked` : 'Shields off for this site';
}

function renderHistoryPage(previousQuery = '', restoreSearchFocus = false) {
  internalPage.append(
    makePageHeading('History', 'Pages you have visited on this device.'),
  );
  const actions = document.createElement('div');
  actions.className = 'page-actions';
  const search = document.createElement('input');
  search.className = 'page-search';
  search.type = 'search';
  search.value = previousQuery;
  search.placeholder = 'Search history';
  search.setAttribute('aria-label', 'Search history');
  const clear = document.createElement('button');
  clear.className = 'secondary-button';
  clear.type = 'button';
  clear.textContent = 'Clear browsing data';
  clear.addEventListener('click', () => confirmClearData());
  actions.append(search, clear);

  const list = document.createElement('section');
  list.className = 'entry-list';
  const renderEntries = () => {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const entries = library.history.filter((entry) => (
      entry.title.toLowerCase().includes(query) || entry.url.toLowerCase().includes(query)
    ));
    if (!entries.length) {
      list.append(makeEmptyState(query ? 'No matching pages.' : 'Your history is empty.'));
      return;
    }

    const groups = new Map();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    for (const entry of entries) {
      const visited = new Date(entry.visitedAt);
      const day = new Date(visited);
      day.setHours(0, 0, 0, 0);
      const groupName = day.getTime() === today.getTime() ? 'Today'
        : day.getTime() === yesterday.getTime() ? 'Yesterday'
          : day.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      if (!groups.has(groupName)) groups.set(groupName, []);
      groups.get(groupName).push({ ...entry, visitedAt: visited });
    }
    for (const [groupName, groupedEntries] of groups) {
      const group = document.createElement('section');
      group.className = 'entry-day-group';
      const heading = document.createElement('h2');
      heading.className = 'entry-group-heading';
      heading.textContent = groupName;
      group.append(heading);
      for (const entry of groupedEntries) {
      const row = document.createElement('article');
      row.className = 'entry-row';
      const open = document.createElement('button');
      open.className = 'entry-open';
      open.type = 'button';
      open.textContent = entry.title;
      open.addEventListener('click', () => run(window.browser.navigate(entry.url)));
      const details = document.createElement('p');
      details.className = 'entry-details';
      details.textContent = `${entry.url} · ${entry.visitedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
      row.append(open, details);
      group.append(row);
      }
      list.append(group);
    }
  };
  search.addEventListener('input', renderEntries);
  renderEntries();
  internalPage.append(actions, list);
  if (restoreSearchFocus) search.focus();
}

function renderBookmarksPage(previousQuery = '', restoreSearchFocus = false, selectedFolder = 'all') {
  const folderOptions = [
    ['all', 'All bookmarks'],
    ['bar', 'Bookmarks bar'],
    ['other', 'Other bookmarks'],
    ['reading', 'Reading list'],
    ['quick', 'Quick access'],
  ];
  const folderLabelMap = Object.fromEntries(folderOptions);
  let activeFolder = selectedFolder;

  internalPage.append(
    makePageHeading('Bookmarks', 'Saved pages organized by folder, ready when you are.'),
  );
  const folderTabs = document.createElement('div');
  folderTabs.className = 'bookmark-folder-tabs';
  const search = document.createElement('input');
  search.className = 'page-search';
  search.type = 'search';
  search.value = previousQuery;
  search.placeholder = 'Search bookmarks';
  search.setAttribute('aria-label', 'Search bookmarks');
  const list = document.createElement('section');
  list.className = 'entry-list';
  const renderEntries = () => {
    list.replaceChildren();
    for (const pill of folderTabs.querySelectorAll('.bookmark-folder-pill')) {
      pill.setAttribute('aria-pressed', String(pill.dataset.folder === activeFolder));
    }
    const query = search.value.trim().toLowerCase();
    const entries = library.bookmarks.filter((bookmark) => {
      const folder = bookmark.folder || 'bar';
      if (activeFolder !== 'all' && folder !== activeFolder) return false;
      return `${bookmark.title} ${bookmark.url}`.toLowerCase().includes(query);
    });
    if (!entries.length) {
      list.append(makeEmptyState(query ? 'No matching bookmarks.' : 'No bookmarks in this folder yet. Select the star beside the address bar to save a page.'));
      return;
    }
    for (const bookmark of entries) {
      const row = document.createElement('article');
      row.className = 'entry-row bookmark-row';
      const open = document.createElement('button');
      open.className = 'entry-open bookmark-row-main';
      open.type = 'button';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = bookmark.title;
      open.append(makeBookmarkIconNode(bookmark, 'bookmark-row-icon', 'bookmark-row-icon'), titleSpan);
      open.addEventListener('click', () => run(window.browser.navigate(bookmark.url)));
      const details = document.createElement('p');
      details.className = 'entry-details';
      details.textContent = bookmark.url;
      const folderSelect = makeSelect(
        folderOptions.slice(1),
        bookmark.folder || 'bar',
        (nextFolder) => window.browser.updateBookmark(bookmark.id, { folder: nextFolder }),
        `Folder for ${bookmark.title}`,
      );
      const badge = document.createElement('span');
      badge.className = 'bookmark-folder-badge';
      badge.textContent = folderLabelMap[bookmark.folder || 'bar'] || 'Bookmarks bar';
      const remove = document.createElement('button');
      remove.className = 'secondary-button remove-bookmark';
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove bookmark ${bookmark.title}`);
      remove.addEventListener('click', () => run(window.browser.removeBookmark(bookmark.id)));
      row.append(open, details, badge, folderSelect, remove);
      list.append(row);
    }
  };
  for (const [value, label] of folderOptions) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'bookmark-folder-pill';
    pill.dataset.folder = value;
    pill.setAttribute('aria-pressed', String(value === activeFolder));
    pill.textContent = label;
    pill.addEventListener('click', () => {
      activeFolder = value;
      renderEntries();
    });
    folderTabs.append(pill);
  }
  search.addEventListener('input', renderEntries);
  renderEntries();
  internalPage.append(folderTabs, search, list);
  if (restoreSearchFocus) search.focus();
}

function addSetting(title, description, control, destination = settingsDestination || internalPage) {
  const row = document.createElement('section');
  row.className = 'setting-row';
  row.dataset.settingTitle = title;
  const copy = document.createElement('div');
  const label = document.createElement(destination.classList.contains('settings-group') ? 'h3' : 'h2');
  label.textContent = title;
  const detail = document.createElement('p');
  detail.textContent = description;
  copy.append(label, detail);
  row.append(copy);
  if (control) {
    if (control.tagName === 'SELECT' && !control.hasAttribute('aria-label')) {
      control.setAttribute('aria-label', title);
    }
    row.append(control);
  }
  destination.append(row);
}

function makeSelect(options, value, onChange, label = '') {
  const select = document.createElement('select');
  select.className = 'setting-select';
  if (label) select.setAttribute('aria-label', label);
  for (const [optionValue, label] of options) {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = label;
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => run(onChange(select.value)));
  return select;
}

function makeToggle(checked, label, onChange) {
  const toggle = document.createElement('input');
  toggle.className = 'setting-toggle';
  toggle.type = 'checkbox';
  toggle.checked = checked;
  toggle.setAttribute('aria-label', label);
  toggle.addEventListener('change', () => onChange(toggle.checked));
  return toggle;
}

function confirmClearData() {
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog clear-data-dialog';
  const form = document.createElement('form');
  form.method = 'dialog';
  const heading = document.createElement('h2');
  heading.textContent = isPrivateWindow ? 'Clear this private window' : 'Clear browsing data';
  const summary = document.createElement('p');
  summary.textContent = isPrivateWindow
    ? 'Only this private window is affected. Clearing navigation history or site data also removes its audio rules. Other windows keep their data.'
    : 'The time range applies to regular visits and closed tabs. Site data and cache cover all time in regular windows. Clearing history or site data resets audio site rules in every window. Bookmarks stay.';
  const rangeLabel = document.createElement('label');
  rangeLabel.textContent = 'Time range';
  const range = document.createElement('select');
  range.className = 'setting-select';
  for (const [value, label] of [['hour', 'Last hour'], ['day', 'Last 24 hours'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['all', 'All time']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    range.append(option);
  }
  rangeLabel.append(range);
  if (isPrivateWindow) {
    range.value = 'all';
    rangeLabel.hidden = true;
  }
  const options = document.createElement('div');
  options.className = 'clear-data-options';
  const checks = [];
  for (const [key, label] of [['history', isPrivateWindow ? 'Back and Forward history' : 'Browsing history'], ['websiteData', 'Cookies and site data'], ['cache', 'Cached files and images']]) {
    const item = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.dataset.clearDataKey = key;
    item.append(checkbox, document.createTextNode(label));
    options.append(item);
    checks.push(checkbox);
  }
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const cancel = document.createElement('button');
  cancel.className = 'secondary-button';
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  const clear = document.createElement('button');
  clear.className = 'primary-button danger-button';
  clear.type = 'submit';
  clear.textContent = 'Clear data';
  actions.append(cancel, clear);
  form.append(heading, summary, rangeLabel, options, actions);
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const selected = Object.fromEntries(checks.map((checkbox) => [checkbox.dataset.clearDataKey, checkbox.checked]));
    if (!Object.values(selected).some(Boolean)) {
      showToast('Select at least one type of data to clear.');
      return;
    }
    clear.disabled = true;
    cancel.disabled = true;
    clear.textContent = 'Clearing…';
    run(window.browser.clearBrowsingData({ ...selected, timeRange: range.value }).then((cleared) => {
      if (cleared) showToast('Browsing data cleared.');
      dialog.close();
    }).catch((error) => {
      clear.disabled = false;
      cancel.disabled = false;
      clear.textContent = 'Clear data';
      showToast(error.message || 'Browsing data could not be cleared.');
    }));
  });
  dialog.showModal();
}

function showConfirmDialog({ title, message, confirmLabel, onConfirm }) {
  const returnFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog confirm-action-dialog';
  dialog.setAttribute('aria-labelledby', 'confirm-action-title');
  dialog.setAttribute('aria-describedby', 'confirm-action-detail');
  const form = document.createElement('form');
  form.method = 'dialog';
  const heading = document.createElement('h2');
  heading.id = 'confirm-action-title';
  heading.textContent = title;
  const detail = document.createElement('p');
  detail.id = 'confirm-action-detail';
  detail.textContent = message;
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const cancel = document.createElement('button');
  cancel.className = 'secondary-button';
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.autofocus = true;
  cancel.addEventListener('click', () => dialog.close());
  const confirm = document.createElement('button');
  confirm.className = 'primary-button danger-button';
  confirm.type = 'submit';
  confirm.textContent = confirmLabel;
  actions.append(cancel, confirm);
  form.append(heading, detail, actions);
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (returnFocus?.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
  }, { once: true });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    dialog.close();
    onConfirm();
  });
  dialog.showModal();
}

function saveSetting(patch) {
  return window.browser.updateSettings(patch).then((settings) => {
    showToast('Saved');
    return settings;
  });
}

function createSettingsSection(nav, content, id, title, description) {
  const section = document.createElement('section');
  section.className = 'settings-section';
  section.id = `settings-section-${id}`;
  const header = document.createElement('header');
  header.className = 'settings-section-header';
  const icon = makeIcon(Object.getOwnPropertyDescriptor(SETTINGS_SECTION_ICONS, id)?.value);
  const copy = document.createElement('div');
  const heading = document.createElement('h2');
  heading.id = `${section.id}-title`;
  heading.textContent = title;
  const detail = document.createElement('p');
  detail.className = 'settings-section-description';
  detail.textContent = description;
  copy.append(heading, detail);
  header.append(icon, copy);
  const group = document.createElement('div');
  group.className = 'settings-group';
  section.setAttribute('aria-labelledby', heading.id);
  section.append(header, group);
  content.append(section);
  const navButton = document.createElement('button');
  navButton.className = 'settings-nav-link';
  navButton.type = 'button';
  const navIcon = makeIcon(Object.getOwnPropertyDescriptor(SETTINGS_SECTION_ICONS, id)?.value);
  navIcon.classList.add('settings-nav-icon');
  const label = document.createElement('span');
  label.textContent = title;
  navButton.append(navIcon, label);
  navButton.setAttribute('aria-controls', section.id);
  navButton.setAttribute('aria-current', 'false');
  navButton.tabIndex = nav.querySelector('.settings-nav-link') ? -1 : 0;
  navButton.addEventListener('click', () => {
    setSettingsNavActive(nav, navButton);
    section.scrollIntoView({ behavior: 'instant', block: 'start', container: 'nearest' });
  });
  navButton.addEventListener('keydown', (event) => {
    const buttons = [...nav.querySelectorAll('.settings-nav-link:not([hidden])')];
    const index = buttons.indexOf(navButton);
    let nextIndex;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = Math.min(buttons.length - 1, index + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = Math.max(0, index - 1);
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = buttons.length - 1;
    else return;
    event.preventDefault();
    buttons.at(nextIndex)?.focus({ preventScroll: true });
    buttons.at(nextIndex)?.click();
  });
  nav.append(navButton);
  return group;
}

function setSettingsNavActive(nav, activeButton) {
  nav.querySelectorAll('.settings-nav-link').forEach((button) => {
    const active = button === activeButton;
    button.setAttribute('aria-current', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  activeButton?.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest', container: 'nearest' });
}

function setHighlightedText(element, source, terms) {
  element.replaceChildren();
  if (!terms.length) {
    element.textContent = source;
    return;
  }
  const lower = source.toLowerCase();
  const needles = terms.map(term => term.toLowerCase()).filter(Boolean);
  let cursor = 0;
  while (cursor < source.length) {
    let index = -1;
    let length = 0;
    for (const term of needles) {
      const found = lower.indexOf(term, cursor);
      if (found >= 0 && (index < 0 || found < index)) {
        index = found;
        length = term.length;
      }
    }
    if (index < 0) break;
    if (index > cursor) element.append(document.createTextNode(source.slice(cursor, index)));
    const highlight = document.createElement('mark');
    highlight.textContent = source.slice(index, index + length);
    element.append(highlight);
    cursor = index + length;
  }
  element.append(document.createTextNode(source.slice(cursor)));
}

function filterSettings(terms, content, nav) {
  const matchesTerms = (text) => terms.every((term) => text.toLowerCase().includes(term));
  let matches = 0;
  for (const section of content.querySelectorAll('.settings-section')) {
    const category = section.querySelector('h2').textContent;
    const group = section.querySelector('.settings-group');
    const rows = group.querySelectorAll(':scope > .setting-row');
    let sectionMatches = 0;
    for (const row of rows) {
      row.hidden = !matchesTerms(`${category} ${row.textContent}`);
      if (!row.hidden) {
        sectionMatches += 1;
        setHighlightedText(row.querySelector('h3'), row.dataset.settingTitle, terms);
      }
    }
    // Sound mounts a complete editor with its own labels and no standard setting rows.
    if (!rows.length && matchesTerms(`${category} ${group.textContent}`)) sectionMatches = 1;
    section.hidden = sectionMatches === 0;
    const navButton = nav.querySelector(`[aria-controls="${section.id}"]`);
    if (navButton) navButton.hidden = section.hidden;
    matches += sectionMatches;
  }
  const current = nav.querySelector('.settings-nav-link[aria-current="true"]');
  if (!current || current.hidden) {
    const firstVisible = nav.querySelector('.settings-nav-link:not([hidden])');
    setSettingsNavActive(nav, firstVisible);
  }
  return matches;
}

function renderSettingsPage() {
  settingsPageEvents = new window.AbortController();
  const shell = document.createElement('div');
  shell.className = 'settings-shell';
  const header = document.createElement('header');
  header.className = 'settings-header';
  const heading = document.createElement('h1');
  heading.textContent = 'Settings';
  const searchBox = document.createElement('div');
  searchBox.className = 'settings-search-box';
  const sidebar = document.createElement('aside');
  sidebar.className = 'settings-sidebar';
  const search = document.createElement('input');
  search.className = 'settings-search';
  search.type = 'search';
  search.placeholder = 'Search settings';
  search.maxLength = 120;
  search.autocomplete = 'off';
  search.setAttribute('aria-label', 'Search all settings');
  const clearSearch = document.createElement('button');
  clearSearch.type = 'button';
  clearSearch.className = 'settings-search-clear';
  clearSearch.setAttribute('aria-label', 'Clear settings search');
  clearSearch.append(makeIcon('close'));
  clearSearch.hidden = true;
  searchBox.append(makeIcon('search'), search, clearSearch);
  header.append(heading, searchBox);
  const nav = document.createElement('nav');
  nav.className = 'settings-nav';
  nav.setAttribute('aria-label', 'Settings sections');
  sidebar.append(nav);
  const content = document.createElement('div');
  content.className = 'settings-content';
  const searchStatus = document.createElement('p');
  searchStatus.className = 'settings-search-status';
  searchStatus.setAttribute('role', 'status');
  searchStatus.hidden = true;
  const noResults = makeEmptyState('No matching settings. Try a shorter search.');
  noResults.classList.add('settings-no-results');
  noResults.setAttribute('role', 'status');
  noResults.hidden = true;
  content.append(searchStatus, noResults);
  shell.append(header, sidebar, content);
  internalPage.append(shell);
  const previousDestination = settingsDestination;

  const section = (id, title, description) => {
    settingsDestination = createSettingsSection(nav, content, id, title, description);
    return settingsDestination;
  };
  const toggleSetting = (key, label, checked, description) => {
    const control = makeToggle(checked, label, (value) => run(saveSetting({ [key]: value })));
    control.dataset.settingKey = key;
    addSetting(label, description, control);
    return control;
  };
  const buttonSetting = (title, description, label, action, className = 'secondary-button') => {
    const button = document.createElement('button');
    button.className = className;
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    addSetting(title, description, button);
    return button;
  };

  section('get-started', 'Get started', 'Profile basics and local browser data import.');
  const profileName = document.createElement('input');
  profileName.className = 'profile-name-input';
  profileName.type = 'text';
  profileName.maxLength = 40;
  profileName.value = library.settings.profileName;
  profileName.setAttribute('aria-label', 'Profile name');
  profileName.dataset.settingKey = 'profileName';
  profileName.addEventListener('change', () => run(saveSetting({ profileName: profileName.value })));
  addSetting('Profile name', 'A local label for this browser profile.', profileName);
  buttonSetting(
    'Import bookmarks',
    'Import exported HTML bookmarks from Chrome, Edge, Firefox, or Safari, or a Chromium Bookmarks JSON file. History and passwords are not imported.',
    'Choose bookmarks file…',
    () => run(window.browser.importBookmarks().then((count) => showToast(count ? `Imported ${count} bookmarks.` : 'No new bookmarks imported.'))),
  );
  if (!isPrivateWindow) {
    const transfer = document.createElement('div');
    transfer.className = 'page-actions link-transfer';
    const phrase = document.createElement('input');
    phrase.type = 'password';
    phrase.autocomplete = 'new-password';
    phrase.placeholder = 'Passphrase (8+ characters)';
    phrase.setAttribute('aria-label', 'Bookmark transfer passphrase');
    phrase.maxLength = 1024;
    transfer.append(phrase);
    for (const mode of ['export', 'import']) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'secondary-button';
      action.textContent = mode === 'export' ? 'Export encrypted file' : 'Merge from file';
      action.addEventListener('click', () => {
        if (phrase.value.length < 8) {
          phrase.focus();
          return showToast('Enter a passphrase with at least 8 characters.');
        }
        const operation = window.browser.transferLinks(mode, phrase.value);
        phrase.value = '';
        run(operation.then(count => {
          if (count !== null) showToast((mode === 'export' ? 'Exported ' : 'Added ') + count + ' bookmarks.');
        }));
      });
      transfer.append(action);
    }
    const syncStatus = document.createElement('span');
    syncStatus.setAttribute('role', 'status');
    const checkSync = mode => {
      if (mode === 'sync' && phrase.value.length < 8) return phrase.focus();
      const request = window.browser.transferLinks(mode, mode === 'sync' ? phrase.value : '');
      if (mode !== 'status') phrase.value = '';
      run(request.then(status => { syncStatus.textContent = 'Sync · ' + status; }));
    };
    for (const mode of ['sync', 'stop']) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'secondary-button';
      action.textContent = mode === 'sync' ? 'Sync shared folder' : 'Stop sync';
      action.onclick = () => checkSync(mode);
      transfer.append(action);
    }
    transfer.append(syncStatus);
    checkSync('status');
    addSetting('Transfer bookmarks', 'Sync all titles and links every 30 seconds until quit. Choose the same dedicated synced folder and passphrase on each device. Additions only. Deleted links can return on reconnect.', transfer);
  }
  const startupBehavior = makeSelect(
    [['home', 'Open start page'], ['continue', 'Continue where you left off']],
    library.settings.startupBehavior,
    (value) => saveSetting({ startupBehavior: value }),
  );
  startupBehavior.dataset.settingKey = 'startupBehavior';
  addSetting('Startup behavior', 'Open the start page or restore up to 20 tabs. The active tab and pinned tabs take priority.', startupBehavior);

  section('appearance', 'Appearance', 'Set the browser frame and start page look.');
  const themePicker = document.createElement('div');
  themePicker.className = 'theme-picker';
  themePicker.dataset.settingKey = 'theme';
  themePicker.setAttribute('role', 'group');
  themePicker.setAttribute('aria-label', 'Color theme');
  const selectedTheme = library.settings.theme === 'light' ? 'daylight' : library.settings.theme === 'dark' ? 'night' : library.settings.theme;
  const themes = [
    ['system', 'System', 'Follow system appearance'],
    ['daylight', 'Daylight', 'A clear light palette'],
    ['night', 'Dino Night', 'A calm violet night palette'],
    ['aurora', 'Aurora', 'Teal and indigo'],
    ['ember', 'Ember', 'Warm coral and gold'],
    ['green', 'Dino Green', 'Fresh green accents'],
    ['high-contrast', 'High contrast', 'Strong black and white contrast'],
  ];
  for (const [value, label, description] of themes) {
    const button = document.createElement('button');
    button.className = `theme-card theme-card-${value}`;
    button.type = 'button';
    button.dataset.themeOption = value;
    button.setAttribute('aria-pressed', String(selectedTheme === value));
    button.setAttribute('aria-label', `${label}. ${description}`);
    const preview = document.createElement('span');
    preview.className = `theme-preview${value === 'system' ? ' theme-preview-system' : ` palette-${value === 'high-contrast' ? 'night' : value}`}`;
    preview.setAttribute('aria-hidden', 'true');
    const miniTabs = document.createElement('span');
    miniTabs.className = 'theme-preview-tabs';
    const miniToolbar = document.createElement('span');
    miniToolbar.className = 'theme-preview-toolbar';
    const miniPage = document.createElement('span');
    miniPage.className = 'theme-preview-page';
    const miniAccent = document.createElement('span');
    miniAccent.className = 'theme-preview-accent';
    miniPage.append(miniAccent);
    preview.append(miniTabs, miniToolbar, miniPage);
    const text = document.createElement('span');
    text.className = 'theme-card-label';
    text.textContent = label;
    button.append(preview, text);
    button.addEventListener('click', () => {
      run(saveSetting({ theme: value }));
    });
    themePicker.append(button);
  }
  addSetting('Color theme', 'Preview and apply a palette. System follows your device’s light or dark mode.', themePicker);
  const density = makeSelect(
    [['comfortable', 'Comfortable'], ['compact', 'Compact']],
    library.settings.density,
    (value) => saveSetting({ density: value }),
  );
  density.dataset.settingKey = 'density';
  addSetting('Density', 'Choose a roomier toolbar or a compact browser frame.', density);
  const accentControl = document.createElement('div');
  accentControl.className = 'accent-control';
  const swatches = document.createElement('div');
  swatches.className = 'accent-swatches';
  for (const accent of ['#496fe8', '#6750a4', '#008577', '#c04b72', '#b26a00']) {
    const swatch = document.createElement('button');
    swatch.className = 'accent-swatch';
    swatch.type = 'button';
    swatch.style.setProperty('--swatch-color', accent);
    swatch.dataset.accentValue = accent;
    swatch.setAttribute('aria-label', `Set accent color ${accent}`);
    swatch.setAttribute('aria-pressed', String(library.settings.accentMode === 'custom' && library.settings.accent.toLowerCase() === accent));
    swatch.addEventListener('click', () => run(saveSetting({ accent, accentMode: 'custom' })));
    swatches.append(swatch);
  }
  const accentHex = document.createElement('input');
  accentHex.className = 'accent-hex';
  accentHex.type = 'text';
  accentHex.value = library.settings.accent;
  accentHex.maxLength = 7;
  accentHex.autocomplete = 'off';
  accentHex.spellcheck = false;
  accentHex.setAttribute('aria-label', 'Custom accent color in hexadecimal');
  accentHex.dataset.settingKey = 'accent';
  accentHex.addEventListener('change', () => {
    if (!/^#[0-9a-fA-F]{6}$/.test(accentHex.value)) {
      accentHex.setAttribute('aria-invalid', 'true');
      accentHex.value = library.settings.accent;
      showToast('Enter a color in #RRGGBB format.');
      return;
    }
    accentHex.removeAttribute('aria-invalid');
    run(saveSetting({ accent: accentHex.value, accentMode: 'custom' }));
  });
  const paletteAccent = document.createElement('button');
  paletteAccent.className = 'secondary-button theme-accent-reset';
  paletteAccent.type = 'button';
  paletteAccent.textContent = 'Use theme accent';
  paletteAccent.dataset.accentModeOption = 'theme';
  paletteAccent.setAttribute('aria-pressed', String(library.settings.accentMode === 'theme'));
  paletteAccent.addEventListener('click', () => run(saveSetting({ accentMode: 'theme' })));
  const wallpaperAccent = document.createElement('button');
  wallpaperAccent.className = 'secondary-button theme-accent-reset';
  wallpaperAccent.type = 'button';
  wallpaperAccent.textContent = 'Use wallpaper color';
  wallpaperAccent.dataset.accentModeOption = 'wallpaper';
  wallpaperAccent.setAttribute('aria-pressed', String(library.settings.accentMode === 'wallpaper'));
  wallpaperAccent.addEventListener('click', () => run(setWallpaperAccentMode()));
  accentControl.append(swatches, accentHex, paletteAccent, wallpaperAccent);
  addSetting('Accent color', 'Choose a custom accent, use the theme default, or sample your local wallpaper.', accentControl);
  if (isMac) {
    addSetting('Liquid Glass', 'Adjust translucency on the toolbar, start page and Settings. Reduce effects and high contrast override glass.',
      makeSelect([['clear', 'Clear'], ['balanced', 'Balanced'], ['solid', 'Solid']], library.settings.macGlass || 'balanced',
        macGlass => window.browser.updateSettings({ macGlass }), 'Liquid Glass'));
  }
  toggleSetting('ambient', 'Ambient glow', library.settings.ambient, 'Show a soft animated color glow around the toolbar.');
  toggleSetting('adaptiveTheme', 'Adaptive website colors', library.settings.adaptiveTheme !== false, 'Blend the tab bar and toolbar smoothly with the active website theme color.');
  toggleSetting('reduceEffects', 'Reduce effects', library.settings.reduceEffects, 'Turn off blur, glow, and heavy shadows.');
  const roundness = makeSelect(
    [['sharp', 'Sharp'], ['default', 'Default'], ['round', 'Round']],
    library.settings.roundness,
    (value) => saveSetting({ roundness: value }),
  );
  roundness.dataset.settingKey = 'roundness';
  addSetting('Corner roundness', 'Adjust the shape of controls and cards.', roundness);
  toggleSetting('showBookmarksBar', 'Bookmarks bar', library.settings.showBookmarksBar, 'Show or hide the bookmarks bar below the toolbar.');
  buttonSetting('Start page', 'Choose wallpaper, shortcuts, and local widgets.', 'Open start page', () => run(window.browser.openInternal('home')));

  section('gestures', 'Gestures', 'Set up touchpad swipes and horizontal mouse navigation.');
  toggleSetting('swipeNavigationEnabled', 'Two-finger swipe to go back/forward', library.settings.swipeNavigationEnabled !== false, 'Use two-finger horizontal trackpad swipes to navigate Back and Forward.');
  toggleSetting('swipeLegacyLineScroll', 'Legacy touchpad compatibility', library.settings.swipeLegacyLineScroll === true, 'Accept a continuous swipe from older drivers that send line-based scroll.');
  toggleSetting('swipeMouseWheelNavigation', 'Horizontal mouse wheel', library.settings.swipeMouseWheelNavigation === true, 'Let a horizontal wheel step go Back or Forward. Dedicated mouse buttons work with this setting off.');
  const sensitivitySelect = makeSelect(
    [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']],
    library.settings.swipeSensitivity || 'normal',
    (swipeSensitivity) => saveSetting({ swipeSensitivity }),
    'Swipe sensitivity',
  );
  sensitivitySelect.dataset.settingKey = 'swipeSensitivity';
  addSetting('Swipe sensitivity', 'Adjust horizontal travel and axis lock thresholds for trackpad swipes.', sensitivitySelect);
  toggleSetting('swipeShowPreview', 'Show page preview while swiping', library.settings.swipeShowPreview !== false, 'Display cached in-memory page previews behind the active page during a swipe gesture.');
  toggleSetting('animateHistoryNavigation', 'Animate back/forward from buttons and keys', library.settings.animateHistoryNavigation !== false, 'Play a quick transition when navigating history via toolbar buttons or keyboard shortcuts.');
  addSetting('Swipe direction', 'Swipe right to go back, swipe left to go forward. Independent of OS natural scrolling.');
  buttonSetting('Gesture setup', 'Try four swipes and review the suggested sensitivity and compatibility settings.', 'Set up gestures…', () => openGestureTestDialog());

  const soundSettings = section('sound', 'Sound', 'Equalizer, playback, and output preferences.');
  window.DinoSoundUi?.mountSettings(soundSettings);

  section('privacy', 'Privacy and security', 'Control local data and Shields.');
  buttonSetting('Shields', 'Manage request blocking, exceptions, and local counters.', 'Open Shields settings', () => run(window.browser.openInternal('shields')));
  addSetting('Website data', 'Website cookies and storage are temporary for this browser session unless extensions are enabled. Passwords are not saved.');
  const cookiePolicySelect = makeSelect(
    [
      ['block_third_party', 'Block third-party cookies (recommended)'],
      ['block_all', 'Block all cookies'],
      ['allow', 'Allow all cookies'],
    ],
    library.settings.cookiePolicy || 'block_third_party',
    (cookiePolicy) => saveSetting({ cookiePolicy }),
    'Cookie blocking policy',
  );
  cookiePolicySelect.dataset.settingKey = 'cookiePolicy';
  addSetting('Cookies and site data', 'Control first-party and cross-site Cookie / Set-Cookie headers when Shields are on.', cookiePolicySelect);
  toggleSetting('forgetSitesOnClose', 'Forget sites when closed', Boolean(library.settings.forgetSitesOnClose), 'Clear cookies and site storage about 2 seconds after the last tab for a site closes or navigates away.');
  const referrerSelect = makeSelect(
    [
      ['trim_cross_origin', 'Trim cross-origin referrers to origin (recommended)'],
      ['strict', 'Strip cross-origin referrers completely'],
      ['default', 'Browser default'],
    ],
    library.settings.referrerPolicy || 'trim_cross_origin',
    (referrerPolicy) => saveSetting({ referrerPolicy }),
    'Cross-origin referrer policy',
  );
  referrerSelect.dataset.settingKey = 'referrerPolicy';
  addSetting('Referrer policy', 'Prevent full URL paths from leaking across websites.', referrerSelect);
  toggleSetting('gpcEnabled', 'Global Privacy Control (Sec-GPC)', library.settings.gpcEnabled !== false, 'Send Sec-GPC: 1 and set navigator.globalPrivacyControl = true.');
  toggleSetting('dntEnabled', 'Send Do Not Track (DNT: 1)', Boolean(library.settings.dntEnabled), 'Off by default. Sends DNT: 1 header and sets navigator.doNotTrack = "1".');
  const webrtcSelect = makeSelect(
    [
      ['default_public_interface_only', 'Public interface only (recommended)'],
      ['disable_non_proxied_udp', 'Disable non-proxied UDP'],
      ['default', 'Default'],
    ],
    library.settings.webrtcPolicy || 'default_public_interface_only',
    (webrtcPolicy) => saveSetting({ webrtcPolicy }),
    'WebRTC IP handling policy',
  );
  webrtcSelect.dataset.settingKey = 'webrtcPolicy';
  addSetting('WebRTC IP protection', 'Control how peer-to-peer WebRTC connections expose network interfaces.', webrtcSelect);
  const dnsModeSelect = makeSelect(
    [
      ['automatic', 'Automatic (OS / opportunistic DoH)'],
      ['secure', 'Secure (DoH required)'],
      ['off', 'Off (OS DNS only)'],
    ],
    library.settings.dnsMode || 'automatic',
    (dnsMode) => saveSetting({ dnsMode }),
    'Secure DNS mode',
  );
  dnsModeSelect.dataset.settingKey = 'dnsMode';
  addSetting('Secure DNS (DoH)', 'Encrypt DNS lookups with DNS-over-HTTPS when enabled.', dnsModeSelect);
  const dnsProviderSelect = makeSelect(
    [
      ['cloudflare', 'Cloudflare (cloudflare-dns.com)'],
      ['quad9', 'Quad9 (dns.quad9.net)'],
      ['custom', 'Custom HTTPS DoH template'],
    ],
    library.settings.dnsProvider || 'cloudflare',
    (dnsProvider) => saveSetting({ dnsProvider }),
    'Secure DNS provider',
  );
  dnsProviderSelect.dataset.settingKey = 'dnsProvider';
  addSetting('DNS provider', 'Used when Secure DNS mode is Automatic or Secure.', dnsProviderSelect);
function openSiteDataDialog() {
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog clear-data-dialog';
  const body = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'Cookies and site data';
  const summary = document.createElement('p');
  summary.textContent = 'Active origins and cookies held in your current browser session.';
  const list = document.createElement('div');
  list.className = 'entry-list site-data-list';
  list.textContent = 'Loading stored site data…';
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const close = document.createElement('button');
  close.className = 'primary-button';
  close.type = 'button';
  close.textContent = 'Done';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  body.append(heading, summary, list, actions);
  dialog.append(body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });

  const loadRows = () => {
    void window.browser.listSiteData().then((entries) => {
      list.replaceChildren();
      if (!entries || !entries.length) {
        list.append(makeEmptyState('No cookies or tracked site origins stored in this session.'));
        return;
      }
      for (const entry of entries) {
        const row = document.createElement('article');
        row.className = 'entry-row shields-exception-row';
        const info = document.createElement('span');
        info.textContent = `${entry.siteKey} · ${entry.cookieCount} cookie(s)`;
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'secondary-button';
        clr.textContent = 'Clear';
        clr.addEventListener('click', () => {
          void window.browser.clearSiteData(entry.siteKey).then(() => {
            showToast(`Cleared cookies and storage for ${entry.siteKey}`);
            loadRows();
          });
        });
        row.append(info, clr);
        list.append(row);
      }
    }).catch(() => {
      list.textContent = 'Unable to inspect site data.';
    });
  };
  loadRows();
  dialog.showModal();
}

  toggleSetting('autoUpdateApp', 'Check for updates automatically', library.settings.autoUpdateApp !== false, 'In installed builds, checks and downloads updates in the background at startup and every hour.');
  buttonSetting('Clear browsing data', 'Remove saved history, cookies, website storage, and cache.', 'Clear browsing data…', () => confirmClearData(), 'danger-button');
  buttonSetting('Manage cookies and site data', 'Inspect stored cookies by site and clear individual domains.', 'Manage site data…', () => openSiteDataDialog());
  toggleSetting('clearHistoryOnExit', 'Clear browsing history on exit', Boolean(library.settings.clearHistoryOnExit), 'Removes visits and Back and Forward history on quit. Restored tabs keep only their current page. Choose the start page and unpin or ungroup tabs to skip restoring them.');
  toggleSetting('clearCookiesOnExit', 'Clear cookies and site data on exit', Boolean(library.settings.clearCookiesOnExit), 'Clears session cookies and site storage on exit (useful when extensions enable persistence).');
  toggleSetting('clearCacheOnExit', 'Clear cached files on exit', Boolean(library.settings.clearCacheOnExit), 'Removes HTTP cache files when Dino Browser closes.');
  toggleSetting('persistentHttpCache', 'Keep HTTP & script cache across restarts', Boolean(library.settings.persistentHttpCache), 'Stores HTTP and compiled JS caches on disk (requires restart) for faster repeat page loads while keeping cookies, Service Workers, and site storage temporary in memory unless extensions are enabled.');
  toggleSetting('speculativePreconnect', 'Allow network prediction & preconnect', Boolean(library.settings.speculativePreconnect), 'Enables Chromium network prediction (requires restart) and opens sockets early to page asset hosts during navigation, trading minimal speculative network metadata for ~70–95 ms faster TTFB.');
  addSetting('Site permissions and certificates', 'Dino denies sensitive permissions by default. You can see denied requests in the Shields menu.');
  const malwareToggle = toggleSetting('malwareProtection', 'Malware host blocking', library.settings.malwareProtection !== false, 'Checking malware list status…');
  const malwareDetail = malwareToggle.closest('.setting-row').querySelector('p');
  window.browser.getListsStatus().then((status) => {
    malwareDetail.textContent = describeMalwareList(status?.malware);
  }).catch(() => { malwareDetail.textContent = 'Malware list status unavailable.'; });
  toggleSetting('blockAutoplay', 'Block automatic media playback', library.settings.blockAutoplay !== false, 'Requires a user gesture before audio or video plays automatically (applies to newly opened tabs).');

  section('search-engine', 'Search engine', 'Choose the engine used for searches from the address bar and start page.');
  const searchEngine = makeSelect(
    [['google', 'Google'], ['bing', 'Bing'], ['duckduckgo', 'DuckDuckGo']],
    library.settings.searchEngine,
    (value) => saveSetting({ searchEngine: value }),
  );
  searchEngine.dataset.settingKey = 'searchEngine';
  addSetting('Default search engine', 'Used when you enter words instead of a website address.', searchEngine);

  section('extensions', 'Extensions', 'Manage experimental local unpacked extensions.');
  buttonSetting('Extensions manager', 'Load unpacked folders and review extension permissions. Electron supports only a subset of Chrome extension APIs.', 'Manage extensions', () => run(window.browser.openInternal('extensions')));

  section('downloads', 'Downloads', 'Choose where files save and manage active downloads.');
  const downloadLocationControls = document.createElement('div');
  downloadLocationControls.className = 'download-folder-controls';
  downloadFolderLine = document.createElement('span');
  downloadFolderLine.className = 'download-folder-path';
  const chooseDownloadFolder = document.createElement('button');
  chooseDownloadFolder.className = 'secondary-button';
  chooseDownloadFolder.type = 'button';
  chooseDownloadFolder.textContent = 'Choose folder…';
  chooseDownloadFolder.addEventListener('click', () => {
    run(window.browser.pickDownloadFolder().then((chosen) => {
      if (chosen) showToast('Download folder updated.');
    }));
  });
  resetDownloadFolderButton = document.createElement('button');
  resetDownloadFolderButton.className = 'secondary-button';
  resetDownloadFolderButton.type = 'button';
  resetDownloadFolderButton.textContent = 'Reset';
  resetDownloadFolderButton.addEventListener('click', () => run(saveSetting({ downloadPath: null })));
  downloadLocationControls.append(downloadFolderLine, chooseDownloadFolder, resetDownloadFolderButton);
  addSetting('Download location', 'Where downloaded files are saved when prompts are turned off.', downloadLocationControls);
  syncDownloadFolderSetting();
  window.browser.getDownloads().then((payload) => {
    downloadsPayload = payload;
    syncDownloadFolderSetting();
  }).catch(() => {});
  toggleSetting(
    'askDownloadLocation',
    'Ask where to save each file before downloading',
    Boolean(library.settings.askDownloadLocation),
    'Show a Save As dialog before starting each download.',
  );
  buttonSetting(
    'Downloads manager',
    isMac ? 'View active, completed, and interrupted downloads (⌘J).' : 'View active, completed, and interrupted downloads (Ctrl+J).',
    'Open downloads',
    () => run(window.browser.openInternal('downloads')),
  );

  section('accessibility', 'Accessibility', 'Motion and keyboard visibility.');
  toggleSetting('reduceMotion', 'Reduce motion', library.settings.reduceMotion, 'Reduce browser animation. Your system’s reduced motion preference also applies.');
  toggleSetting('highContrast', 'High contrast', library.settings.highContrast, 'Use strong text and control contrast for the browser interface.');
  section('reset', 'Reset settings', 'Restore the original browser preferences.');
  buttonSetting('Restore default settings', 'Reset appearance, search, profile label, and Shields preferences. Bookmarks and start-page data stay.', 'Reset settings', () => {
    showConfirmDialog({
      title: 'Restore default settings?',
      message: 'Appearance, search, profile label, and Shields preferences will reset. Your bookmarks and start-page data will stay.',
      confirmLabel: 'Restore defaults',
      onConfirm: () => run(window.browser.resetSettings().then(() => showToast('Settings reset.'))),
    });
  }, 'danger-button');

  section('about', 'About', 'Version and open-source components.');
  const about = document.createElement('p');
  about.className = 'about-version';
  about.textContent = 'Loading version information…';
  settingsDestination.append(about);
  window.browser.getAbout().then((info) => {
    about.textContent = `Dino Browser ${info.version} · Electron ${info.electron} · Chromium ${info.chromium}`;
  }).catch(() => {
    about.textContent = 'Version information is not available.';
  });
  const updateControls = document.createElement('div');
  updateControls.className = 'update-controls';
  updateStatusLine = document.createElement('p');
  updateStatusLine.className = 'update-status';
  updateStatusLine.setAttribute('role', 'status');
  checkUpdateButton = document.createElement('button');
  checkUpdateButton.className = 'secondary-button';
  checkUpdateButton.type = 'button';
  checkUpdateButton.textContent = 'Check for updates';
  checkUpdateButton.addEventListener('click', () => {
    checkUpdateButton.disabled = true;
    updateStatusLine.textContent = 'Checking for updates…';
    run(window.browser.checkForUpdates().then(renderUpdateStatus).catch(error => {
      renderUpdateStatus({ state: 'error' });
      throw error;
    }));
  });
  restartUpdateButton = document.createElement('button');
  restartUpdateButton.className = 'primary-button';
  restartUpdateButton.type = 'button';
  restartUpdateButton.textContent = 'Restart to update';
  restartUpdateButton.hidden = true;
  restartUpdateButton.addEventListener('click', () => {
    restartUpdateButton.disabled = true;
    const button = restartUpdateButton;
    run(window.browser.installUpdate().then((result) => {
      if (button !== restartUpdateButton) return;
      if (result === 'opened') {
        restartUpdateButton.disabled = false;
        return;
      }
      updateStatusLine.textContent = 'Saving your session before restarting…';
    }).catch((error) => {
      if (button === restartUpdateButton) button.disabled = false;
      throw error;
    }));
  });
  updateControls.append(updateStatusLine, checkUpdateButton, restartUpdateButton);
  addSetting(
    'Updates',
    isMac ? 'Dino checks GitHub for Apple Silicon previews. Ad hoc builds require manual installation. Keep Gatekeeper enabled.'
      : 'Dino Browser downloads updates while you browse and installs them in the background when you restart or close it.',
    updateControls,
  );
  window.browser.getUpdateStatus().then(renderUpdateStatus).catch(() => {});
  addSetting('Open-source credits', 'Built with Electron and Chromium. See the Electron and Chromium license notices in the installed application.');

  settingsDestination = previousDestination;
  const firstNav = nav.querySelector('.settings-nav-link');
  if (firstNav) setSettingsNavActive(nav, firstNav);

  const syncActiveSectionFromScroll = () => {
    if (!nav.isConnected) return;
    const visibleSections = [...content.querySelectorAll('.settings-section:not([hidden])')];
    if (!visibleSections.length) return;
    const threshold = internalPage.getBoundingClientRect().top
      + Number.parseFloat(window.getComputedStyle(internalPage).scrollPaddingTop) + 24;
    let activeSection = visibleSections[0];
    for (const candidate of visibleSections) {
      if (candidate.getBoundingClientRect().top > threshold) break;
      activeSection = candidate;
    }
    const targetButton = nav.querySelector(`[aria-controls="${activeSection.id}"]`);
    if (targetButton && targetButton.getAttribute('aria-current') !== 'true') {
      setSettingsNavActive(nav, targetButton);
    }
  };

  let settingsScrollRaf = false;
  const onSettingsScroll = () => {
    if (settingsScrollRaf) return;
    settingsScrollRaf = true;
    requestAnimationFrame(() => {
      settingsScrollRaf = false;
      syncActiveSectionFromScroll();
    });
  };
  const scrollOptions = { passive: true, signal: settingsPageEvents.signal };
  internalPage.addEventListener('scroll', onSettingsScroll, scrollOptions);

  let searching = false;
  let scrollBeforeSearch = 0;
  const refreshSearch = () => {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const wasSearching = searching;
    searching = terms.length > 0;
    if (!wasSearching && searching) scrollBeforeSearch = internalPage.scrollTop;
    const matches = filterSettings(terms, content, nav);
    clearSearch.hidden = !search.value;
    sidebar.hidden = matches === 0;
    searchStatus.hidden = !searching || matches === 0;
    searchStatus.textContent = matches === 1 ? '1 result' : `${matches} results`;
    noResults.hidden = matches > 0;
    if (searching || wasSearching) internalPage.scrollTop = searching ? 0 : scrollBeforeSearch;
    syncActiveSectionFromScroll();
  };
  search.addEventListener('input', refreshSearch);
  const clear = () => {
    search.value = '';
    search.focus({ preventScroll: true });
    refreshSearch();
  };
  clearSearch.addEventListener('click', clear);
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value) return;
    event.preventDefault();
    event.stopPropagation();
    clear();
  });
}

function describeMalwareList(status) {
  if (!status) return 'Malware list status unavailable.';
  if (!status.enabled) return 'Malware host blocking is off.';
  if (!status.hostCount) return 'No active malware list. Import a host file in Shields or update an enabled list through your HTTPS mirror.';
  return `Checking sites locally against ${status.hostCount.toLocaleString()} malware ${status.hostCount === 1 ? 'hostname' : 'hostnames'}.`;
}

function securityTools() {
  const section = document.createElement('details');
  section.className = 'security-checkup';
  const title = document.createElement('summary');
  title.textContent = 'Security checkup';
  section.append(title);
  const info = document.createElement('div');
  const load = async (action = 'status') => {
    const status = await window.browser.security(action);
    const settings = library.settings;
    const report = [];
    const line = text => {
      const row = document.createElement('p');
      row.textContent = text;
      report.push(row);
    };
    line('Chromium ' + status.engine + ' · ' + (settings.malwareProtection === false ? 'Malware checks off' : status.hosts.toLocaleString() + ' offline threat domains'));
    if (!settings.shieldsEnabled || settings.shieldsMode === 'off') line('Turn on Shields to filter trackers.');
    if (settings.httpsFirst === false) line('Enable HTTPS first to prefer encrypted connections.');
    if (settings.fingerprintProtection === 'off') line('Fingerprint protection is off.');
    if (settings.cookiePolicy === 'allow') line('Third-party cookies are allowed.');
    line('Recent site permissions · this session only');
    for (const item of status.permissionEvents) {
      line(item.host + ' · ' + item.permission + (item.allowed ? ' · Allowed once' : ' · Blocked'));
    }
    if (!status.permissionEvents.length) line('No permission requests recorded.');
    info.replaceChildren(...report);
  };
  section.ontoggle = () => { if (section.open) run(load()); };
  const actions = document.createElement('div');
  actions.className = 'download-folder-controls';
  for (const [action, label] of [['vault', 'Open Vault'], ['review', 'Review QR or link'], ['protected', 'Protected window'], ['clear', 'Clear permission log']]) {
    const button = document.createElement('button');
    button.className = 'secondary-button';
    button.textContent = label;
    button.onclick = () => run(action === 'clear' ? load('clear') : window.browser.security(action));
    actions.append(button);
  }
  const tip = document.createElement('p');
  tip.textContent = 'Protected windows use a separate session, require HTTPS, deny device access and downloads, and close after a minute in the background. Select the private badge to set a session passphrase and lock instead. Press Ctrl or ⌘ + Shift + Q to close private windows and lock Vault.';
  section.append(actions, tip, info);
  internalPage.append(section);
}

function renderShieldsSettingsPage() {
  internalPage.append(makePageHeading('Shields', 'Manage local ad and tracker blocking for this browser.'));
  if (!isPrivateWindow) securityTools();
  const mode = makeSelect(
    [['standard', 'Standard'], ['aggressive', 'Aggressive'], ['off', 'Off']],
    library.settings.shieldsEnabled ? (library.settings.shieldsMode || 'standard') : 'off',
    (value) => window.browser.updateSettings({ shieldsMode: value }),
    'Shields protection level',
  );
  addSetting('Default mode', 'Standard blocks starter ad/tracker and third-party rules. Aggressive enables stricter blocking; Off disables request blocking.', mode);
  addSetting('Ads', 'Block requests matching bundled ad domains.', makeToggle(
    library.settings.adsBlocking,
    'Block ads',
    (adsBlocking) => run(window.browser.updateSettings({ adsBlocking })),
  ));
  addSetting('Trackers', 'Block requests matching bundled analytics and tracker domains.', makeToggle(
    library.settings.trackersBlocking,
    'Block trackers',
    (trackersBlocking) => run(window.browser.updateSettings({ trackersBlocking })),
  ));
  addSetting('Cosmetic element hiding', 'Hide matching ad containers inside pages without touching browser UI.', makeToggle(
    library.settings.cosmeticFiltering !== false,
    'Enable cosmetic element hiding',
    (cosmeticFiltering) => run(window.browser.updateSettings({ cosmeticFiltering })),
  ));
  addSetting('Block link prefetching', 'Cancel speculative prefetch requests and disable network prediction.', makeToggle(
    library.settings.blockPrefetch !== false,
    'Block link prefetching',
    (blockPrefetch) => run(window.browser.updateSettings({ blockPrefetch })),
  ));
  addSetting('Align language headers', 'Align Accept-Language and navigator.languages to the primary language to reduce fingerprint surface.', makeToggle(
    library.settings.alignLocaleHeaders !== false,
    'Align language headers',
    (alignLocaleHeaders) => run(window.browser.updateSettings({ alignLocaleHeaders })),
  ));
  addSetting('HTTPS-first', 'Upgrade HTTP addresses when possible; certificate failures stay blocked.', makeToggle(
    library.settings.httpsFirst,
    'Enable HTTPS-first',
    (httpsFirst) => run(window.browser.updateSettings({ httpsFirst })),
  ));
  const httpsModeSelect = makeSelect(
    [
      ['standard', 'Standard (upgrade main pages)'],
      ['strict', 'Strict (upgrade subresources too)'],
    ],
    library.settings.httpsMode || 'standard',
    (httpsMode) => run(window.browser.updateSettings({ httpsMode })),
    'HTTPS upgrade level',
  );
  addSetting('HTTPS upgrade level', 'Strict (or Aggressive Shields mode) also upgrades HTTP scripts, styles, images, and frames.', httpsModeSelect);
  addSetting('URL cleaning', 'Remove common tracking parameters from addresses before opening them.', makeToggle(
    library.settings.urlCleaning,
    'Enable URL cleaning',
    (urlCleaning) => run(window.browser.updateSettings({ urlCleaning })),
  ));
  addSetting('Bounce-tracking protection', 'Bypass known redirect wrappers (google.com/url, l.facebook.com, out.reddit.com) before fetching.', makeToggle(
    library.settings.bounceProtectionEnabled !== false,
    'Enable bounce-tracking protection',
    (bounceProtectionEnabled) => run(window.browser.updateSettings({ bounceProtectionEnabled })),
  ));
  addSetting('De-AMP', 'Open canonical publisher pages instead of Google AMP cache or viewer URLs.', makeToggle(
    library.settings.deAmpEnabled !== false,
    'Enable De-AMP',
    (deAmpEnabled) => run(window.browser.updateSettings({ deAmpEnabled })),
  ));
  const bannerMode = library.settings.blockCookieBanners === null || library.settings.blockCookieBanners === undefined
    ? 'auto'
    : (library.settings.blockCookieBanners ? 'on' : 'off');
  const bannerSelect = makeSelect(
    [
      ['auto', 'Default (on in Aggressive mode)'],
      ['on', 'Always hide cookie notices'],
      ['off', 'Off'],
    ],
    bannerMode,
    (val) => run(window.browser.updateSettings({
      blockCookieBanners: val === 'auto' ? null : val === 'on',
    })),
    'Cookie consent notice hiding',
  );
  addSetting('Cookie consent banners', 'Hide known cookie consent overlays using bundled local rules.', bannerSelect);
  addSetting('Block scripts by default', 'Apply Content-Security-Policy script blocking to all sites (can also be toggled per site in Shields).', makeToggle(
    Boolean(library.settings.blockScripts),
    'Block scripts globally',
    (blockScripts) => run(window.browser.updateSettings({ blockScripts })),
  ));
  const fingerprintSelect = makeSelect(
    [
      ['standard', 'Standard (partial JS randomization)'],
      ['strict', 'Strict (aggressive JS randomization)'],
      ['off', 'Off'],
    ],
    library.settings.fingerprintProtection || 'standard',
    (fingerprintProtection) => run(window.browser.updateSettings({ fingerprintProtection })),
    'Fingerprinting protection level',
  );
  addSetting('Fingerprinting protection (farbling)', 'Deterministic per-site/session randomization for Canvas, WebGL, Audio, and hardware APIs. Partial JS-level protection; not Tor anonymity.', fingerprintSelect);
  addSetting('YouTube ad blocking', 'Best-effort network, cosmetic, and player JSON/playback ad mitigation on YouTube (ON by default in Standard mode; sites change).', makeToggle(
    library.settings.youtubeAdBlocking !== false,
    'Block ads on YouTube',
    (youtubeAdBlocking) => run(window.browser.updateSettings({ youtubeAdBlocking })),
  ));

  internalPage.append(makePageHeading('Social widgets and login embeds', 'Third-party social SDKs and widgets are blocked unless allowed here or per site.'));
  addSetting('Google Sign-In embeds', 'Allow accounts.google.com/gsi login widgets across sites.', makeToggle(
    Boolean(library.settings.allowGoogleLogin),
    'Allow Google Sign-In',
    (allowGoogleLogin) => run(window.browser.updateSettings({ allowGoogleLogin })),
  ));
  addSetting('Facebook embeds & login', 'Allow Facebook SDK scripts, OAuth dialogs, and embedded plugins.', makeToggle(
    Boolean(library.settings.allowFacebookEmbeds),
    'Allow Facebook embeds',
    (allowFacebookEmbeds) => run(window.browser.updateSettings({ allowFacebookEmbeds })),
  ));
  addSetting('Twitter / X embeds', 'Allow embedded tweets and widgets.js from platform.twitter.com.', makeToggle(
    Boolean(library.settings.allowTwitterEmbeds),
    'Allow Twitter embeds',
    (allowTwitterEmbeds) => run(window.browser.updateSettings({ allowTwitterEmbeds })),
  ));
  addSetting('LinkedIn embeds', 'Allow LinkedIn share widgets and embed frames.', makeToggle(
    Boolean(library.settings.allowLinkedinEmbeds),
    'Allow LinkedIn embeds',
    (allowLinkedinEmbeds) => run(window.browser.updateSettings({ allowLinkedinEmbeds })),
  ));

  const listsHeading = makePageHeading('Filter lists and updates', 'Bundled permissive lists work offline. External filter lists and auto-updates are opt-in.');
  listsHeading.id = 'filter-lists';
  internalPage.append(listsHeading);
  addSetting('Automatic list updates', 'Off by default. When enabled, downloads enabled lists periodically; external hosts will see your IP address.', makeToggle(
    Boolean(library.settings.listUpdatesEnabled),
    'Enable automatic filter list updates',
    (listUpdatesEnabled) => run(window.browser.updateSettings({ listUpdatesEnabled })),
  ));
  const mirrorWrap = document.createElement('div');
  mirrorWrap.className = 'download-folder-controls';
  const mirrorInput = document.createElement('input');
  mirrorInput.type = 'url';
  mirrorInput.placeholder = 'Optional https:// mirror URL';
  mirrorInput.value = library.settings.listMirrorUrl || '';
  mirrorInput.setAttribute('aria-label', 'Optional HTTPS mirror URL for filter lists');
  const saveMirror = document.createElement('button');
  saveMirror.type = 'button';
  saveMirror.className = 'secondary-button';
  saveMirror.textContent = 'Save mirror';
  saveMirror.addEventListener('click', () => {
    const raw = mirrorInput.value.trim();
    if (raw) {
      try {
        const u = new URL(raw);
        if (u.protocol !== 'https:' || !u.hostname) throw new Error('HTTPS required');
      } catch {
        showToast('Mirror URL must start with https://');
        return;
      }
    }
    run(window.browser.updateSettings({ listMirrorUrl: raw || null }).then(() => showToast('List mirror updated.')));
  });
  mirrorWrap.append(mirrorInput, saveMirror);
  addSetting('List update mirror', 'Route optional external filter list fetches through an HTTPS proxy or mirror you control.', mirrorWrap);

  const listsContainer = document.createElement('section');
  listsContainer.className = 'entry-list';
  const malwareStatus = document.createElement('p');
  malwareStatus.setAttribute('role', 'status');
  const malwareControls = document.createElement('div');
  malwareControls.className = 'download-folder-controls';
  const importHosts = document.createElement('button');
  importHosts.type = 'button';
  importHosts.className = 'secondary-button';
  importHosts.textContent = 'Import malware host list';
  importHosts.addEventListener('click', () => run(window.browser.importMalwareList().then((status) => {
    if (status) renderListsStatus(status);
  })));
  const removeHosts = document.createElement('button');
  removeHosts.type = 'button';
  removeHosts.className = 'secondary-button';
  removeHosts.textContent = 'Remove imported list';
  removeHosts.hidden = true;
  removeHosts.addEventListener('click', () => run(window.browser.removeImportedMalwareList().then(renderListsStatus)));
  if (!isPrivateWindow) malwareControls.append(importHosts, removeHosts);
  const listsStatusNote = document.createElement('p');
  listsStatusNote.className = 'shields-help';
  listsStatusNote.textContent = 'Loading filter list status…';
  const updateNowBtn = document.createElement('button');
  updateNowBtn.type = 'button';
  updateNowBtn.className = 'secondary-button';
  updateNowBtn.textContent = 'Update enabled lists now';
  updateNowBtn.addEventListener('click', () => {
    updateNowBtn.disabled = true;
    updateNowBtn.textContent = 'Updating…';
    run(window.browser.updateListsNow().then((res) => {
      updateNowBtn.disabled = false;
      updateNowBtn.textContent = 'Update enabled lists now';
      renderListsStatus(res?.status);
      const results = Object.values(res?.results || {});
      showToast(results.some((item) => ['error', 'mirror-required'].includes(item.status))
        ? 'Some lists could not update. See their status below.' : 'Filter list check completed.');
    }).catch(() => {
      updateNowBtn.disabled = false;
      updateNowBtn.textContent = 'Update enabled lists now';
    }));
  });

  function renderListsStatus(status) {
    listsContainer.replaceChildren();
    malwareStatus.textContent = describeMalwareList(status?.malware);
    removeHosts.hidden = !status?.malware?.importedCount;
    if (!status) {
      listsStatusNote.textContent = 'Filter list status unavailable.';
      return;
    }
    listsStatusNote.textContent = status.autoUpdatesEnabled
      ? 'Automatic background updates are enabled for checked optional lists.'
      : 'Automatic updates are off. Use Update enabled lists now to refresh your selected downloads.';
    for (const item of [...(status.bundled || []), ...(status.optional || [])]) {
      const row = document.createElement('article');
      row.className = 'entry-row shields-exception-row';
      const meta = document.createElement('div');
      const titleEl = document.createElement('strong');
      titleEl.textContent = `${item.name} (${item.license})`;
      const detailEl = document.createElement('p');
      detailEl.className = 'shields-help';
      const updatedText = item.lastUpdated ? ` · Updated ${new Date(item.lastUpdated).toLocaleString()}` : '';
      const errText = item.error ? ` · Error: ${item.error}` : '';
      detailEl.textContent = `Status: ${item.status}${updatedText}${errText}`;
      meta.append(titleEl, detailEl);
      if (!item.bundled) {
        const toggle = makeToggle(item.enabled, `Enable ${item.name}`, (checked) => {
          const prev = new Set(library.settings.enabledOptionalLists || []);
          if (checked) prev.add(item.id);
          else prev.delete(item.id);
          run(window.browser.updateSettings({ enabledOptionalLists: [...prev] }).then(() => (
            window.browser.getListsStatus().then(renderListsStatus)
          )));
        });
        row.append(meta, toggle);
      } else {
        row.append(meta);
      }
      listsContainer.append(row);
    }
  }
  internalPage.append(malwareStatus, malwareControls, listsStatusNote, listsContainer, updateNowBtn);
  window.browser.getListsStatus().then(renderListsStatus).catch(() => renderListsStatus(null));

  const customFilterTitle = document.createElement('h2');
  customFilterTitle.className = 'shields-section-title';
  customFilterTitle.textContent = 'Custom Adblock filter rules';
  const customFilterHelp = document.createElement('p');
  customFilterHelp.className = 'shields-help';
  customFilterHelp.textContent = 'Supports EasyList/ABP network and ##cosmetic rules, one per line.';
  const customFilterBox = document.createElement('textarea');
  customFilterBox.className = 'custom-host-rules custom-abp-rules';
  customFilterBox.value = (library.settings.customFilterRules || []).join('\n');
  customFilterBox.setAttribute('aria-label', 'Custom Adblock filter rules, one per line');
  const saveFilterRules = document.createElement('button');
  saveFilterRules.className = 'secondary-button';
  saveFilterRules.type = 'button';
  saveFilterRules.textContent = 'Save Adblock filter rules';
  saveFilterRules.addEventListener('click', () => {
    const rawLines = customFilterBox.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const invalid = rawLines.filter((line) => line.length > 500 || (/[<>]/.test(line) && !line.includes('##')));
    if (invalid.length > 0) {
      showToast(`Ignored ${invalid.length} invalid rule(s) (too long or unsafe syntax).`);
    }
    const valid = rawLines.filter((line) => !invalid.includes(line));
    run(window.browser.updateSettings({ customFilterRules: valid }).then(() => showToast('Custom filter rules saved.')));
  });
  internalPage.append(customFilterTitle, customFilterHelp, customFilterBox, saveFilterRules);

  const customTitle = document.createElement('h2');
  customTitle.className = 'shields-section-title';
  customTitle.textContent = 'Custom host rules';
  const customHelp = document.createElement('p');
  customHelp.className = 'shields-help';
  customHelp.textContent = 'One hostname per line, for example ads.example.com. Adblock Plus filter syntax is not supported.';
  const customRules = document.createElement('textarea');
  customRules.className = 'custom-host-rules';
  customRules.value = (library.settings.customBlockedHosts || []).join('\n');
  customRules.setAttribute('aria-label', 'Custom blocked host names, one per line');
  const saveRules = document.createElement('button');
  saveRules.className = 'secondary-button';
  saveRules.type = 'button';
  saveRules.textContent = 'Save custom rules';
  saveRules.addEventListener('click', () => {
    const customBlockedHosts = [...new Set(customRules.value.split(/\r?\n/).map((host) => host.trim()).filter(Boolean))];
    run(window.browser.updateSettings({ customBlockedHosts }).then(() => showToast('Custom host rules saved.')));
  });
  internalPage.append(customTitle, customHelp, customRules, saveRules);

  internalPage.append(makePageHeading('Site exceptions', 'Shields stay off for these hosts until you remove them.'));
  const exceptions = document.createElement('section');
  exceptions.className = 'entry-list';
  for (const host of library.settings.shieldExceptions || []) {
    const row = document.createElement('article');
    row.className = 'entry-row shields-exception-row';
    const name = document.createElement('span');
    name.textContent = host;
    const remove = document.createElement('button');
    remove.className = 'secondary-button';
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      const shieldExceptions = library.settings.shieldExceptions.filter((entry) => entry !== host);
      run(window.browser.updateSettings({ shieldExceptions }));
    });
    row.append(name, remove);
    exceptions.append(row);
  }
  if (!exceptions.childElementCount) exceptions.append(makeEmptyState('No site exceptions.'));
  internalPage.append(exceptions);

  const reset = document.createElement('button');
  reset.className = 'danger-button';
  reset.type = 'button';
  reset.textContent = 'Reset Shields settings';
  reset.addEventListener('click', () => {
    showConfirmDialog({
      title: 'Reset Shields settings?',
      message: 'This restores the default blocking options and removes custom host rules and site exceptions.',
      confirmLabel: 'Reset Shields',
      onConfirm: () => run(window.browser.updateSettings({
        shieldsMode: 'standard',
        adsBlocking: true,
        trackersBlocking: true,
        cosmeticFiltering: true,
        blockPrefetch: true,
        alignLocaleHeaders: true,
        httpsFirst: true,
        urlCleaning: true,
        shieldExceptions: [],
        siteOverrides: {},
        customBlockedHosts: [],
      }).then(() => showToast('Shields settings reset.'))),
    });
  });
  internalPage.append(makePageHeading('Local breakage reports', 'Saved locally when you report a broken site from Shields. Never sent anywhere over the network.'));
  const breakageList = document.createElement('section');
  breakageList.className = 'entry-list';
  const breakageActions = document.createElement('div');
  breakageActions.className = 'download-folder-controls';
  const copyBreakage = document.createElement('button');
  copyBreakage.className = 'secondary-button';
  copyBreakage.type = 'button';
  copyBreakage.textContent = 'Copy reports JSON';
  const clearBreakage = document.createElement('button');
  clearBreakage.className = 'secondary-button';
  clearBreakage.type = 'button';
  clearBreakage.textContent = 'Clear reports';
  const renderBreakageList = (reports) => {
    breakageList.replaceChildren();
    if (!reports || !reports.length) {
      breakageList.append(makeEmptyState('No local breakage reports saved.'));
      return;
    }
    for (const rep of reports) {
      const row = document.createElement('article');
      row.className = 'entry-row shields-exception-row';
      const label = document.createElement('span');
      label.textContent = `${rep.host} · ${rep.category} (${rep.mode}) · ${new Date(rep.createdAt).toLocaleString()}`;
      row.append(label);
      breakageList.append(row);
    }
  };
  copyBreakage.addEventListener('click', () => {
    void window.browser.getBreakageReports().then((reports) => (
      navigator.clipboard.writeText(JSON.stringify(reports || [], null, 2))
        .then(() => showToast('Copied local breakage reports JSON.'))
    ));
  });
  clearBreakage.addEventListener('click', () => {
    void window.browser.clearBreakageReports().then((reports) => {
      renderBreakageList(reports);
      showToast('Local breakage reports cleared.');
    });
  });
  breakageActions.append(copyBreakage, clearBreakage);
  internalPage.append(breakageList, breakageActions);
  void window.browser.getBreakageReports().then(renderBreakageList).catch(() => renderBreakageList([]));

  internalPage.append(reset);
}

function disposeSettings() {
  if (!settingsPageEvents) return;
  settingsPageEvents.abort();
  settingsPageEvents = undefined;
  downloadFolderLine = resetDownloadFolderButton = undefined;
  updateStatusLine = checkUpdateButton = restartUpdateButton = undefined;
  window.DinoSoundUi?.unmountSettings();
}

function renderInternalPage(page, preserveSearch = false) {
  disposeSettings();
  const previousSearch = preserveSearch ? internalPage.querySelector('.page-search') : null;
  const searchQuery = previousSearch?.value || '';
  const onlyDuplicates = previousSearch?.dataset.duplicates === 'yes';
  const folder = preserveSearch && page === 'bookmarks'
    ? internalPage.querySelector('.bookmark-folder-pill[aria-pressed="true"]')?.dataset.folder : undefined;
  const restoreSearchFocus = Boolean(previousSearch && document.activeElement === previousSearch);
  if (page !== 'home') {
    window.clearInterval(clockTimer);
    window.clearInterval(wallpaperTimer);
  }
  internalPage.replaceChildren();
  internalPage.classList.toggle('home-page', page === 'home');
  internalPage.classList.toggle('settings-page', page === 'settings');
  if (page === 'home') renderHomePage();
  else if (page === 'history') renderHistoryPage(searchQuery, restoreSearchFocus);
  else if (page === 'bookmarks') renderBookmarksPage(searchQuery, restoreSearchFocus, folder);
  else if (page === 'settings') renderSettingsPage();
  else if (page === 'shields') renderShieldsSettingsPage();
  else if (page === 'extensions') renderExtensionsPage();
  else if (page === 'tab-search') renderTabSearchPage(searchQuery, restoreSearchFocus, onlyDuplicates);
  else if (page === 'downloads') renderDownloadsPage(searchQuery, restoreSearchFocus);
  else if (page === 'error') renderErrorPage(browserState.error);
}

function renderTabSearchPage(previousQuery, restoreSearchFocus, onlyDuplicates) {
  tabSearchSignature = getTabSearchSignature();
  internalPage.append(makePageHeading('Search tabs', 'Find an open tab or restore a recently closed one.'));
  const search = document.createElement('input');
  search.className = 'page-search tab-search-input';
  search.type = 'search';
  search.value = previousQuery;
  search.placeholder = 'Search open tabs';
  search.setAttribute('aria-label', 'Search open tabs');
  internalPage.append(search);
  const list = document.createElement('section');
  list.className = 'entry-list tab-search-list';
  const closedTitle = document.createElement('h2');
  closedTitle.className = 'shields-section-title';
  closedTitle.textContent = 'Recently closed';
  const closed = document.createElement('section');
  closed.className = 'entry-list';
  for (const tab of browserState.recentlyClosedTabs || []) {
    const row = document.createElement('article');
    row.className = 'entry-row';
    const title = document.createElement('strong');
    title.textContent = tab.title || tab.url;
    const restore = document.createElement('button');
    restore.className = 'secondary-button';
    restore.type = 'button';
    restore.textContent = 'Restore';
    restore.addEventListener('click', () => run(window.browser.restoreClosedTab(tab.restoreId)));
    row.append(title, restore);
    closed.append(row);
  }
  if (!closed.childElementCount) closed.append(makeEmptyState('No recently closed tabs.'));
  const counts = new Map();
  for (const tab of browserState.tabs) {
    if (/^https?:/i.test(tab.url)) counts.set(tab.url, (counts.get(tab.url) || 0) + 1);
  }
  const duplicateCount = [...counts.values()].filter(n => n > 1).reduce((sum, n) => sum + n, 0);
  if (duplicateCount || onlyDuplicates) {
    const filter = document.createElement('button');
    filter.className = 'secondary-button';
    filter.type = 'button';
    const updateLabel = () => {
      filter.textContent = search.dataset.duplicates ? 'Show all tabs' : `Show duplicate tabs (${duplicateCount})`;
    };
    search.dataset.duplicates = onlyDuplicates ? 'yes' : '';
    filter.addEventListener('click', () => {
      search.dataset.duplicates = search.dataset.duplicates ? '' : 'yes';
      updateLabel();
      renderMatches();
    });
    updateLabel();
    internalPage.append(filter);
  }
  internalPage.append(list, closedTitle, closed);
  const renderMatches = () => {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const matches = browserState.tabs.filter((tab) => tab.id !== browserState.activeTabId
      && (!search.dataset.duplicates || counts.get(tab.url) > 1)
      && `${tab.title} ${tab.url}`.toLowerCase().includes(query));
    for (const tab of matches) {
      const row = document.createElement('article');
      row.className = 'entry-row';
      const open = document.createElement('button');
      open.className = 'entry-open';
      open.type = 'button';
      open.textContent = tab.title || tab.url || 'New tab';
      open.setAttribute('aria-label', `Switch to ${tab.title || tab.url || 'New tab'}`);
      open.addEventListener('click', () => run(window.browser.switchTab(tab.id)));
      const details = document.createElement('p');
      details.className = 'entry-details';
      details.textContent = counts.get(tab.url) > 1 ? `Duplicate · ${tab.url}` : tab.url || 'Start page';
      row.append(open, details);
      list.append(row);
    }
    if (!list.childElementCount) list.append(makeEmptyState('No other tabs match.'));
  };
  search.addEventListener('input', renderMatches);
  renderMatches();
  if (restoreSearchFocus || !previousQuery) search.focus();
}

function formatDownloadSource(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.hostname;
    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') return 'Generated by page';
  } catch { /* Display the original source below. */ }
  return url;
}

function describeDownloadStatus(entry) {
  const source = formatDownloadSource(entry.url);
  if (entry.state === 'progressing') {
    const progress = entry.totalBytes > 0
      ? `${Math.min(100, Math.round((entry.receivedBytes / entry.totalBytes) * 100))}% · ${formatBytes(entry.receivedBytes)} of ${formatBytes(entry.totalBytes)}`
      : `${formatBytes(entry.receivedBytes)} downloaded`;
    return `${entry.paused ? 'Paused' : 'Downloading'} · ${progress} · ${source}`;
  }
  if (entry.state === 'completed') {
    const size = entry.totalBytes || entry.receivedBytes;
    return `Completed · ${formatBytes(size)} · ${source}`;
  }
  if (entry.state === 'cancelled') return `Cancelled · ${source}`;
  return `Interrupted · ${source}`;
}

function syncDownloadFolderSetting() {
  if (!downloadFolderLine?.isConnected) return;
  const customPath = library.settings.downloadPath;
  downloadFolderLine.textContent = customPath || downloadsPayload.defaultDownloadPath || 'Default Downloads folder';
  downloadFolderLine.title = downloadFolderLine.textContent;
  if (resetDownloadFolderButton?.isConnected) {
    resetDownloadFolderButton.hidden = !customPath;
  }
}

function renderDownloadsPage(previousQuery = '', restoreSearchFocus = false) {
  internalPage.append(makePageHeading('Downloads', 'Manage active and recent file downloads.'));
  const controls = document.createElement('div');
  controls.className = 'history-actions';
  const search = document.createElement('input');
  search.className = 'page-search';
  search.type = 'search';
  search.value = previousQuery;
  search.placeholder = 'Search downloads';
  search.setAttribute('aria-label', 'Search downloads');
  const openFolder = document.createElement('button');
  openFolder.className = 'secondary-button';
  openFolder.type = 'button';
  openFolder.textContent = 'Open folder';
  openFolder.addEventListener('click', () => run(window.browser.openDownloadsFolder()));
  const clearFinished = document.createElement('button');
  clearFinished.className = 'secondary-button';
  clearFinished.type = 'button';
  clearFinished.textContent = 'Clear finished';
  clearFinished.addEventListener('click', () => run(window.browser.clearDownloads().then((count) => {
    showToast(count ? 'Finished downloads cleared.' : 'No finished downloads to clear.');
  })));
  controls.append(search, openFolder, clearFinished);

  const list = document.createElement('section');
  list.className = 'entry-list downloads-list';
  const renderEntries = () => {
    list.replaceChildren();
    const entries = downloadsPayload.downloads.length ? downloadsPayload.downloads : (library.downloads || []);
    const query = search.value.trim().toLowerCase();
    const filtered = entries.filter((entry) => `${entry.filename} ${entry.url}`.toLowerCase().includes(query));
    clearFinished.disabled = !entries.some((entry) => entry.state !== 'progressing');
    if (!filtered.length) {
      list.append(makeEmptyState(query ? 'No matching downloads.' : 'No downloads yet. Files you download from the web will appear here.'));
      return;
    }

    for (const entry of filtered) {
      const row = document.createElement('article');
      row.className = `entry-row download-row download-state-${entry.state}`;
      const info = document.createElement('div');
      info.className = 'download-info';
      const title = entry.state === 'completed'
        ? document.createElement('button')
        : document.createElement('strong');
      if (entry.state === 'completed') {
        title.className = 'entry-open';
        title.type = 'button';
        title.addEventListener('click', () => run(window.browser.openDownload(entry.id)));
      } else {
        title.className = 'download-name';
      }
      title.textContent = entry.filename;
      const details = document.createElement('p');
      details.className = 'entry-details';
      details.textContent = describeDownloadStatus(entry);
      info.append(title, details);

      if (entry.state === 'progressing') {
        const progress = document.createElement('progress');
        progress.className = 'download-progress';
        progress.setAttribute('aria-label', `Download progress for ${entry.filename}`);
        if (entry.totalBytes > 0) {
          progress.max = 100;
          progress.value = Math.min(100, Math.round((entry.receivedBytes / entry.totalBytes) * 100));
        }
        info.append(progress);
      }

      const rowActions = document.createElement('div');
      rowActions.className = 'download-actions';
      const addAction = (label, handler, ariaLabel) => {
        const button = document.createElement('button');
        button.className = 'secondary-button';
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-label', ariaLabel);
        button.addEventListener('click', handler);
        rowActions.append(button);
      };

      if (entry.state === 'progressing') {
        if (entry.paused) {
          addAction('Resume', () => run(window.browser.resumeDownload(entry.id)), `Resume ${entry.filename}`);
        } else {
          addAction('Pause', () => run(window.browser.pauseDownload(entry.id)), `Pause ${entry.filename}`);
        }
        addAction('Cancel', () => run(window.browser.cancelDownload(entry.id)), `Cancel ${entry.filename}`);
      } else if (entry.state === 'completed') {
        addAction('Open', () => run(window.browser.openDownload(entry.id)), `Open ${entry.filename}`);
        addAction('Show in folder', () => run(window.browser.showDownloadInFolder(entry.id)), `Show ${entry.filename} in folder`);
      } else if (entry.url.startsWith('http://') || entry.url.startsWith('https://')) {
        addAction('Retry', () => run(window.browser.retryDownload(entry.id)), `Retry downloading ${entry.filename}`);
      }
      addAction('Remove', () => run(window.browser.removeDownload(entry.id)), `Remove ${entry.filename} from downloads`);

      row.append(info, rowActions);
      list.append(row);
    }
  };
  search.addEventListener('input', renderEntries);
  renderEntries();
  internalPage.append(controls, list);
  if (restoreSearchFocus) search.focus();
  window.browser.getDownloads().then((payload) => {
    const changed = JSON.stringify(payload) !== JSON.stringify(downloadsPayload);
    downloadsPayload = payload;
    if (changed && browserState.internalPage === 'downloads') renderEntries();
  }).catch(() => {});
}

function renderExtensionsPage() {
  internalPage.append(makePageHeading('Extensions', 'Load and manage unpacked browser extensions.'));
  const notice = document.createElement('section');
  notice.className = 'extension-notice';
  notice.textContent = 'Experimental support: this Electron browser loads local unpacked folders only. Chrome Web Store installs, CRX files, extension action popups, and some Chrome APIs are not supported. An extension can read or change sites named in its permissions.';
  internalPage.append(notice);

  if (library.extensionSupportRestartRequired) {
    const restartPanel = document.createElement('section');
    restartPanel.className = 'extension-restart-panel';
    const detail = document.createElement('p');
    detail.textContent = library.settings.extensionSupportEnabled
      ? 'Extension support is ready to start. Restart to switch this profile to its extension-enabled session.'
      : 'Extension support has been disabled and its saved site data cleared. Restart to return to a temporary website session.';
    const restart = document.createElement('button');
    restart.className = 'primary-button';
    restart.type = 'button';
    restart.textContent = 'Restart browser';
    restart.addEventListener('click', () => run(window.browser.restart()));
    restartPanel.append(detail, restart);
    internalPage.append(restartPanel);
  }

  const actions = document.createElement('div');
  actions.className = 'extension-actions';
  const load = document.createElement('button');
  load.className = 'primary-button';
  load.type = 'button';
  load.textContent = 'Load unpacked extension…';
  load.disabled = Boolean(library.extensionSupportRestartRequired);
  load.addEventListener('click', () => run(window.browser.inspectExtension().then((details) => {
    if (details) showExtensionInstallDialog(details);
  })));
  actions.append(load);
  internalPage.append(actions);

  const extensionList = document.createElement('div');
  extensionList.className = 'extension-list';
  for (const extension of library.extensions || []) {
    const card = document.createElement('article');
    card.className = 'extension-card';
    const info = document.createElement('div');
    info.className = 'extension-card-info';
    const title = document.createElement('h2');
    title.textContent = extension.name;
    const version = document.createElement('p');
    version.textContent = `Version ${extension.version} · Manifest V${extension.manifestVersion}`;
    const status = document.createElement('p');
    status.className = `extension-status status-${extension.status}`;
    status.textContent = extension.status === 'active' ? 'Enabled'
      : extension.status === 'disabled' ? 'Disabled'
        : extension.status === 'restart-required' ? 'Restart required'
          : extension.runtimeError || 'Could not load';
    info.append(title, version, status);
    const permissions = document.createElement('details');
    permissions.className = 'extension-permissions';
    const summary = document.createElement('summary');
    summary.textContent = 'Permissions';
    const permissionText = document.createElement('p');
    const permissionList = [...extension.permissions, ...extension.hostPermissions];
    permissionText.textContent = permissionList.length ? permissionList.join(', ') : 'No manifest permissions requested.';
    permissions.append(summary, permissionText);
    info.append(permissions);

    const controls = document.createElement('div');
    controls.className = 'extension-card-controls';
    const enabled = document.createElement('input');
    enabled.type = 'checkbox';
    enabled.className = 'setting-toggle';
    enabled.checked = extension.enabled;
    enabled.disabled = extension.status === 'restart-required';
    enabled.setAttribute('aria-label', `Enable ${extension.name}`);
    enabled.addEventListener('change', () => run(window.browser.setExtensionEnabled(extension.key, enabled.checked)));
    const remove = document.createElement('button');
    remove.className = 'danger-button';
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      showConfirmDialog({
        title: `Remove ${extension.name}?`,
        message: 'This removes the unpacked extension and its local browser registration.',
        confirmLabel: 'Remove extension',
        onConfirm: () => run(window.browser.removeExtension(extension.key)),
      });
    });
    remove.disabled = extension.status === 'restart-required';
    controls.append(enabled, remove);
    card.append(info, controls);
    extensionList.append(card);
  }
  if (!extensionList.childElementCount) extensionList.append(makeEmptyState('No extensions installed.'));
  internalPage.append(extensionList);

  if (library.settings.extensionSupportEnabled && !library.extensionSupportRestartRequired) {
    const disable = document.createElement('button');
    disable.className = 'danger-button extension-disable';
    disable.type = 'button';
    disable.textContent = 'Disable extension support';
    disable.addEventListener('click', () => {
      showConfirmDialog({
        title: 'Disable extension support?',
        message: 'Installed extensions will be removed, and cookies, site data, extension data, and cache in the persistent extension profile will be cleared. The browser will use a temporary website session after restart.',
        confirmLabel: 'Disable and clear data',
        onConfirm: () => run(window.browser.disableExtensionSupport().then(() => showToast('Extension support disabled. Restart the browser to finish.'))),
      });
    });
    internalPage.append(disable);
  }
}

function showExtensionInstallDialog(extension) {
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog extension-install-dialog';
  const form = document.createElement('form');
  form.method = 'dialog';
  const heading = document.createElement('h2');
  heading.textContent = `Install ${extension.name}?`;
  const detail = document.createElement('p');
  detail.textContent = `Version ${extension.version} · Manifest V${extension.manifestVersion}. Extension code runs in this browser profile. Install only software you trust.`;
  const permissionHeading = document.createElement('strong');
  permissionHeading.textContent = 'Requested permissions';
  const permissionList = document.createElement('ul');
  const requested = [...extension.permissions, ...extension.hostPermissions];
  for (const permission of (requested.length ? requested : ['No manifest permissions requested'])) {
    const item = document.createElement('li');
    item.textContent = permission;
    permissionList.append(item);
  }
  const actions = document.createElement('div');
  actions.className = 'shortcut-dialog-actions';
  const cancel = document.createElement('button');
  cancel.className = 'secondary-button';
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  const install = document.createElement('button');
  install.className = 'primary-button';
  install.type = 'submit';
  install.textContent = 'Add extension';
  actions.append(cancel, install);
  form.append(heading, detail, permissionHeading, permissionList);
  if (!library.settings.extensionSupportEnabled) {
    const privacy = document.createElement('p');
    privacy.className = 'extension-persistence-note';
    privacy.textContent = 'Enabling extensions requires a persistent browser session. If you continue, cookies and website data will be kept between launches. You can disable extension support later to clear that profile and return to temporary website storage.';
    form.append(privacy);
  }
  form.append(actions);
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    install.disabled = true;
    cancel.disabled = true;
    install.textContent = 'Adding…';
    run(window.browser.installExtension(extension.ticket).then((result) => {
      dialog.close();
      showToast(result.restartRequired ? 'Extension added. Restart the browser to enable it.' : 'Extension added.');
    }).catch((error) => {
      install.disabled = false;
      cancel.disabled = false;
      install.textContent = 'Add extension';
      showToast(error.message || 'The extension could not be installed.');
    }));
  });
  dialog.showModal();
}

function renderErrorPage(error) {
  const page = document.createElement('section');
  page.className = 'error-page';
  const badge = document.createElement('div');
  badge.className = 'error-mark';
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = '!';
  const title = document.createElement('h1');
  title.textContent = error?.title || 'This page can’t be reached';
  const description = document.createElement('p');
  description.textContent = error?.description || 'The page could not be opened.';
  const actions = document.createElement('div');
  actions.className = 'error-actions';
  const retry = document.createElement('button');
  retry.className = 'primary-button';
  retry.type = 'button';
  retry.textContent = 'Reload';
  retry.addEventListener('click', () => run(window.browser.reload()));
  actions.append(retry);

  const details = document.createElement('details');
  details.className = 'error-details';
  const summary = document.createElement('summary');
  summary.textContent = 'Technical details';
  const code = document.createElement('code');
  code.textContent = error?.code || 'Unknown navigation error';
  details.append(summary, code);
  page.append(badge, title, description, actions, details);
  if (error?.canUseHttpFallback) {
    const fallback = document.createElement('button');
    fallback.className = 'secondary-button insecure-fallback';
    fallback.type = 'button';
    fallback.textContent = 'Open over HTTP (not secure)';
    fallback.addEventListener('click', () => run(window.browser.openHttpFallback()));
    page.append(fallback);
  }
  if (error?.canBypassMalware) {
    const bypass = document.createElement('button');
    bypass.className = 'danger-button malware-bypass';
    bypass.type = 'button';
    bypass.textContent = 'Proceed anyway (not recommended)';
    bypass.addEventListener('click', () => run(window.browser.bypassMalwareHost()));
    page.append(bypass);
  }
  internalPage.append(page);
}

function renderWindowControls() {
  const maximize = document.querySelector('#window-maximize');
  setIcon(maximize, browserState.isMaximized ? 'restore' : 'maximize');
  maximize.setAttribute(
    'aria-label',
    browserState.isMaximized ? 'Restore window' : 'Maximize window',
  );
}

function renderState(state) {
  const previousInternalPage = browserState.internalPage;
  if (!findBar.hidden) {
    const before = browserState.tabs.find(t => t.id === browserState.activeTabId);
    const after = state.tabs.find(t => t.id === state.activeTabId);
    if (before?.id !== after?.id || before?.url !== after?.url || state.internalPage !== previousInternalPage
        || (after?.isLoading && !before?.isLoading)) {
      pendingFind = undefined;
      findCount.textContent = '0 of 0';
      run(window.browser.stopFind());
    }
  }
  const switchedHome = desktopTabs && previousInternalPage === 'home'
    && state.internalPage === 'home' && browserState.activeTabId !== state.activeTabId;
  if (tabPhotos.size) {
    const openTabs = new Set(state.tabs.map((tab) => tab.id));
    for (const id of tabPhotos.keys()) if (!openTabs.has(id)) tabPhotos.delete(id);
  }
  const previousError = browserState.error;
  browserState = state;
  const protectedBadge = document.querySelector('#private-badge');
  if (protectedBadge && state.protectedSession) protectedBadge.textContent = 'Protected';
  toast.setAttribute('aria-live', isWebPageActive(state) ? 'off' : 'polite');
  if (state.internalPage !== 'home') {
    window.clearInterval(clockTimer);
    window.clearInterval(wallpaperTimer);
  }
  document.body.classList.toggle('fullscreen', Boolean(state.isFullScreen));
  document.body.classList.toggle(
    'fullscreen-chrome-hidden',
    Boolean(!isMac && state.isFullScreen && !state.fullscreenChromeVisible && !state.internalPage && findBar.hidden),
  );
  renderTabs();
  renderShieldsButton();
  const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
  applySiteReactiveTheme(activeTab);
  if (activeTab && document.activeElement !== addressInput) {
    addressInput.value = activeTab.url;
  }
  backButton.disabled = !state.canGoBack;
  forwardButton.disabled = !state.canGoForward;
  backButton.title = isMac ? 'Back · ⌘[' : 'Back · Alt+Left';
  backButton.setAttribute('aria-label', 'Go back');
  backButton.setAttribute('aria-keyshortcuts', isMac ? 'Meta+[' : 'Alt+ArrowLeft');
  forwardButton.title = isMac ? 'Forward · ⌘]' : 'Forward · Alt+Right';
  forwardButton.setAttribute('aria-label', 'Go forward');
  forwardButton.setAttribute('aria-keyshortcuts', isMac ? 'Meta+]' : 'Alt+ArrowRight');
  const reloadButton = document.querySelector('#reload');
  const canStop = Boolean(activeTab?.isLoading && !activeTab.internalPage);
  setIcon(reloadButton, canStop ? 'stop' : 'reload');
  reloadButton.title = canStop ? 'Stop loading · Esc' : isMac ? 'Reload page · ⌘R' : 'Reload page · F5 or Ctrl+R';
  reloadButton.setAttribute('aria-label', canStop ? 'Stop loading' : 'Reload page');
  reloadButton.setAttribute('aria-keyshortcuts', canStop ? 'Escape' : isMac ? 'Meta+R' : 'F5 Control+R');
  bookmarkButton.disabled = !activeTab || Boolean(activeTab.internalPage || activeTab.error);
  setIcon(bookmarkButton, activeTab?.isBookmarked ? 'starFilled' : 'star');
  bookmarkButton.title = (activeTab?.isBookmarked ? 'Remove bookmark' : 'Bookmark this page') + (isMac ? ' · ⌘D' : ' · Ctrl+D');
  bookmarkButton.setAttribute('aria-label', activeTab?.isBookmarked ? 'Remove bookmark' : 'Bookmark this page');
  bookmarkButton.setAttribute('aria-pressed', String(Boolean(activeTab?.isBookmarked)));
  bookmarkButton.setAttribute('aria-keyshortcuts', isMac ? 'Meta+D' : 'Control+D');
  const pageProtocol = (() => {
    try { return new URL(activeTab?.url || '').protocol; } catch { return ''; }
  })();
  const security = pageProtocol === 'https:'
    ? { state: 'secure', icon: 'lock', label: 'Secure connection (HTTPS)' }
    : pageProtocol === 'http:'
      ? { state: 'insecure', icon: 'warning', label: 'Not secure (HTTP)' }
      : pageProtocol === 'view-source:'
        ? { state: 'internal', icon: 'info', label: 'Page source' }
        : { state: 'internal', icon: 'globe', label: 'Browser or local page' };
  secureMark.dataset.security = security.state;
  secureMark.title = security.label;
  secureMark.setAttribute('role', 'img');
  secureMark.setAttribute('aria-label', security.label);
  secureMark.removeAttribute('aria-hidden');
  setIcon(secureMark, security.icon);
  if (state.internalPage !== previousInternalPage) {
    internalPageMotion?.cancel();
    internalPageMotion = null;
  }
  internalPage.hidden = !state.internalPage;
  if (!state.internalPage && settingsPageEvents) {
    disposeSettings();
    internalPage.replaceChildren();
  }
  if (switchedHome) renderStartPageContent(true);
  const tabSearchChanged = state.internalPage === 'tab-search'
    && getTabSearchSignature() !== tabSearchSignature;
  if (state.internalPage && (
    state.internalPage !== previousInternalPage
    || (state.internalPage === 'error' && state.error !== previousError)
    || tabSearchChanged
  )) {
    renderInternalPage(state.internalPage, tabSearchChanged && state.internalPage === previousInternalPage);
    applyPendingSearch();
    if (state.internalPage !== previousInternalPage && state.internalPage !== 'home'
      && !document.body.classList.contains('reduce-motion')) {
      const style = window.getComputedStyle(internalPage);
      internalPageMotion = internalPage.animate([{ opacity: .62 }, { opacity: 1 }], {
        duration: Number.parseFloat(style.getPropertyValue('--motion-popover')),
        easing: style.getPropertyValue('--ease-out').trim(),
      });
    }
  }
  renderWindowControls();
}

function getTabSearchSignature() {
  return JSON.stringify({
    tabs: browserState.tabs.map(({ id, title, url }) => [id, title, url]),
    recentlyClosedTabs: browserState.recentlyClosedTabs || [],
  });
}

let themeTransitionTimer;

function applyAppearance(animate = false) {
  const settings = library.settings;
  if (isMac) document.body.dataset.glass = settings.macGlass || 'balanced';
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const requestedTheme = settings.theme;
  const resolvedTheme = requestedTheme === 'system'
    ? (systemDark ? 'night' : 'daylight')
    : requestedTheme === 'dark' ? 'night' : requestedTheme === 'light' ? 'daylight' : requestedTheme;
  const useDark = ['night', 'aurora', 'ember', 'green'].includes(resolvedTheme)
    || (resolvedTheme === 'high-contrast' && systemDark);
  const highContrast = settings.highContrast || resolvedTheme === 'high-contrast';
  for (const name of ['daylight', 'night', 'aurora', 'ember', 'green']) {
    document.body.classList.toggle(`palette-${name}`, resolvedTheme === name);
  }
  document.body.classList.toggle('theme-dark', useDark);
  document.body.classList.toggle('ambient-off', !settings.ambient);
  document.body.classList.toggle('density-compact', settings.density === 'compact');
  document.body.classList.toggle('reduce-motion', Boolean(settings.reduceMotion) || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (document.body.classList.contains('reduce-motion')) internalPageMotion?.cancel();
  document.body.classList.toggle('reduce-effects', Boolean(settings.reduceEffects));
  document.body.classList.toggle('roundness-sharp', settings.roundness === 'sharp');
  document.body.classList.toggle('roundness-round', settings.roundness === 'round');
  document.body.classList.toggle('high-contrast', Boolean(highContrast));
  if (!highContrast && settings.accentMode !== 'theme') {
    document.body.style.setProperty('--accent', settings.accent);
    document.body.style.setProperty('--text-on-accent', textColorForAccent(settings.accent));
    document.body.style.setProperty('--accent-hover', `color-mix(in srgb, ${settings.accent} 88%, ${useDark ? '#080d16' : '#263552'})`);
    document.body.style.setProperty('--accent-soft', `color-mix(in srgb, ${settings.accent} 16%, transparent)`);
  } else {
    document.body.style.removeProperty('--accent');
    document.body.style.removeProperty('--text-on-accent');
    document.body.style.removeProperty('--accent-hover');
    document.body.style.removeProperty('--accent-soft');
  }
  if (animate && !document.body.classList.contains('reduce-motion')) {
    document.body.classList.add('theme-transition');
    window.clearTimeout(themeTransitionTimer);
    themeTransitionTimer = window.setTimeout(() => document.body.classList.remove('theme-transition'), 240);
  }
}

function wallpaperAccentFromRgb(red, green, blue) {
  const r = red / 255, g = green / 255, b = blue / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  hue = (hue * 60 + 360) % 360;
  const saturation = Math.min(.76, Math.max(.48, delta));
  const lightness = .55;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = hue / 60;
  const second = chroma * (1 - Math.abs(section % 2 - 1));
  let channels;
  if (section < 1) channels = [chroma, second, 0];
  else if (section < 2) channels = [second, chroma, 0];
  else if (section < 3) channels = [0, chroma, second];
  else if (section < 4) channels = [0, second, chroma];
  else if (section < 5) channels = [second, 0, chroma];
  else channels = [chroma, 0, second];
  const match = lightness - chroma / 2;
  return `#${channels.map((channel) => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function textColorForAccent(hex) {
  const channels = hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16) / 255);
  const luminance = channels
    .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722].at(index), 0);
  const whiteContrast = 1.05 / (luminance + .05);
  const darkContrast = (luminance + .05) / .054;
  return whiteContrast >= darkContrast ? '#ffffff' : '#101522';
}

function parseColorRgb(rawColor) {
  if (typeof rawColor !== 'string') return null;
  const trimmed = rawColor.trim();
  const hexMatch = trimmed.match(/^#([a-f\d]{3}|[a-f\d]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1].length === 3
      ? hexMatch[1].split('').map((c) => c + c).join('')
      : hexMatch[1];
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const rgb = trimmed.match(/^rgba?\(([^()]*)\)$/i);
  if (!rgb) return null;
  const components = rgb[1].split(',').map(value => value.trim());
  if (components.length !== 3 && components.length !== 4) return null;
  if (!components.every(value => /^[\d.]+$/.test(value) && Number.isFinite(Number(value)))) return null;
  if (components.length === 4 && Number(components[3]) < 0.25) return null;
  return components.slice(0, 3).map(value => Math.max(0, Math.min(255, Math.round(Number(value)))));
}

let sitePaletteKey = null;
let sitePaletteResetTimer = null;

function setSitePalette(rgb) {
  const key = rgb?.join(' ') ?? null;
  if (key === sitePaletteKey) return;
  sitePaletteKey = key;
  document.body.classList.toggle('site-reactive', Boolean(rgb));
  const style = browserChrome.style;
  if (!rgb) {
    style.removeProperty('--site-bg');
    style.removeProperty('--site-strip-bg');
    style.removeProperty('--site-address-bg');
    return;
  }

  const luminance = rgb
    .map((channel) => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    })
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722].at(index), 0);
  const darkSite = luminance < .32;
  const stripTint = darkSite ? [8, 8, 8] : [20, 17, 14];
  const strip = rgb.map((channel, index) => Math.max(0, channel - stripTint.at(index))).join(' ');
  style.setProperty('--site-bg', `rgb(${key})`);
  style.setProperty('--site-strip-bg', `rgb(${strip})`);
  style.setProperty('--site-address-bg', darkSite
    ? 'color-mix(in srgb, white 12%, var(--site-bg))'
    : 'color-mix(in srgb, black 8%, var(--site-bg))');
}

function applySiteReactiveTheme(activeTab) {
  const { adaptiveTheme, highContrast, theme } = library.settings;
  const eligible = adaptiveTheme !== false && !highContrast && theme !== 'high-contrast'
    && activeTab && !activeTab.internalPage && !activeTab.error;
  const rgb = eligible ? parseColorRgb(activeTab.themeColor) : null;
  if (eligible && !rgb && !activeTab.isLoading && sitePaletteKey) {
    // A load-stop update can arrive just ahead of a page's sampled color.
    sitePaletteResetTimer ??= window.setTimeout(() => {
      sitePaletteResetTimer = null;
      setSitePalette(null);
    }, 120);
    return;
  }

  window.clearTimeout(sitePaletteResetTimer);
  sitePaletteResetTimer = null;
  // Keep the last visible palette until a navigating web tab provides its own.
  if (!eligible || rgb || !activeTab.isLoading) setSitePalette(rgb);
}


async function updateWallpaperAccent(photoId) {
  const wallpaper = library.startPage;
  let accent = [...wallpaperCatalog.photos, ...wallpaperCatalog.colors].find(({ id }) => id === (photoId || wallpaper.wallpaper))?.accent || '#7b6cff';
  if (wallpaper.wallpaper === 'custom' && wallpaper.wallpaperUrl?.startsWith('file:')) {
    try {
      const image = new Image();
      image.src = wallpaper.wallpaperUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, 24, 24);
      const pixels = context.getImageData(0, 0, 24, 24).data;
      let red = 0, green = 0, blue = 0, samples = 0;
      for (let index = 0; index < pixels.length; index += 16) {
        red += pixels.at(index);
        green += pixels[index + 1];
        blue += pixels[index + 2];
        samples += 1;
      }
      if (samples) accent = wallpaperAccentFromRgb(red / samples, green / samples, blue / samples);
    } catch (error) {
      console.warn('Could not sample the local wallpaper; keeping the current accent.', error);
      return;
    }
  }
  if (accent !== library.settings.accent) await window.browser.updateSettings({ accent });
}

async function setWallpaperAccentMode() {
  await saveSetting({ accentMode: 'wallpaper' });
  await updateWallpaperAccent();
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (library.settings.theme === 'system' || library.settings.theme === 'high-contrast') applyAppearance(true);
});
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => applyAppearance());

function setLibrary(data) {
  const previousLibrary = library;
  library = data;
  if (Array.isArray(data.downloads)) {
    downloadsPayload = { ...downloadsPayload, downloads: data.downloads };
  }
  applyAppearance(previousLibrary.settings.theme !== library.settings.theme);
  applySiteReactiveTheme(browserState.tabs.find((tab) => tab.id === browserState.activeTabId));
  renderBookmarksBar();
  updatePrivacyStats();
  renderShieldsButton();
  const changedHistory = JSON.stringify(previousLibrary.history) !== JSON.stringify(library.history);
  const changedBookmarks = JSON.stringify(previousLibrary.bookmarks) !== JSON.stringify(library.bookmarks);
  const changedSettings = JSON.stringify(previousLibrary.settings) !== JSON.stringify(library.settings);
  if (library.settings.accentMode === 'wallpaper' && (
    previousLibrary.startPage?.wallpaper !== library.startPage.wallpaper
    || previousLibrary.startPage?.wallpaperUrl !== library.startPage.wallpaperUrl
  )) void updateWallpaperAccent();
  const changedExtensions = JSON.stringify(previousLibrary.extensions) !== JSON.stringify(library.extensions)
    || previousLibrary.extensionSupportRestartRequired !== library.extensionSupportRestartRequired;
  if (previousLibrary.startPage?.rotateWallpapers !== library.startPage.rotateWallpapers) {
    tabPhotos.clear();
    remainingPhotos = [];
    lastPhoto = undefined;
  }
  const startPageDisplay = (startPage) => startPage && JSON.stringify({
    wallpaper: startPage.wallpaper,
    rotateWallpapers: startPage.rotateWallpapers,
    wallpaperUrl: startPage.wallpaperUrl,
    layout: startPage.layout,
    greetingName: startPage.greetingName,
    showGreeting: startPage.showGreeting,
    showClock: startPage.showClock,
    use24Hour: startPage.use24Hour,
    showPrivacyStats: startPage.showPrivacyStats,
    showShortcuts: startPage.showShortcuts,
    widgets: startPage.widgets,
    widgetSizes: startPage.widgetSizes,
    shortcuts: startPage.shortcuts,
  });
  const changedStartPageDisplay = startPageDisplay(previousLibrary.startPage) !== startPageDisplay(library.startPage);
  const pageNeedsRefresh = browserState.internalPage === 'history' ? changedHistory
    : browserState.internalPage === 'bookmarks' ? changedBookmarks
      : browserState.internalPage === 'shields' ? changedSettings
        : browserState.internalPage === 'extensions' ? changedExtensions
        : false;
  if (pageNeedsRefresh) {
    renderInternalPage(browserState.internalPage, true);
  }
  if (browserState.internalPage === 'settings' && changedSettings) {
    syncSettingsControls();
    syncDownloadFolderSetting();
  }
  const changedShortcuts = library.startPage?.showShortcuts && (changedHistory || changedBookmarks);
  if (browserState.internalPage === 'home' && (changedStartPageDisplay || changedShortcuts)) {
    renderStartPageContent(!previousLibrary.startPage);
  }
  if (browserState.internalPage === 'home') {
    applyStartPageVisualSettings(library.startPage);
    syncStartPageControls();
    syncHomeSearchProvider(document.querySelector('.home-search-provider'));
  }
}

function syncSettingsControls() {
  const page = internalPage;
  page.querySelectorAll('[data-setting-key]').forEach((control) => {
    const value = library.settings[control.dataset.settingKey];
    if (control.type === 'checkbox') control.checked = Boolean(value);
    else if (value !== undefined) control.value = value;
  });
  page.querySelectorAll('[data-accent-value]').forEach((control) => {
    control.setAttribute('aria-pressed', String(library.settings.accentMode === 'custom' && library.settings.accent.toLowerCase() === control.dataset.accentValue));
  });
  page.querySelectorAll('[data-accent-mode-option]').forEach((control) => {
    control.setAttribute('aria-pressed', String(library.settings.accentMode === control.dataset.accentModeOption));
  });
  const selectedTheme = library.settings.theme === 'light' ? 'daylight' : library.settings.theme === 'dark' ? 'night' : library.settings.theme;
  page.querySelectorAll('[data-theme-option]').forEach((control) => {
    control.setAttribute('aria-pressed', String(control.dataset.themeOption === selectedTheme));
  });
}

let scheduledBrowserState;
let stateRenderScheduled = false;
window.browser.onState((state) => {
  scheduledBrowserState = state;
  if (stateRenderScheduled) return;
  stateRenderScheduled = true;
  requestAnimationFrame(() => {
    stateRenderScheduled = false;
    if (scheduledBrowserState) renderState(scheduledBrowserState);
  });
});
window.browser.onLibrary(setLibrary);
window.browser.onBookmarkState(({ bookmarks, settings }) => {
  setLibrary({ ...library, bookmarks, settings });
});
window.browser.onShortcuts((data) => {
  setLibrary({ ...library, startPage: { ...library.startPage, ...data } });
});
window.browser.onError(showToast);
window.browser.onUpdateStatus(renderUpdateStatus);
window.browser.onDownloads((payload) => {
  downloadsPayload = payload;
  syncDownloadFolderSetting();
  if (browserState.internalPage === 'downloads') renderInternalPage('downloads', true);
});
window.browser.isPrivateWindow().then((priv) => {
  isPrivateWindow = Boolean(priv);
  document.body.classList.toggle('theme-private', isPrivateWindow);
  if (isPrivateWindow && !document.querySelector('#private-badge')) {
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.id = 'private-badge';
    badge.title = 'Lock this private window';
    badge.setAttribute('aria-label', badge.title);
    badge.onclick = () => run(window.browser.security('lock'));
    badge.className = 'private-badge';
    badge.textContent = browserState.protectedSession ? 'Protected' : 'Private';
    document.querySelector('.toolbar')?.insertBefore(badge, document.querySelector('#bookmark'));
  }
}).catch(() => {});
window.browser.getLibrary().then(setLibrary).catch((error) => {
  showToast(error.message || 'Browser data could not be loaded.');
});

window.browser.onFocusAddress(() => {
  addressInput.focus();
  addressInput.select();
});
window.browser.onFocusBookmarks(() => bookmarksBar.querySelector('button')?.focus());
window.browser.onShowFind(() => openFindBar());
window.browser.onFindNext((options) => submitFind(options?.reverse !== true, false));
window.browser.onFindResult(async (result) => {
  const request = pendingFind;
  if (!request || await request.catch(() => null) !== result.requestId || request !== pendingFind || findBar.hidden) return;
  findCount.textContent = `${result.activeMatchOrdinal || 0} of ${result.matchCount || 0}`;
});
window.browser.onFindClosed(() => {
  pendingFind = undefined;
  findBar.hidden = true;
  document.body.classList.remove('find-open');
  findCount.textContent = '0 of 0';
});
window.browser.onClearData(() => confirmClearData());
window.browser.onFocusCycle((options) => cycleChromeFocus(options?.reverse));
window.browser.onFocusInternalPage(() => {
  const heading = internalPage.querySelector('h1');
  if (heading) heading.focus();
  else internalPage.focus();
});
window.browser.onScrollInternal((anchorId) => {
  if (!anchorId) return;
  document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

const gestureStage = typeof window.createDinoGestureStage === 'function'
  ? window.createDinoGestureStage(document.querySelector('#gesture-stage'))
  : null;
window.browser.onGestureFrame?.((frame) => {
  gestureStage?.update(frame);
});
window.browser.onGestureStats?.((stats) => {
  if (stats && typeof stats === 'object') {
    window.__dinoGestureStats = stats;
  }
});

let internalLastKeyAt = 0;
let internalComposing = false;
let internalMouseDown = false;
internalPage.addEventListener('keydown', (event) => {
  if (event.isTrusted && !['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) {
    internalLastKeyAt = Date.now();
  }
}, { passive: true });
internalPage.addEventListener('compositionstart', () => { internalComposing = true; }, { passive: true });
internalPage.addEventListener('compositionend', () => { internalComposing = false; internalLastKeyAt = Date.now(); }, { passive: true });
internalPage.addEventListener('mousedown', () => { internalMouseDown = true; }, { passive: true });
window.addEventListener('mouseup', () => { internalMouseDown = false; }, { passive: true });
internalPage.addEventListener('wheel', (event) => {
  const { deltaMode } = event;
  if (browserState.internalPage !== 'home' || !event.isTrusted || deltaMode > 1) return;
  if (Math.abs(event.deltaX) < 1 && Math.abs(event.deltaY) < 1) return;
  if (document.querySelector('dialog[open]')) return;
  window.browser.sendGestureWheel?.({
    t: Date.now(),
    dx: event.deltaX,
    dy: event.deltaY,
    deltaMode,
    pointerY: Math.max(0, event.clientY - internalPage.getBoundingClientRect().top),
    viewWidth: internalPage.clientWidth || window.innerWidth,
    ctrl: Boolean(event.ctrlKey),
    shift: Boolean(event.shiftKey),
    alt: Boolean(event.altKey),
    meta: Boolean(event.metaKey),
    isTrusted: true,
    defaultPrevented: Boolean(event.defaultPrevented),
    pageConsumed: false,
    composing: internalComposing,
    lastKeyAt: internalLastKeyAt,
    mouseDown: internalMouseDown,
    fullscreen: false,
    hasSensitiveInput: false,
  });
}, { passive: true });

function openGestureTestDialog() {
  const existing = document.querySelector('dialog.gesture-test-dialog');
  if (existing?.open) {
    existing.querySelector('.gesture-test-pad')?.focus();
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'modal-dialog gesture-test-dialog';
  dialog.setAttribute('aria-labelledby', 'gesture-setup-title');
  const title = document.createElement('h2');
  title.id = 'gesture-setup-title';
  title.textContent = 'Set up gestures';
  const desc = document.createElement('p');
  desc.className = 'modal-description';
  desc.textContent = 'Try four comfortable two-finger swipes over the pad. Dino will suggest settings you can review before saving.';

  const pad = document.createElement('div');
  pad.className = 'gesture-test-pad';
  pad.tabIndex = 0;
  pad.setAttribute('aria-label', 'Gesture test pad');
  pad.setAttribute('aria-describedby', 'gesture-setup-direction');
  const direction = document.createElement('strong');
  direction.id = 'gesture-setup-direction';
  direction.setAttribute('aria-live', 'polite');
  const progress = document.createElement('span');
  progress.className = 'gesture-setup-progress';
  pad.append(progress, direction);

  const feedback = document.createElement('p');
  feedback.className = 'gesture-test-telemetry';
  feedback.setAttribute('role', 'status');
  const help = document.createElement('p');
  help.className = 'modal-description';
  help.textContent = isMac ? 'Check Trackpad in System Settings. Use ⌘[ and ⌘] to go back and forward.'
    : 'If the pad detects nothing, check your Windows touchpad settings. Mouse Back and Forward buttons and Alt+Left or Alt+Right still work.';
  let recommendation = null;
  let accepting = false;
  let closed = false;
  let requestVersion = 0;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'secondary-button';
  closeBtn.type = 'button';
  closeBtn.textContent = 'Close';
  const resetBtn = document.createElement('button');
  resetBtn.className = 'secondary-button';
  resetBtn.type = 'button';
  resetBtn.textContent = 'Start over';
  const applyBtn = document.createElement('button');
  applyBtn.className = 'primary-button';
  applyBtn.type = 'button';
  applyBtn.textContent = 'Apply recommendation';
  applyBtn.hidden = true;

  const inputLabels = {
    pixel: 'Precise scroll detected.',
    line: 'Line-based scroll detected.',
    command: 'Back or Forward command detected.',
    page: 'Page-based scroll detected.',
  };
  const feedbackLabels = {
    modifier: 'Release any modifier keys and try again.',
    unsupported: 'This scroll input cannot drive the swipe animation.',
    horizontal: 'Try swiping more horizontally.',
    direction: 'Try swiping in the direction shown above.',
    longer: 'Try a slightly longer, continuous swipe.',
    'too-long': 'Lift your fingers, pause, and try a shorter swipe.',
  };

  function showStatus(status) {
    if (!dialog.open || !status) return;
    progress.textContent = `${status.trialCount} of ${status.totalTrials} swipes detected`;
    accepting = Boolean(status.direction);
    recommendation = status.recommendation;
    applyBtn.hidden = !recommendation;
    if (status.direction) {
      direction.textContent = status.direction === 'back' ? 'Swipe right for Back →' : '← Swipe left for Forward';
      feedback.textContent = [inputLabels[status.lastInput], feedbackLabels[status.feedback]].filter(Boolean).join(' ')
        || 'Waiting for input…';
    } else if (recommendation) {
      const levels = { low: 'Low', normal: 'Normal', high: 'High' };
      direction.textContent = `Recommended sensitivity: ${levels[recommendation.swipeSensitivity]}`;
      feedback.textContent = recommendation.swipeLegacyLineScroll
        ? 'Enable Legacy touchpad compatibility for the line-based input you used.'
        : 'Use standard two-finger swipe input with the recommended sensitivity.';
    } else {
      direction.textContent = status.commandOnly ? 'Back and Forward commands work' : 'No single sensitivity fit all four swipes';
      feedback.textContent = status.commandOnly
        ? 'Your input sends navigation commands. No settings changes are needed.'
        : 'Try again using one input device and four swipes at your normal speed.';
    }
  }

  async function restart() {
    const version = ++requestVersion;
    accepting = false;
    recommendation = null;
    applyBtn.hidden = true;
    progress.textContent = '';
    direction.textContent = 'Getting the test pad ready…';
    feedback.textContent = '';
    try {
      const status = await window.browser.setGestureCalibration(true);
      if (closed || version !== requestVersion) return;
      showStatus(status);
      pad.focus();
    } catch {
      direction.textContent = 'Gesture setup could not start';
      feedback.textContent = 'Close this dialog and try again.';
    }
  }

  pad.addEventListener('wheel', (event) => {
    if (!accepting || !event.isTrusted) return;
    const { deltaMode, deltaX, deltaY } = event;
    event.preventDefault();
    window.browser.measureGestureCalibration({
      deltaMode, dx: deltaX, dy: deltaY,
      viewWidth: window.innerWidth,
      ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey, meta: event.metaKey,
      isTrusted: true,
    });
  }, { passive: false });

  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  actions.append(closeBtn, resetBtn, applyBtn);
  dialog.append(title, desc, pad, feedback, help, actions);
  document.body.append(dialog);

  const removeStatusListener = window.browser.onGestureCalibration(showStatus);
  dialog.addEventListener('close', () => {
    closed = true;
    removeStatusListener();
    void window.browser.setGestureCalibration(false).catch(() => {});
    dialog.remove();
  }, { once: true });
  closeBtn.addEventListener('click', () => dialog.close());
  resetBtn.addEventListener('click', () => void restart());
  applyBtn.addEventListener('click', async () => {
    if (!recommendation || applyBtn.disabled) return;
    applyBtn.disabled = true;
    resetBtn.disabled = true;
    try {
      await saveSetting(recommendation);
      dialog.close();
    } catch {
      if (!closed) {
        feedback.textContent = 'Dino could not save the recommendation. Try again.';
        applyBtn.disabled = false;
        resetBtn.disabled = false;
      }
    }
  });

  dialog.showModal();
  void restart();
}
tabsElement.addEventListener('wheel', (event) => {
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    tabsElement.scrollLeft += event.deltaY;
    event.preventDefault();
  }
}, { passive: false });
newTabButton.addEventListener('auxclick', (event) => {
  if (event.button === 1) {
    event.preventDefault();
    run(window.browser.newTab(undefined, 'middle'));
  }
});
let pendingSearch;
function applyPendingSearch() {
  if (!pendingSearch || browserState.activeTabId !== pendingSearch.id || browserState.internalPage !== pendingSearch.page) return;
  const input = internalPage.querySelector('.page-search');
  if (!input) return;
  input.value = pendingSearch.query;
  pendingSearch = null;
  input.dispatchEvent(new window.Event('input'));
  input.focus();
}

function submitAddress(value) {
  const match = /^@(tabs|history|bookmarks)(?=\s|$)/i.exec(value.trim());
  if (!match) return run(window.browser.navigate(value));
  const name = match[1].toLowerCase();
  const page = name === 'tabs' ? 'tab-search' : name;
  const query = value.trim().slice(match[0].length).trim();
  if (isPrivateWindow) return showToast('Local library search is available in a regular window.');
  run(window.browser.openInternal(page).then(id => {
    pendingSearch = { id, page, query };
    applyPendingSearch();
    window.setTimeout(() => { if (pendingSearch?.id === id) pendingSearch = null; }, 10000);
  }));
}
document.querySelector('#address-form').addEventListener('submit', (event) => {
  event.preventDefault();
  submitAddress(addressInput.value);
  addressInput.blur();
  if (browserState.isFullScreen) run(window.browser.setFullscreenChrome(false));
});
addressInput.addEventListener('pointerdown', () => {
  window.browser.focusChrome();
  if (document.activeElement !== addressInput) {
    addressInput.focus();
  }
});
addressInput.addEventListener('focus', () => {
  window.browser.focusChrome();
});
addressInput.addEventListener('keydown', (event) => {
  if (event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return;
  if (/^@(tabs|history|bookmarks)(?:\s|$)/i.test(addressInput.value.trim())) {
    event.preventDefault();
    submitAddress(addressInput.value);
    return;
  }
  if (event.altKey && addressInput.value.trim()) {
    event.preventDefault();
    run(window.browser.newTab(addressInput.value));
  } else if (event.ctrlKey && !event.altKey && addressInput.value.trim() && !/\s/.test(addressInput.value.trim()) && !addressInput.value.includes('.')) {
    event.preventDefault();
    const candidate = `${addressInput.value.trim()}.com`;
    addressInput.value = candidate;
    run(window.browser.navigate(candidate));
  }
});
findQuery.addEventListener('input', () => submitFind(true, true));
findMatchCase.addEventListener('change', () => submitFind(true, true));
document.querySelector('#find-previous').addEventListener('click', () => submitFind(false, false));
document.querySelector('#find-next').addEventListener('click', () => submitFind(true, false));
document.querySelector('#find-close').addEventListener('click', () => closeFindBar());
findQuery.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    submitFind(!event.shiftKey, false);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeFindBar();
  }
});
for (const button of [bookmarkButton, shieldsButton, extensionsButton, menuButton]) {
  button.addEventListener('pointerdown', () => {
    closingToolbarMenuButton = button.getAttribute('aria-expanded') === 'true' ? button : null;
  });
}
shieldsButton.addEventListener('click', () => {
  openToolbarMenu(shieldsButton, 372, window.browser.showShieldsMenu);
});
extensionsButton.addEventListener('click', () => {
  openToolbarMenu(extensionsButton, 356, window.browser.showExtensionsMenu);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'F6') {
    event.preventDefault();
    cycleChromeFocus(event.shiftKey);
    return;
  }
  const drawer = document.querySelector('#customize-drawer');
  if (event.key === 'Escape' && drawer && !drawer.hidden) {
    closeCustomizeDrawer();
    event.stopImmediatePropagation();
    return;
  }
  if (event.key === 'Tab' && drawer && !drawer.hidden) {
    const focusable = [...drawer.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
    return;
  }
});
function bindNavHistoryButton(button, direction, action) {
  let holdTimer = null;
  let suppressClick = false;
  const openMenu = () => {
    const rect = button.getBoundingClientRect();
    run(window.browser.showNavHistoryMenu(direction, {
      x: Math.round(rect.left),
      y: Math.round(rect.bottom + 2),
    }));
  };
  button.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || button.disabled) return;
    suppressClick = false;
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      suppressClick = true;
      openMenu();
    }, 380);
  });
  const clearHold = () => {
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };
  button.addEventListener('mouseup', clearHold);
  button.addEventListener('mouseleave', clearHold);
  button.addEventListener('contextmenu', (event) => {
    if (button.disabled) return;
    event.preventDefault();
    clearHold();
    openMenu();
  });
  button.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    run(action());
  });
}

bindNavHistoryButton(backButton, 'back', () => window.browser.back());
bindNavHistoryButton(forwardButton, 'forward', () => window.browser.forward());
document.querySelector('#reload').addEventListener('click', () => {
  const activeTab = browserState.tabs.find((tab) => tab.id === browserState.activeTabId);
  run(activeTab?.isLoading ? window.browser.stop() : window.browser.reload());
});
bookmarkButton.addEventListener('click', () => {
  openToolbarMenu(bookmarkButton, 364, window.browser.showBookmarkPanel);
});
menuButton.addEventListener('click', () => {
  openToolbarMenu(menuButton, 306, window.browser.showBrowserMenu);
});
window.browser.onToolbarMenuClosed((kind) => {
  // eslint-disable-next-line security/detect-object-injection -- Fixed set of toolbar buttons.
  const button = {
    bookmark: bookmarkButton,
    browser: menuButton,
    shields: shieldsButton,
    extensions: extensionsButton,
  }[kind];
  button?.setAttribute('aria-expanded', 'false');
});
document.querySelector('#window-minimize').addEventListener('click', () => run(window.browser.minimize()));
document.querySelector('#window-maximize').addEventListener('click', () => run(window.browser.toggleMaximize()));
document.querySelector('#window-close').addEventListener('click', () => run(window.browser.closeWindow()));
document.querySelector('.tab-strip').addEventListener('dblclick', (event) => {
  if (!event.target.closest('button, .tab')) {
    run(window.browser.toggleMaximize());
  }
});
browserChrome.addEventListener('mouseenter', () => {
  if (!isMac && browserState.isFullScreen && !browserState.fullscreenChromeVisible && isWebPageActive()) {
    run(window.browser.setFullscreenChrome(true));
  }
});
browserChrome.addEventListener('mouseleave', () => {
  if (
    !isMac && browserState.isFullScreen
    && browserState.fullscreenChromeVisible
    && isWebPageActive()
    && findBar.hidden
    && !browserChrome.contains(document.activeElement)
  ) {
    run(window.browser.setFullscreenChrome(false));
  }
});
