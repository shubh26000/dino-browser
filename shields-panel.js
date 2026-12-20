/* global window, document */
'use strict';

const root = document.querySelector('#shields-panel-root');
let advancedOpen = true;
let domainsOpen = false;
let currentData = null;
let entrance;

function createSvgIcon(paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths;
  return svg;
}

const ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.4 1Z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8l-1.3-1.3a2 2 0 0 0-2.8 2.8L6.5 20A5 5 0 0 0 10 21.5h4a5 5 0 0 0 5-5V9a2 2 0 0 0-4 0"/>',
  code: '<path d="m8 9-4 3 4 3M16 9l4 3-4 3M13 6l-2 12"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2"/>',
  cookie: '<path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01M16 15.5v.01M12 12v.01M11 17v.01M7 14v.01"/>',
  broom: '<path d="m14 3 7 7-9 9H5v-7l9-9Z"/><path d="m11 6 7 7M2 21h9"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
};

function makeSwitch(checked, label, onToggle, { compact = false, disabled = false, testId = '' } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `sp-switch${compact ? ' compact' : ''}`;
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', String(Boolean(checked)));
  btn.setAttribute('aria-label', label);
  if (testId) btn.dataset.spTest = testId;
  btn.disabled = Boolean(disabled);
  const thumb = document.createElement('span');
  thumb.className = 'sp-switch-thumb';
  btn.append(thumb);
  btn.addEventListener('click', () => {
    const next = !checked;
    btn.setAttribute('aria-checked', String(next));
    onToggle(next);
  });
  return btn;
}

function makeSelectRow(iconKey, options, value, ariaLabel, onChange, { badgeText = '', testId = '', disabled = false } = {}) {
  const box = document.createElement('div');
  box.className = 'sp-select-box';
  const icon = document.createElement('span');
  icon.className = 'sp-row-icon';
  icon.append(createSvgIcon(Object.getOwnPropertyDescriptor(ICONS, iconKey)?.value));
  const select = document.createElement('select');
  select.className = 'sp-select';
  select.setAttribute('aria-label', ariaLabel);
  if (testId) select.dataset.spTest = testId;
  select.disabled = Boolean(disabled);
  for (const [optVal, optLabel] of options) {
    const opt = document.createElement('option');
    opt.value = optVal;
    opt.textContent = optLabel;
    opt.selected = optVal === value;
    select.append(opt);
  }
  select.addEventListener('change', () => onChange(select.value));
  box.append(icon, select);
  if (badgeText) {
    const badge = document.createElement('span');
    badge.className = 'sp-count-badge';
    badge.textContent = badgeText;
    box.append(badge);
  }
  return box;
}

function makeToggleRow(iconKey, labelText, checked, onChange, { testId = '', disabled = false } = {}) {
  const row = document.createElement('div');
  row.className = 'sp-toggle-row';
  const left = document.createElement('div');
  left.className = 'sp-toggle-label';
  const icon = document.createElement('span');
  icon.className = 'sp-row-icon';
  icon.append(createSvgIcon(Object.getOwnPropertyDescriptor(ICONS, iconKey)?.value));
  const span = document.createElement('span');
  span.textContent = labelText;
  left.append(icon, span);
  row.append(left, makeSwitch(checked, labelText, onChange, { compact: true, disabled, testId }));
  return row;
}

function renderPanel(data) {
  const opening = currentData?.openId !== data?.openId;
  currentData = data;
  document.body.classList.toggle('reduce-motion', Boolean(data?.reduceMotion));
  root.replaceChildren();

  const { site, settings } = data || {};
  const host = site?.host || 'No website open';
  const siteUp = site ? Boolean(site.siteEnabled) : Boolean(settings?.shieldsEnabled);
  const policy = site?.policy || {};

  const header = document.createElement('header');
  header.className = 'sp-header';
  const meta = document.createElement('div');
  meta.className = 'sp-site-meta';
  const siteIcon = document.createElement('span');
  siteIcon.className = 'sp-site-icon';
  siteIcon.append(createSvgIcon(ICONS.globe));
  const textWrap = document.createElement('div');
  textWrap.className = 'sp-site-text';
  const hostEl = document.createElement('div');
  hostEl.className = 'sp-host';
  hostEl.textContent = host;
  const statusEl = document.createElement('div');
  statusEl.className = 'sp-status-line';
  if (site) {
    statusEl.innerHTML = siteUp
      ? 'Shields <strong>up</strong> for this site'
      : 'Shields <strong>down</strong> for this site';
  } else {
    statusEl.textContent = settings?.shieldsEnabled ? 'Global protection active' : 'Shields globally off';
  }
  textWrap.append(hostEl, statusEl);
  meta.append(siteIcon, textWrap);

  const heroSwitch = makeSwitch(
    siteUp,
    site ? `Enable Shields for ${host}` : 'Enable Shields globally',
    (enabled) => {
      if (site) {
        void window.shieldsPanel.setSiteShields(enabled);
      } else {
        void window.shieldsPanel.updateGlobalSettings({ shieldsMode: enabled ? 'standard' : 'off' }, false);
      }
    },
    { testId: 'sp-hero-switch', disabled: site ? settings?.shieldsEnabled === false : false },
  );
  header.append(meta, heroSwitch);
  root.append(header);

  if (site) {
    const total = Number(site.blockedRequestCount || 0) + Number(site.youtubeBlockedCount || 0);
    const pill = document.createElement('section');
    pill.className = 'sp-blocked-pill';
    const pillMain = document.createElement('div');
    pillMain.className = 'sp-blocked-main';
    const num = document.createElement('span');
    num.className = 'sp-blocked-num';
    num.textContent = total.toLocaleString();
    const txt = document.createElement('span');
    txt.className = 'sp-blocked-text';
    txt.textContent = 'trackers, ads, and more blocked';
    pillMain.append(num, txt);

    const detailsBtn = document.createElement('button');
    detailsBtn.type = 'button';
    detailsBtn.className = 'sp-details-toggle';
    detailsBtn.textContent = domainsOpen ? 'Hide' : 'Details';
    detailsBtn.addEventListener('click', () => {
      domainsOpen = !domainsOpen;
      renderPanel(currentData);
    });
    pill.append(pillMain, detailsBtn);
    root.append(pill);

    const box = document.createElement('section');
    box.className = 'sp-domains-box';
    box.hidden = !domainsOpen;
    const cat = site.blockedByCategory || {};
    const summary = document.createElement('div');
    summary.textContent = `Ads ${cat.ads || 0} · Trackers ${cat.trackers || 0} · Custom ${cat.custom || 0}`
      + (site.youtubeBlockedCount ? ` · YouTube cleaned ${site.youtubeBlockedCount}` : '')
      + (site.deniedPermissions?.length ? ` · Denied: ${site.deniedPermissions.join(', ')}` : '');
    box.append(summary);
    if (site.blockedDomains?.length) {
      const chipList = document.createElement('div');
      chipList.className = 'sp-domain-list';
      for (const dom of site.blockedDomains.slice(0, 12)) {
        const chip = document.createElement('span');
        chip.className = 'sp-domain-chip';
        chip.textContent = dom;
        chipList.append(chip);
      }
      box.append(chipList);
    }
    root.append(box);
  } else {
    const empty = document.createElement('p');
    empty.className = 'sp-empty-note';
    empty.textContent = 'Open a website to view live per-site tracker blocks and overrides.';
    root.append(empty);
  }

  const divider = document.createElement('div');
  divider.className = 'sp-divider';
  root.append(divider);

  const advTrigger = document.createElement('button');
  advTrigger.type = 'button';
  advTrigger.className = 'sp-advanced-trigger';
  advTrigger.setAttribute('aria-expanded', String(advancedOpen));
  const advLeft = document.createElement('span');
  advLeft.className = 'sp-advanced-left';
  const advIcon = document.createElement('span');
  advIcon.className = 'sp-row-icon';
  advIcon.append(createSvgIcon(ICONS.gear));
  const advTitle = document.createElement('span');
  advTitle.textContent = 'Advanced options';
  advLeft.append(advIcon, advTitle);
  const advChevron = document.createElement('span');
  advChevron.textContent = advancedOpen ? '⌃' : '⌄';
  advTrigger.append(advLeft, advChevron);
  advTrigger.addEventListener('click', () => {
    advancedOpen = !advancedOpen;
    renderPanel(currentData);
  });
  root.append(advTrigger);

  const advBody = document.createElement('section');
  advBody.className = 'sp-advanced-body';
  advBody.hidden = !advancedOpen;

  const adsTrackersMode = site
    ? (policy.shieldsActive ? (policy.aggressive ? 'aggressive' : 'standard') : 'off')
    : (settings?.shieldsEnabled ? (settings?.shieldsMode || 'standard') : 'off');
  const blockedBadge = site ? String(Number(site.blockedRequestCount || 0) + Number(site.youtubeBlockedCount || 0)) : '';

  advBody.append(makeSelectRow(
    'hand',
    [
      ['standard', 'Block trackers & ads (Standard)'],
      ['aggressive', 'Aggressively block trackers & ads'],
      ['off', 'Allow all trackers & ads'],
    ],
    adsTrackersMode,
    'Tracker and ad blocking level',
    (mode) => {
      if (site) {
        void window.shieldsPanel.setSiteOverride(site.host, { mode }, true);
      } else {
        void window.shieldsPanel.updateGlobalSettings({ shieldsMode: mode }, false);
      }
    },
    { badgeText: blockedBadge, testId: 'sp-block-level' },
  ));

  advBody.append(makeToggleRow(
    'code',
    'Block scripts',
    site ? Boolean(policy.blockScripts) : Boolean(settings?.blockScripts),
    (blockScripts) => {
      if (site) void window.shieldsPanel.setSiteOverride(site.host, { blockScripts }, true);
      else void window.shieldsPanel.updateGlobalSettings({ blockScripts }, false);
    },
    { testId: 'sp-block-scripts', disabled: site ? !siteUp : false },
  ));

  const fpValue = site ? (policy.fingerprintProtection || 'standard') : (settings?.fingerprintProtection || 'standard');
  advBody.append(makeSelectRow(
    'fingerprint',
    [
      ['standard', 'Block fingerprinting (Standard)'],
      ['strict', 'Strictly block fingerprinting'],
      ['off', 'Allow fingerprinting'],
    ],
    fpValue,
    'Fingerprinting protection level',
    (fingerprintProtection) => {
      if (site) void window.shieldsPanel.setSiteOverride(site.host, { fingerprintProtection }, true);
      else void window.shieldsPanel.updateGlobalSettings({ fingerprintProtection }, false);
    },
    { testId: 'sp-fingerprint', disabled: site ? !siteUp : false },
  ));

  const cookieVal = site ? (policy.cookiePolicy || 'block_third_party') : (settings?.cookiePolicy || 'block_third_party');
  advBody.append(makeSelectRow(
    'cookie',
    [
      ['block_third_party', 'Block third-party cookies'],
      ['block_all', 'Block all cookies'],
      ['allow', 'Allow all cookies'],
    ],
    cookieVal,
    'Cookie blocking policy',
    (cookiePolicy) => {
      if (site) void window.shieldsPanel.setSiteOverride(site.host, { cookiePolicy }, true);
      else void window.shieldsPanel.updateGlobalSettings({ cookiePolicy }, false);
    },
    { testId: 'sp-cookies', disabled: site ? !siteUp : false },
  ));

  advBody.append(makeToggleRow(
    'broom',
    'Forget me when I close this site',
    site ? Boolean(policy.forgetOnClose) : Boolean(settings?.forgetSitesOnClose),
    (forgetOnClose) => {
      if (site) void window.shieldsPanel.setSiteOverride(site.host, { forgetOnClose }, false);
      else void window.shieldsPanel.updateGlobalSettings({ forgetSitesOnClose: forgetOnClose }, false);
    },
    { testId: 'sp-forget' },
  ));

  advBody.append(makeToggleRow(
    'play',
    'Block YouTube ads (best-effort)',
    site ? Boolean(policy.youtubeAdBlocking) : settings?.youtubeAdBlocking !== false,
    (youtubeAdBlocking) => {
      if (site) void window.shieldsPanel.setSiteOverride(site.host, { youtubeAdBlocking }, true);
      else void window.shieldsPanel.updateGlobalSettings({ youtubeAdBlocking }, false);
    },
    { testId: 'sp-youtube', disabled: site ? !siteUp : false },
  ));

  root.append(advBody);

  if (site && !data.isPrivate) {
    const breakageRow = document.createElement('div');
    breakageRow.className = 'sp-toggle-row';
    const reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.className = 'sp-details-toggle';
    reportBtn.dataset.spTest = 'sp-report-breakage';
    reportBtn.textContent = 'Site broken? Save local report & turn Shields off';
    reportBtn.addEventListener('click', async () => {
      await window.shieldsPanel.reportBreakage(site.url, 'layout', 'User toggled Shields off via panel');
      await window.shieldsPanel.setSiteShields(false);
    });
    breakageRow.append(reportBtn);
    root.append(breakageRow);
  }

  const footer = document.createElement('footer');
  footer.className = 'sp-footer';
  const listsBtn = document.createElement('button');
  listsBtn.type = 'button';
  listsBtn.className = 'sp-footer-btn';
  listsBtn.textContent = 'Filter lists';
  listsBtn.addEventListener('click', () => void window.shieldsPanel.openInternal('shields', 'filter-lists'));

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'sp-footer-btn';
  settingsBtn.textContent = 'Global Settings';
  settingsBtn.addEventListener('click', () => void window.shieldsPanel.openInternal('shields'));

  footer.append(listsBtn, settingsBtn);
  root.append(footer);
  if (opening || data?.reduceMotion) entrance = window.animateDinoPopover(root, data?.reduceMotion, true);
  window.shieldsPanel.layoutReady(data?.openId, root.scrollHeight + root.offsetHeight - root.clientHeight);
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    window.shieldsPanel.close();
  }
});

window.shieldsPanel.onUpdate(renderPanel);
window.shieldsPanel.onShown((openId) => {
  if (openId === currentData?.openId) entrance?.play();
});
window.shieldsPanel.ready();
