'use strict';

const { randomUUID } = require('node:crypto');

const INTERNAL_PAGE_TITLES = {
  home: 'New tab',
  history: 'History',
  bookmarks: 'Bookmarks',
  settings: 'Settings',
  shields: 'Shields & privacy',
  extensions: 'Extensions',
  downloads: 'Downloads',
  about: 'About',
  'tab-search': 'Tab search',
};

function makeEntryId() {
  return randomUUID();
}

function getInternalTitle(page) {
  return Object.getOwnPropertyDescriptor(INTERNAL_PAGE_TITLES, page)?.value || (page ? page[0].toUpperCase() + page.slice(1) : 'New tab');
}

function getInternalUrl(page) {
  return page === 'home' ? '' : `browser://${page}`;
}

function createInternalEntry(page = 'home', extras = {}) {
  return {
    uid: extras.uid || makeEntryId(),
    kind: 'internal',
    page,
    url: getInternalUrl(page),
    title: extras.title || getInternalTitle(page),
    favicon: null,
    wcIndex: null,
  };
}

function createWebEntry(url, extras = {}) {
  return {
    uid: extras.uid || makeEntryId(),
    kind: 'web',
    page: null,
    url: typeof url === 'string' ? url : '',
    title: typeof extras.title === 'string' && extras.title ? extras.title : (url || 'Loading…'),
    favicon: extras.favicon || null,
    wcIndex: Number.isInteger(extras.wcIndex) ? extras.wcIndex : 0,
  };
}

function createNavState(options = {}) {
  if (Array.isArray(options.timeline) && options.timeline.length > 0) {
    const timeline = options.timeline.map((item) => (
      item.kind === 'internal'
        ? createInternalEntry(item.page || 'home', item)
        : createWebEntry(item.url, item)
    ));
    const cursor = Number.isInteger(options.cursor)
      ? Math.max(0, Math.min(timeline.length - 1, options.cursor))
      : timeline.length - 1;
    return {
      timeline,
      cursor,
      pendingTargetCursor: null,
      targetRevision: 0,
      reconciledRevision: -1,
      reconcileAttempts: 0,
      optimisticUrl: null,
      optimisticTitle: null,
    };
  }
  if (options.initialUrl) {
    return {
      timeline: [createWebEntry(options.initialUrl, { title: options.initialTitle, wcIndex: 0 })],
      cursor: 0,
      pendingTargetCursor: null,
      targetRevision: 0,
      reconciledRevision: -1,
      reconcileAttempts: 0,
      optimisticUrl: null,
      optimisticTitle: null,
    };
  }
  const page = options.initialInternalPage || 'home';
  return {
    timeline: [createInternalEntry(page)],
    cursor: 0,
    pendingTargetCursor: null,
    targetRevision: 0,
    reconciledRevision: -1,
    reconcileAttempts: 0,
    optimisticUrl: null,
    optimisticTitle: null,
  };
}

function readWcHistory(contents) {
  if (!contents || contents.isDestroyed()) return { entries: [], activeIndex: -1 };
  const nh = contents.navigationHistory;
  if (nh && typeof nh.getAllEntries === 'function') {
    const entries = nh.getAllEntries();
    return {
      entries: Array.isArray(entries) ? entries : [],
      activeIndex: typeof nh.getActiveIndex === 'function' ? nh.getActiveIndex() : 0,
    };
  }
  return { entries: [{ url: contents.getURL(), title: contents.getTitle() }], activeIndex: 0 };
}

function rebasePrunedWebEntries(nav, entries, activeIndex) {
  const current = nav.timeline[nav.cursor];
  if (current?.kind !== 'web' || current.wcIndex !== activeIndex || activeIndex !== entries.length - 1 || activeIndex < 1) return;
  const prior = nav.timeline.slice(0, nav.cursor + 1);
  const predecessor = prior.find((entry) => entry.kind === 'web' && entry.wcIndex === activeIndex - 1);
  if (!predecessor || predecessor.url === entries[activeIndex - 1].url) return;

  // Chromium may evict an older entry while appending at its history limit, leaving the active index unchanged.
  // Match the retained prefix in order before shifting any indices or removing entries from the UI timeline.
  const indexes = new Map();
  let index = activeIndex - 1;
  for (let i = prior.length - 1; i >= 0 && index >= 0; i -= 1) {
    const entry = prior.at(i);
    if (entry.kind === 'web' && entry.url === entries.at(index).url) indexes.set(entry, index--);
  }
  if (index !== -1 || !indexes.has(current)) return;
  nav.timeline = prior.filter((entry) => entry.kind === 'internal' || indexes.has(entry));
  for (const [entry, wcIndex] of indexes) entry.wcIndex = wcIndex;
  nav.cursor = nav.timeline.length - 1;
}

class NavigationService {
  constructor(hooks = {}) {
    this.hooks = hooks;
  }

  ensureNav(tab, options = {}) {
    if (!tab.nav) {
      tab.nav = createNavState(options);
    }
    return tab.nav;
  }

  getCurrentEntry(tab) {
    if (!tab?.nav) return null;
    return tab.nav.timeline[tab.nav.cursor] || null;
  }

  getActiveIndex(tab) {
    return tab?.nav ? tab.nav.cursor : -1;
  }

  releaseUnusedView(tab) {
    if (!tab.view || tab.nav.timeline.some(entry => entry.kind === 'web')) return;
    const contents = tab.view.webContents;
    // Invalidate ownership before close can deliver late callbacks.
    tab.view = null;
    tab.topLevelUrl = tab.activeOrigin = tab.activeSiteKey = null;
    if (!contents.isDestroyed()) contents.close();
  }

  clearTabHistory(tab) {
    const current = this.getCurrentEntry(tab);
    if (!current) return;
    const contents = tab.view?.webContents;
    if (contents && !contents.isDestroyed()) contents.navigationHistory?.clear();
    if (current.kind === 'web') current.wcIndex = 0;
    tab.nav.timeline = [current];
    this.releaseUnusedView(tab);
    tab.nav.cursor = 0;
    tab.nav.pendingTargetCursor = null;
    tab.nav.optimisticUrl = null;
    tab.nav.optimisticTitle = null;
    tab.nav.targetRevision += 1;
  }

  entries(tab) {
    if (!tab?.nav) return [];
    const cur = tab.nav.cursor;
    return tab.nav.timeline.map((entry, index) => ({
      uid: entry.uid,
      index,
      active: index === cur,
      kind: entry.kind,
      page: entry.page,
      url: entry.url,
      title: entry.title,
      favicon: entry.favicon || null,
      wcIndex: entry.wcIndex,
    }));
  }

  getDropdownEntries(tab, direction) {
    if (!tab?.nav) return [];
    const { timeline, cursor } = tab.nav;
    const items = [];
    if (direction === 'back') {
      for (let i = cursor - 1; i >= 0; i -= 1) {
        const entry = timeline.at(i);
        items.push({ index: i, kind: entry.kind, page: entry.page, title: entry.title || entry.url, url: entry.url, favicon: entry.favicon || null });
      }
    } else if (direction === 'forward') {
      for (let i = cursor + 1; i < timeline.length; i += 1) {
        const entry = timeline.at(i);
        items.push({ index: i, kind: entry.kind, page: entry.page, title: entry.title || entry.url, url: entry.url, favicon: entry.favicon || null });
      }
    }
    return items;
  }

  canGoBack(tab) {
    return Boolean(tab?.nav && tab.nav.cursor > 0);
  }

  canGoForward(tab) {
    return Boolean(tab?.nav && tab.nav.cursor < tab.nav.timeline.length - 1);
  }

  goBack(tab) {
    if (!this.canGoBack(tab)) return false;
    return this.goToIndex(tab, tab.nav.cursor - 1);
  }

  goForward(tab) {
    if (!this.canGoForward(tab)) return false;
    return this.goToIndex(tab, tab.nav.cursor + 1);
  }

  getLastWebEntryBeforeOrAt(tab, index) {
    const { timeline } = tab.nav;
    for (let i = Math.min(index, timeline.length - 1); i >= 0; i -= 1) {
      if (timeline.at(i).kind === 'web') return { entry: timeline.at(i), timelineIndex: i };
    }
    return null;
  }

  syncEntryMetadata(tab, patch = {}) {
    const entry = this.getCurrentEntry(tab);
    if (!entry) return;
    if (typeof patch.url === 'string') entry.url = patch.url;
    if (typeof patch.title === 'string' && patch.title) entry.title = patch.title;
    if (patch.favicon !== undefined) entry.favicon = patch.favicon;
  }

  goToIndex(tab, targetIndex) {
    if (!tab?.nav) return false;
    const { timeline, cursor } = tab.nav;
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= timeline.length || targetIndex === cursor) {
      return false;
    }

    const target = timeline.at(targetIndex);
    // A tab can have Settings in its history while a different tab shows it.
    // Switch before changing this tab's cursor so its web page remains intact.
    if (target.kind === 'internal' && target.page === 'settings' && this.hooks.focusExistingSettings?.(tab)) {
      return true;
    }
    tab.nav.cursor = targetIndex;
    tab.nav.targetRevision += 1;
    tab.nav.reconcileAttempts = 0;

    if (target.kind === 'internal') {
      tab.nav.pendingTargetCursor = null;
      tab.nav.optimisticUrl = null;
      tab.nav.optimisticTitle = null;
      tab.kind = 'internal';
      tab.page = target.page;
      tab.url = target.url;
      tab.title = target.title || getInternalTitle(target.page);
      tab.isLoading = false;
      tab.loadingPhase = null;
      tab.error = null;
      this.hooks.showInternalEntry?.(tab, target);
      this.hooks.onStateChanged?.();
      return true;
    }

    // Target is a web entry
    tab.kind = 'web';
    tab.page = null;
    tab.error = null;
    tab.nav.optimisticUrl = target.url;
    tab.nav.optimisticTitle = target.title || target.url;
    tab.title = target.title || target.url;
    tab.url = target.url;
    tab.favicon = target.favicon || null;

    if (!tab.view || tab.view.webContents.isDestroyed()) {
      const webEntries = this.collectWebHistorySnapshot(tab);
      const targetWcIdx = target.wcIndex ?? 0;
      tab.nav.pendingTargetCursor = targetIndex;
      this.hooks.restoreWebViewHistory?.(tab, webEntries, targetWcIdx);
      this.hooks.onStateChanged?.();
      return true;
    }

    const wc = tab.view.webContents;
    const { entries: wcEntries, activeIndex: wcActive } = readWcHistory(wc);
    const targetWcIdx = Number.isInteger(target.wcIndex) ? target.wcIndex : -1;

    this.hooks.showWebEntry?.(tab, target);

    if (
      !tab.isLoading
      && tab.nav.pendingTargetCursor === null
      && targetWcIdx >= 0
      && targetWcIdx === wcActive
      && targetWcIdx < wcEntries.length
    ) {
      // Returning forward/back onto the web entry that WebContentsView is already sitting on: zero reload!
      tab.nav.pendingTargetCursor = null;
      tab.nav.optimisticUrl = null;
      tab.nav.optimisticTitle = null;
      tab.isLoading = false;
      tab.loadingPhase = null;
      tab.url = wc.getURL() || target.url;
      tab.title = target.title || wc.getTitle() || tab.url;
      this.hooks.onStateChanged?.();
      return true;
    }

    if (targetWcIdx >= 0 && targetWcIdx < wcEntries.length) {
      tab.nav.pendingTargetCursor = targetIndex;
      tab.isLoading = true;
      tab.loadingPhase = 'waiting';
      this.hooks.onStateChanged?.();
      if (wc.navigationHistory?.goToIndex) {
        wc.navigationHistory.goToIndex(targetWcIdx);
      } else {
        const offset = targetWcIdx - wcActive;
        if (offset !== 0 && wc.navigationHistory?.goToOffset) wc.navigationHistory.goToOffset(offset);
      }
      return true;
    }

    // Fallback if target entry vanished from Chromium history
    tab.nav.pendingTargetCursor = targetIndex;
    this.hooks.loadUrlInTab?.(tab, target.url);
    this.hooks.onStateChanged?.();
    return true;
  }

  prepareNavigateToWebUrl(tab, _targetUrl) {
    const nav = this.ensureNav(tab);
    const prevCursor = nav.cursor;
    const hadForward = prevCursor < nav.timeline.length - 1;
    nav.timeline.length = prevCursor + 1;
    nav.pendingTargetCursor = null;

    const precursorWeb = this.getLastWebEntryBeforeOrAt(tab, prevCursor);
    nav.optimisticUrl = null;
    nav.optimisticTitle = null;

    if (!tab.view || tab.view.webContents.isDestroyed()) {
      tab.kind = 'web';
      tab.page = null;
      tab.error = null;
      tab.title = 'Loading…';
      tab.isLoading = true;
      tab.loadingPhase = 'waiting';
      return { strategy: 'create', precursorWcIndex: -1 };
    }

    if (!precursorWeb) {
      // Tab started with internal entries only and user navigated away from an earlier web branch:
      // discard the old WebContentsView so old forward entries are completely purged.
      tab.kind = 'web';
      tab.page = null;
      tab.error = null;
      tab.title = 'Loading…';
      tab.isLoading = true;
      tab.loadingPhase = 'waiting';
      return { strategy: 'recreate', precursorWcIndex: -1 };
    }

    const wc = tab.view.webContents;
    const { entries: wcEntries, activeIndex: wcActive } = readWcHistory(wc);
    tab.kind = 'web';
    tab.page = null;
    tab.error = null;
    this.hooks.showWebEntry?.(tab);

    if (hadForward && wcActive !== precursorWeb.entry.wcIndex && wc.navigationHistory?.restore) {
      const kept = wcEntries.slice(0, precursorWeb.entry.wcIndex + 1);
      if (kept.length > 0) {
        return {
          strategy: 'restoreThenLoad',
          precursorWcIndex: precursorWeb.entry.wcIndex,
          keptEntries: kept,
        };
      }
    }

    return { strategy: 'load', precursorWcIndex: precursorWeb.entry.wcIndex };
  }

  pushInternalPage(tab, page = 'home') {
    const nav = this.ensureNav(tab);
    const current = this.getCurrentEntry(tab);
    if (current?.kind === 'internal' && current.page === page) return;
    nav.timeline.length = nav.cursor + 1;
    const entry = createInternalEntry(page);
    nav.timeline.push(entry);
    nav.cursor = nav.timeline.length - 1;
    nav.pendingTargetCursor = null;
    nav.optimisticUrl = null;
    nav.optimisticTitle = null;

    tab.kind = 'internal';
    tab.page = page;
    tab.url = entry.url;
    tab.title = entry.title;
    tab.isLoading = false;
    tab.loadingPhase = null;
    tab.error = null;
    tab.favicon = null;
    tab.themeColor = null;
    tab.metaThemeColor = null;

    this.hooks.showInternalEntry?.(tab, entry);
    this.releaseUnusedView(tab);
    this.hooks.onStateChanged?.();
    return entry;
  }

  syncOnDidNavigate(tab, contents) {
    // A parked view may finish its previous navigation after the shell shows Home.
    // Its events must not move the visible internal entry's cursor.
    if (!tab?.nav || tab.kind !== 'web' || !contents || contents.isDestroyed()) return;
    const nav = tab.nav;
    const { entries: wcEntries, activeIndex: wcActive } = readWcHistory(contents);
    const currentUrl = contents.getURL();
    const rawTitle = contents.getTitle() || currentUrl;
    // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
    const activeWcEntry = wcEntries[wcActive];
    const resolvedTitle = activeWcEntry?.title || rawTitle;

    if (nav.pendingTargetCursor !== null) {
      const idx = Math.max(0, Math.min(nav.timeline.length - 1, nav.pendingTargetCursor));
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      const target = nav.timeline[idx];
      if (target && target.kind === 'web') {
        if (wcActive !== target.wcIndex) {
          // Stale intermediate navigation while a newer rapid Back/Forward target is already pending.
          return;
        }
        nav.cursor = idx;
        nav.pendingTargetCursor = null;
        nav.optimisticUrl = null;
        nav.optimisticTitle = null;
        target.wcIndex = wcActive;
        target.url = currentUrl || target.url;
        if (resolvedTitle && resolvedTitle !== target.url) target.title = resolvedTitle;
        if (tab.kind === 'web') {
          tab.url = target.url;
          tab.title = target.title;
        }
        return;
      }
      nav.pendingTargetCursor = null;
      return;
    }

    rebasePrunedWebEntries(nav, wcEntries, wcActive);

    // Check if the page navigated via JS history.back() / history.forward() / history.go()
    const currentEntry = nav.timeline[nav.cursor];
    const matchedIdx = nav.timeline.findIndex((item) => item.kind === 'web' && item.wcIndex === wcActive);
    const maxWebIdx = nav.timeline.reduce((m, item) => (item.kind === 'web' && item.wcIndex > m ? item.wcIndex : m), -1);
    const expectedWcLen = maxWebIdx + 1;

    if (
      matchedIdx >= 0
      && matchedIdx !== nav.cursor
      && wcEntries.length === expectedWcLen
      && activeWcEntry
      && activeWcEntry.url === currentUrl
      && nav.timeline.at(matchedIdx).url === currentUrl
    ) {
      nav.cursor = matchedIdx;
      nav.optimisticUrl = null;
      nav.optimisticTitle = null;
      nav.timeline.at(matchedIdx).title = resolvedTitle || nav.timeline.at(matchedIdx).title;
      if (tab.kind === 'web') {
        tab.url = currentUrl;
        tab.title = nav.timeline.at(matchedIdx).title;
      }
      return;
    }

    // In-place replacement (redirect, location.replace, history.replaceState) at same wcIndex
    if (currentEntry?.kind === 'web' && currentEntry.wcIndex === wcActive) {
      currentEntry.url = currentUrl;
      if (resolvedTitle) currentEntry.title = resolvedTitle;
      nav.optimisticUrl = null;
      nav.optimisticTitle = null;
      if (tab.kind === 'web') {
        tab.url = currentUrl;
        tab.title = currentEntry.title;
      }
      return;
    }

    // Standard new forward entry
    nav.timeline.length = nav.cursor + 1;
    const nextEntry = createWebEntry(currentUrl, {
      title: resolvedTitle || currentUrl,
      wcIndex: Math.max(0, wcActive),
      favicon: tab.favicon || null,
    });
    nav.timeline.push(nextEntry);
    nav.cursor = nav.timeline.length - 1;
    nav.optimisticUrl = null;
    nav.optimisticTitle = null;
    if (tab.kind === 'web') {
      tab.url = nextEntry.url;
      tab.title = nextEntry.title;
    }
  }

  reconcileStoppedLoad(tab, contents) {
    if (!tab?.nav || !contents || contents.isDestroyed() || tab.kind !== 'web') return;
    const nav = tab.nav;
    const { activeIndex: wcActive, entries: wcEntries } = readWcHistory(contents);
    const currentEntry = nav.timeline[nav.cursor];
    if (
      nav.pendingTargetCursor !== null
      && currentEntry?.kind === 'web'
      && Number.isInteger(currentEntry.wcIndex)
      && currentEntry.wcIndex >= 0
      && currentEntry.wcIndex < wcEntries.length
      && wcActive !== currentEntry.wcIndex
      && nav.reconcileAttempts < 2
    ) {
      nav.reconcileAttempts += 1;
      nav.pendingTargetCursor = nav.cursor;
      if (contents.navigationHistory?.goToIndex) {
        contents.navigationHistory.goToIndex(currentEntry.wcIndex);
        return;
      }
    }
    const currentUrl = contents.getURL();
    nav.pendingTargetCursor = null;
    nav.optimisticUrl = null;
    nav.optimisticTitle = null;
    const matchedIdx = nav.timeline.findIndex((item) => item.kind === 'web' && item.wcIndex === wcActive);
    if (matchedIdx >= 0) {
      nav.cursor = matchedIdx;
      nav.timeline.at(matchedIdx).url = currentUrl || nav.timeline.at(matchedIdx).url;
      tab.url = nav.timeline.at(matchedIdx).url;
      tab.title = contents.getTitle() || nav.timeline.at(matchedIdx).title;
    }
  }

  collectWebHistorySnapshot(tab) {
    if (tab?.view && !tab.view.webContents.isDestroyed()) {
      const { entries } = readWcHistory(tab.view.webContents);
      return entries.map((e) => ({
        url: e.url,
        title: e.title || e.url,
        ...(typeof e.pageState === 'string' && e.pageState ? { pageState: e.pageState } : {}),
      }));
    }
    return tab.nav.timeline
      .filter((item) => item.kind === 'web')
      .map((item) => ({ url: item.url, title: item.title || item.url }));
  }

  serializeTabHistory(tab) {
    if (!tab?.nav) return null;
    const current = this.getCurrentEntry(tab);
    const activeWebEntries = (tab.view && !tab.view.webContents.isDestroyed())
      ? readWcHistory(tab.view.webContents).entries
      : [];
    const entries = tab.nav.timeline.map((item) => {
      if (item.kind === 'internal') {
        return { kind: 'internal', page: item.page || 'home', title: item.title || getInternalTitle(item.page), url: item.url || '' };
      }
      const wcEntry = Number.isInteger(item.wcIndex) ? activeWebEntries[item.wcIndex] : null;
      return {
        kind: 'web',
        url: wcEntry?.url || item.url,
        title: wcEntry?.title || item.title || item.url,
        wcIndex: item.wcIndex,
      };
    });
    const fallbackUrl = current?.kind === 'web'
      ? (tab.error?.url || current.url)
      : '';
    return {
      url: fallbackUrl,
      title: current?.title || tab.title || 'New tab',
      cursor: tab.nav.cursor,
      entries,
    };
  }
}

module.exports = {
  NavigationService,
  createNavState,
  createInternalEntry,
  createWebEntry,
  getInternalTitle,
  getInternalUrl,
};
