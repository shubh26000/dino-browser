'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let currentOpenId;
contextBridge.exposeInMainWorld('toolbarPanel', {
  isMac: process.platform === 'darwin',
  ready: () => ipcRenderer.send('toolbar-panel:ready'),
  onUpdate: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('toolbar-panel:data', (_event, payload) => {
      currentOpenId = payload.openId;
      callback(payload);
    });
  },
  layoutReady: (openId, height) => ipcRenderer.send('toolbar-panel:layout', openId, height),
  onShown: (callback) => {
    if (typeof callback === 'function') ipcRenderer.on('toolbar-panel:shown', (_event, openId) => callback(openId));
  },
  close: () => ipcRenderer.send('toolbar-panel:close'),
  saveBookmark: (payload) => ipcRenderer.invoke('toolbar-panel:save-bookmark', payload),
  removeBookmark: (id) => ipcRenderer.invoke('toolbar-panel:remove-bookmark', id),
  setExtensionEnabled: (key, enabled) => ipcRenderer.invoke('toolbar-panel:set-extension-enabled', { key, enabled }),
  removeExtension: (key) => ipcRenderer.invoke('toolbar-panel:remove-extension', key),
  setExtensionSupport: (enabled) => ipcRenderer.invoke('toolbar-panel:set-extension-support', Boolean(enabled)),
  installExtension: () => ipcRenderer.invoke('toolbar-panel:install-extension'),
  restartApp: () => ipcRenderer.invoke('toolbar-panel:restart'),
  action: (name, payload = null) => ipcRenderer.invoke('toolbar-panel:action', { name, payload, openId: currentOpenId }),
});
