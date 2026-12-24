/* global window, document, requestAnimationFrame */
'use strict';

const root = document.querySelector('#toolbar-panel-root');
let currentPayload = null;
let entrance;

const ICONS = {
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  puzzle: '<path d="M9 4.5A2.5 2.5 0 1 1 14 4.5V7h4a1 1 0 0 1 1 1v4h-2.5a2.5 2.5 0 1 0 0 5H19v3a1 1 0 0 1-1 1h-4v-2.5a2.5 2.5 0 1 0-5 0V21H6a1 1 0 0 1-1-1v-4H2.5a2.5 2.5 0 1 1 0-5H5V8a1 1 0 0 1 1-1h3V4.5Z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  tab: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v4h12"/>',
  incognito: '<path d="M3 12h18M5 12l2-6h10l2 6"/><circle cx="8.5" cy="16" r="2.5"/><circle cx="15.5" cy="16" r="2.5"/><path d="M11 16h2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  shield: '<path d="M12 3 20 6v5c0 5-3.5 8.4-8 10-4.5-1.6-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  broom: '<path d="m14 3 7 7-9 9H5v-7l9-9Z"/><path d="m11 6 7 7M2 21h9"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.4 1Z"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
};

function createSvgIcon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = Object.getOwnPropertyDescriptor(ICONS, key)?.value || ICONS.globe;
  return svg;
}

function makeCloseButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tp-icon-btn';
  btn.setAttribute('aria-label', 'Close panel');
  btn.append(createSvgIcon('close'));
  btn.addEventListener('click', () => window.toolbarPanel.close());
  return btn;
}

function makeSwitch(checked, label, onToggle, testId = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tp-switch';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', String(Boolean(checked)));
  btn.setAttribute('aria-label', label);
  if (testId) btn.dataset.tpTest = testId;
  const thumb = document.createElement('span');
  thumb.className = 'tp-switch-thumb';
  btn.append(thumb);
  btn.addEventListener('click', () => {
    const next = !checked;
    btn.setAttribute('aria-checked', String(next));
    onToggle(next);
  });
  return btn;
}

function applyThemeTone(theme) {
  const light = theme === 'light' || theme === 'daylight';
  document.body.classList.toggle('tp-light', light);
  document.body.classList.toggle('tp-dark', !light);
}

function renderBookmarkPanel(data) {
  const bm = data.bookmark || {};
  const header = document.createElement('div');
  header.className = 'tp-header';
  const title = document.createElement('h2');
  title.className = 'tp-title';
  title.textContent = data.created ? 'Bookmark added' : 'Edit bookmark';
  header.append(title, makeCloseButton());

  const layout = document.createElement('div');
  layout.className = 'tp-bm-layout';
  const preview = document.createElement('div');
  preview.className = 'tp-bm-preview';
  if (bm.favicon) {
    const img = document.createElement('img');
    img.src = bm.favicon;
    img.alt = '';
    preview.append(img);
  } else {
    preview.append(createSvgIcon('star'));
  }

  const fields = document.createElement('div');
  fields.className = 'tp-bm-fields';
  const nameLabel = document.createElement('label');
  nameLabel.setAttribute('for', 'tp-bm-name');
  nameLabel.textContent = 'Name';
  const nameInput = document.createElement('input');
  nameInput.id = 'tp-bm-name';
  nameInput.className = 'tp-input';
  nameInput.type = 'text';
  nameInput.value = bm.title || bm.url || '';

  const folderLabel = document.createElement('label');
  folderLabel.setAttribute('for', 'tp-bm-folder');
  folderLabel.textContent = 'Folder';
  const folderSelect = document.createElement('select');
  folderSelect.id = 'tp-bm-folder';
  folderSelect.className = 'tp-select';
  for (const [value, label] of [
    ['bar', 'Bookmarks bar'],
    ['other', 'Other bookmarks'],
    ['reading', 'Reading list'],
    ['quick', 'Quick access'],
  ]) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    opt.selected = (bm.folder || 'bar') === value;
    folderSelect.append(opt);
  }
  fields.append(nameLabel, nameInput, folderLabel, folderSelect);
  layout.append(preview, fields);

  const commit = async () => {
    await window.toolbarPanel.saveBookmark({
      id: bm.id,
      title: nameInput.value.trim() || bm.url,
      folder: folderSelect.value,
    });
    window.toolbarPanel.close();
  };

  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commit();
    }
  });
  folderSelect.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commit();
    }
  });

  const actions = document.createElement('div');
  actions.className = 'tp-bm-actions';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'tp-pill-btn primary';
  doneBtn.dataset.tpTest = 'bm-done';
  doneBtn.textContent = 'Done';
  doneBtn.addEventListener('click', () => void commit());

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'tp-pill-btn tonal';
  removeBtn.dataset.tpTest = 'bm-remove';
  removeBtn.textContent = 'Remove';
  removeBtn.addEventListener('click', async () => {
    if (bm.id) await window.toolbarPanel.removeBookmark(bm.id);
    window.toolbarPanel.close();
  });

  actions.append(doneBtn, removeBtn);
  root.append(header, layout, actions);
  requestAnimationFrame(() => {
    nameInput.focus();
    nameInput.select();
  });
}

function renderExtensionsPanel(data) {
  const extensions = Array.isArray(data.extensions) ? data.extensions : [];
  const enabledCount = extensions.filter((ext) => ext.enabled).length;

  const header = document.createElement('div');
  header.className = 'tp-header';
  const meta = document.createElement('div');
  meta.className = 'tp-header-meta';
  const badge = document.createElement('span');
  badge.className = 'tp-header-icon';
  badge.append(createSvgIcon('puzzle'));
  const textBox = document.createElement('div');
  const title = document.createElement('h2');
  title.className = 'tp-title';
  title.textContent = 'Extensions';
  const subtitle = document.createElement('div');
  subtitle.className = 'tp-subtitle';
  subtitle.textContent = !data.extensionSupportEnabled
    ? 'Off by default for privacy'
    : data.restartRequired
      ? 'Restart needed to apply changes'
      : `${enabledCount} active · ${extensions.length} installed`;
  textBox.append(title, subtitle);
  meta.append(badge, textBox);
  header.append(meta, makeCloseButton());
  root.append(header);

  if (!data.extensionSupportEnabled || data.restartRequired) {
    const banner = document.createElement('div');
    banner.className = 'tp-banner';
    const msg = document.createElement('p');
    msg.textContent = !data.extensionSupportEnabled
      ? 'Unpacked Chrome MV3 extension support is disabled until you opt in.'
      : 'Restart Dino Browser to apply your extension support changes.';
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'tp-pill-btn primary';
    actionBtn.textContent = data.restartRequired ? 'Restart browser' : 'Enable extension support';
    actionBtn.addEventListener('click', async () => {
      if (data.restartRequired) await window.toolbarPanel.restartApp();
      else {
        const next = await window.toolbarPanel.setExtensionSupport(true);
        if (next) render(next);
      }
    });
    banner.append(msg, actionBtn);
    root.append(banner);
  }

  if (extensions.length) {
    const list = document.createElement('div');
    list.className = 'tp-ext-list';
    for (const ext of extensions) {
      const row = document.createElement('div');
      row.className = 'tp-ext-row';
      const info = document.createElement('div');
      info.className = 'tp-ext-info';
      const letter = document.createElement('span');
      letter.className = 'tp-ext-badge';
      letter.textContent = (ext.name || 'E').slice(0, 1).toUpperCase();
      const txt = document.createElement('div');
      txt.className = 'tp-ext-text';
      const name = document.createElement('div');
      name.className = 'tp-ext-name';
      name.textContent = ext.name;
      const metaLine = document.createElement('div');
      metaLine.className = 'tp-ext-meta';
      const parts = [`v${ext.version || '1.0'}`];
      if (ext.hasError) parts.push('Needs attention');
      else parts.push(ext.enabled ? 'Enabled' : 'Disabled');
      if (ext.hostPermissions?.length) parts.push('Host access');
      metaLine.textContent = parts.join(' · ');
      txt.append(name, metaLine);
      info.append(letter, txt);

      const controls = document.createElement('div');
      controls.className = 'tp-ext-controls';
      const sw = makeSwitch(Boolean(ext.enabled), `Toggle ${ext.name}`, async (enabled) => {
        const next = await window.toolbarPanel.setExtensionEnabled(ext.key, enabled);
        if (next) render(next);
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'tp-icon-btn';
      del.setAttribute('aria-label', `Remove ${ext.name}`);
      del.append(createSvgIcon('trash'));
      del.addEventListener('click', async () => {
        const next = await window.toolbarPanel.removeExtension(ext.key);
        if (next) render(next);
      });
      controls.append(sw, del);
      row.append(info, controls);
      list.append(row);
    }
    root.append(list);
  } else {
    const empty = document.createElement('div');
    empty.className = 'tp-empty';
    empty.textContent = 'No unpacked extensions installed yet.';
    root.append(empty);
  }

  const footer = document.createElement('div');
  footer.className = 'tp-footer';
  const installBtn = document.createElement('button');
  installBtn.type = 'button';
  installBtn.className = 'tp-footer-btn';
  installBtn.textContent = 'Install unpacked…';
  installBtn.addEventListener('click', () => void window.toolbarPanel.installExtension());

  const manageBtn = document.createElement('button');
  manageBtn.type = 'button';
  manageBtn.className = 'tp-footer-btn';
  manageBtn.dataset.tpTest = 'ext-manage';
  manageBtn.textContent = 'Manage extensions';
  manageBtn.addEventListener('click', () => void window.toolbarPanel.action('openInternal', 'extensions'));
  footer.append(installBtn, manageBtn);
  root.append(footer);
}

function makeMenuItem(iconKey, label, shortcut, onClick, testId = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tp-menu-item';
  if (testId) btn.dataset.tpTest = testId;
  const left = document.createElement('span');
  left.className = 'tp-menu-item-left';
  const icon = document.createElement('span');
  icon.className = 'tp-menu-icon';
  icon.append(createSvgIcon(iconKey));
  const text = document.createElement('span');
  text.textContent = label;
  left.append(icon, text);
  btn.append(left);
  if (shortcut) {
    const sc = document.createElement('span');
    sc.className = 'tp-shortcut';
    sc.textContent = window.toolbarPanel.isMac
      ? (shortcut === 'Ctrl+H' ? '⌘Y' : shortcut.replace('Ctrl+Shift+', '⇧⌘').replace('Ctrl+', '⌘').replace('Del', '⌫'))
      : shortcut;
    btn.append(sc);
  }
  btn.addEventListener('click', onClick);
  return btn;
}

function renderBrowserMenuPanel(data) {
  const list = document.createElement('div');
  list.className = 'tp-menu-list';

  list.append(
    makeMenuItem('tab', 'New tab', 'Ctrl+T', () => void window.toolbarPanel.action('newTab'), 'menu-new-tab'),
    makeMenuItem('incognito', 'New private window', 'Ctrl+Shift+N', () => void window.toolbarPanel.action('newPrivateWindow'), 'menu-private'),
  );

  const d1 = document.createElement('div');
  d1.className = 'tp-divider';
  list.append(d1);

  const zoomRow = document.createElement('div');
  zoomRow.className = 'tp-zoom-row';
  const zoomLeft = document.createElement('span');
  zoomLeft.className = 'tp-menu-item-left';
  const zoomIcon = document.createElement('span');
  zoomIcon.className = 'tp-menu-icon';
  zoomIcon.append(createSvgIcon('zoom'));
  const zoomText = document.createElement('span');
  zoomText.textContent = 'Zoom';
  zoomLeft.append(zoomIcon, zoomText);

  const zoomControls = document.createElement('div');
  zoomControls.className = 'tp-zoom-controls';
  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'tp-icon-btn';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');
  zoomOutBtn.append(createSvgIcon('minus'));
  zoomOutBtn.disabled = !data.canZoom;
  zoomOutBtn.addEventListener('click', () => void window.toolbarPanel.action('zoomOut'));

  const zoomReadout = document.createElement('button');
  zoomReadout.type = 'button';
  zoomReadout.className = 'tp-zoom-readout';
  zoomReadout.textContent = `${data.zoomPercent || 100}%`;
  zoomReadout.title = 'Reset zoom';
  zoomReadout.disabled = !data.canZoom;
  zoomReadout.addEventListener('click', () => void window.toolbarPanel.action('zoomReset'));

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'tp-icon-btn';
  zoomInBtn.setAttribute('aria-label', 'Zoom in');
  zoomInBtn.append(createSvgIcon('plus'));
  zoomInBtn.disabled = !data.canZoom;
  zoomInBtn.addEventListener('click', () => void window.toolbarPanel.action('zoomIn'));

  const fsBtn = document.createElement('button');
  fsBtn.type = 'button';
  fsBtn.className = 'tp-icon-btn';
  fsBtn.setAttribute('aria-label', 'Toggle fullscreen');
  fsBtn.title = window.toolbarPanel.isMac ? 'Fullscreen · ⌃⌘F' : 'Fullscreen · F11';
  fsBtn.append(createSvgIcon('expand'));
  fsBtn.addEventListener('click', () => void window.toolbarPanel.action('toggleFullscreen'));

  zoomControls.append(zoomOutBtn, zoomReadout, zoomInBtn, fsBtn);
  zoomRow.append(zoomLeft, zoomControls);
  list.append(zoomRow);

  const d2 = document.createElement('div');
  d2.className = 'tp-divider';
  list.append(d2);

  const barToggleRow = document.createElement('div');
  barToggleRow.className = 'tp-toggle-item';
  const barLeft = document.createElement('span');
  barLeft.className = 'tp-menu-item-left';
  const barIcon = document.createElement('span');
  barIcon.className = 'tp-menu-icon';
  barIcon.append(createSvgIcon('star'));
  const barLabel = document.createElement('span');
  barLabel.textContent = 'Show bookmarks bar';
  barLeft.append(barIcon, barLabel);
  barToggleRow.append(
    barLeft,
    makeSwitch(Boolean(data.showBookmarksBar), 'Show bookmarks bar', () => void window.toolbarPanel.action('toggleBookmarksBar')),
  );

  list.append(
    makeMenuItem('history', 'History', 'Ctrl+H', () => void window.toolbarPanel.action('openInternal', 'history'), 'menu-history'),
    makeMenuItem('star', 'Bookmarks', 'Ctrl+Shift+O', () => void window.toolbarPanel.action('openInternal', 'bookmarks'), 'menu-bookmarks'),
    barToggleRow,
    makeMenuItem('download', 'Downloads', 'Ctrl+J', () => void window.toolbarPanel.action('openInternal', 'downloads'), 'menu-downloads'),
    makeMenuItem('puzzle', 'Extensions', '', () => void window.toolbarPanel.action('openInternal', 'extensions'), 'menu-extensions'),
    makeMenuItem('shield', 'Shields & privacy', '', () => void window.toolbarPanel.action('openInternal', 'shields'), 'menu-shields'),
  );

  const d3 = document.createElement('div');
  d3.className = 'tp-divider';
  list.append(d3);

  list.append(
    makeMenuItem('search', 'Find in page', 'Ctrl+F', () => void window.toolbarPanel.action('findInPage'), 'menu-find'),
    makeMenuItem('broom', 'Clear browsing data…', 'Ctrl+Shift+Del', () => void window.toolbarPanel.action('clearBrowsingData'), 'menu-clear'),
    makeMenuItem('gear', 'Settings', 'Ctrl+,', () => void window.toolbarPanel.action('openInternal', 'settings'), 'menu-settings'),
  );

  root.append(list);
}

function render(data) {
  const opening = currentPayload?.openId !== data?.openId;
  currentPayload = data;
  applyThemeTone(data?.theme);
  root.replaceChildren();
  if (!data) return;
  if (data.mode === 'bookmark') renderBookmarkPanel(data);
  else if (data.mode === 'extensions') renderExtensionsPanel(data);
  else if (data.mode === 'browser') renderBrowserMenuPanel(data);
  document.body.classList.toggle('reduce-motion', Boolean(data.reduceMotion));
  if (opening || data.reduceMotion) entrance = window.animateDinoPopover(root, data.reduceMotion, true);
  window.toolbarPanel.layoutReady(data.openId, root.scrollHeight + root.offsetHeight - root.clientHeight);
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    window.toolbarPanel.close();
  }
});

window.toolbarPanel.onUpdate((payload) => {
  render(payload);
});
window.toolbarPanel.onShown((openId) => {
  if (openId === currentPayload?.openId) entrance?.play();
});
window.toolbarPanel.ready();
