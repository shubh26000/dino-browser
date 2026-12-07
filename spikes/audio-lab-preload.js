'use strict';

const { contextBridge, ipcRenderer } = require('electron');

globalThis.audioLabIsolatedMarker = true;
let mainWorldInstalled = false;
try {
  contextBridge.executeInMainWorld({ func: () => {
    // Deliberately limited to this disposable experiment. Never register this in Dino.
    window.audioLabMainMarker = true;
    window.audioLabCreated = 0;
    window.Audio = new Proxy(window.Audio, {
      construct(target, args, newTarget) {
        window.audioLabCreated += 1;
        return Reflect.construct(target, args, newTarget);
      },
    });
  } });
  mainWorldInstalled = true;
} catch {
  // Report capability to the harness without changing the page on failure.
}

const isMainFrame = process.isMainFrame;
ipcRenderer.send('audio-lab:preload', { isMainFrame, mainWorldInstalled });
