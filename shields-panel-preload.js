'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shieldsPanel', {
  ready: () => ipcRenderer.send('shields-panel:ready'),
  onUpdate: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('shields-panel:data', (_event, payload) => callback(payload));
  },
  setSiteShields: (enabled) => ipcRenderer.invoke('shields-panel:set-site-shields', enabled),
  setSiteOverride: (host, patch, reload = true) => ipcRenderer.invoke('shields-panel:set-site-override', { host, patch, reload }),
  updateGlobalSettings: (patch, reload = true) => ipcRenderer.invoke('shields-panel:update-global', { patch, reload }),
  reportBreakage: (urlOrHost, category = 'layout', note = '') => ipcRenderer.invoke('privacy:report-breakage', { urlOrHost, category, note }),
  openInternal: (page, anchor = null) => ipcRenderer.invoke('shields-panel:open-internal', { page, anchor }),
  close: () => ipcRenderer.send('shields-panel:close'),
});
