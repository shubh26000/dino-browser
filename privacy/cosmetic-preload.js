/* global window, document, location, MutationObserver, Navigator */
'use strict';

const { contextBridge, ipcRenderer, webFrame } = require('electron');

(function bootstrapPrivacyFrame() {
  const url = typeof location === 'object' ? location.href : '';
  if (!/^https?:/i.test(url)) return;

  let config = null;
  try {
    config = ipcRenderer.sendSync('privacy:frame-bootstrap', url);
  } catch {
    config = null;
  }
  if (!config || typeof config !== 'object') return;

  if (config.alignLocale || config.gpcEnabled || config.dntEnabled) {
    try {
      contextBridge.executeInMainWorld({
        func: (opts) => {
          try {
            if (opts.alignLocale && typeof opts.locale === 'string') {
              const frozen = Object.freeze([opts.locale]);
              Object.defineProperty(Navigator.prototype, 'languages', {
                configurable: true,
                get: () => frozen,
              });
              Object.defineProperty(Navigator.prototype, 'language', {
                configurable: true,
                get: () => opts.locale,
              });
            }
            if (opts.gpcEnabled) {
              Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
                configurable: true,
                enumerable: true,
                get: () => true,
              });
            }
            if (opts.dntEnabled) {
              Object.defineProperty(Navigator.prototype, 'doNotTrack', {
                configurable: true,
                enumerable: true,
                get: () => '1',
              });
            }
          } catch {
            // Keep existing prototype intact if frozen by another script.
          }
        },
        args: [{
          alignLocale: Boolean(config.alignLocale),
          locale: config.locale,
          gpcEnabled: Boolean(config.gpcEnabled),
          dntEnabled: Boolean(config.dntEnabled),
        }],
      });
    } catch {
      // Ignore main-world execution failures in restricted contexts.
    }
  }

  if (config.cosmeticFiltering && typeof config.baseStyles === 'string' && config.baseStyles) {
    try {
      webFrame.insertCSS(config.baseStyles);
    } catch {
      // Ignore CSS insertion errors before document creation.
    }
  }

  if (!config.cosmeticFiltering) return;

  const appliedStyles = new Set();
  if (config.baseStyles) appliedStyles.add(config.baseStyles);
  let scanTimer = null;

  function applyCssToShadowRoots(cssText) {
    if (!cssText || !document.documentElement) return;
    const roots = [];
    const stack = [document.documentElement];
    let visited = 0;
    while (stack.length && visited < 500) {
      const node = stack.pop();
      visited += 1;
      if (node.shadowRoot) roots.push(node.shadowRoot);
      for (const child of node.children || []) stack.push(child);
    }
    for (const root of roots) {
      let styleEl = root.querySelector('style[data-dino-cosmetic="1"]');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.setAttribute('data-dino-cosmetic', '1');
        root.append(styleEl);
      }
      if (!styleEl.textContent.includes(cssText)) {
        styleEl.textContent += `\n${cssText}`;
      }
    }
  }

  function collectSelectors() {
    const classes = new Set();
    const ids = new Set();
    const walk = (root) => {
      if (!root || !root.querySelectorAll) return;
      const nodes = root.querySelectorAll('[class],[id]');
      let count = 0;
      for (const el of nodes) {
        if (count >= 400) break;
        count += 1;
        if (el.id && ids.size < 200) ids.add(el.id);
        if (el.classList && classes.size < 500) {
          for (const cls of el.classList) {
            classes.add(cls);
            if (classes.size >= 500) break;
          }
        }
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return { classes: [...classes], ids: [...ids] };
  }

  async function applyCosmetics() {
    if (!document.documentElement) return;
    try {
      const { classes, ids } = collectSelectors();
      if (classes.length === 0 && ids.length === 0) return;
      const result = await ipcRenderer.invoke('privacy:get-cosmetics', {
        url: location.href,
        classes,
        ids,
      });
      if (result && typeof result.styles === 'string' && result.styles && !appliedStyles.has(result.styles)) {
        appliedStyles.add(result.styles);
        webFrame.insertCSS(result.styles);
      }
      for (const css of appliedStyles) applyCssToShadowRoots(css);
    } catch {
      // Non-fatal cosmetic lookup error.
    }
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      void applyCosmetics();
    }, 120);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => {
      void applyCosmetics();
      if (document.documentElement && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(scheduleScan);
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'id'],
        });
      }
    }, { once: true });
  } else {
    void applyCosmetics();
  }
})();
