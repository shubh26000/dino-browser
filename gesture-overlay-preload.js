const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gestureOverlayBridge', {
  onFrame: (listener) => {
    ipcRenderer.removeAllListeners('gesture-overlay:frame');
    ipcRenderer.on('gesture-overlay:frame', (_event, payload) => listener(payload));
  },
  onAppearance: (listener) => {
    ipcRenderer.removeAllListeners('gesture-overlay:appearance');
    ipcRenderer.on('gesture-overlay:appearance', (_event, payload) => listener(payload));
  },
  sendReady: () => ipcRenderer.send('gesture-overlay:ready'),
  sendStats: (stats) => ipcRenderer.send('gesture-overlay:stats', stats),
});
