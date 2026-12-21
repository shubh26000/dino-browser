const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  linuxPreview: process.platform === 'linux',
  soundGet: () => ipcRenderer.invoke('browser:sound-get'),
  soundUpdate: (patch) => ipcRenderer.invoke('browser:sound-update', patch),
  soundSite: (value) => ipcRenderer.invoke('browser:sound-site', value),
  soundCompare: (enabled) => ipcRenderer.invoke('browser:sound-compare', enabled),
  soundMute: () => ipcRenderer.invoke('browser:sound-mute'),
  soundReload: () => ipcRenderer.invoke('browser:sound-reload'),
  soundSystem: () => ipcRenderer.invoke('browser:sound-system'),
  soundCopy: () => ipcRenderer.invoke('browser:sound-copy'),
  closeSound: () => ipcRenderer.invoke('browser:sound-close'),
  openSoundSettings: () => ipcRenderer.invoke('browser:sound-open-settings'),
  onSoundState: (callback) => ipcRenderer.on('browser:sound-state', (_event, state) => callback(state)),
  onSoundShown: (callback) => ipcRenderer.on('sound-panel:shown', () => callback()),
});
