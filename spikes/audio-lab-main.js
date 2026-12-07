'use strict';

const path = require('node:path');
const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron');

app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  const labSession = session.fromPartition('audio-feasibility');
  labSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  labSession.setPermissionCheckHandler(() => false);
  const preloadReports = [];
  const preloadId = labSession.registerPreloadScript({
    type: 'frame', filePath: path.join(__dirname, 'audio-lab-preload.js'),
  });

  const shellWindow = new BrowserWindow({
    width: 1110, height: 740,
    show: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  let view;
  ipcMain.on('audio-lab:preload', (event, report) => {
    if (event.sender !== view?.webContents || !event.senderFrame
      || typeof report?.mainWorldInstalled !== 'boolean') return;
    if (preloadReports.length >= 128) return;
    preloadReports.push({ mainFrame: event.senderFrame === event.sender.mainFrame, mainWorldInstalled: report.mainWorldInstalled });
  });

  // Main-process test handle, reachable only from the Playwright Electron harness.
  globalThis.audioLab = {
    shell: shellWindow,
    preloadReports,
    disableProbePreload() { labSession.unregisterPreloadScript(preloadId); },
    open(url) {
      if (view) {
        shellWindow.contentView.removeChildView(view);
        view.webContents.close();
      }
      view = new WebContentsView({
        webPreferences: {
          session: labSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
          autoplayPolicy: 'document-user-activation-required',
        },
      });
      const contents = view.webContents;
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      shellWindow.contentView.addChildView(view);
      this.position(96);
      this.view = view;
      return contents.loadURL(url);
    },
    position(top) {
      const [width, height] = shellWindow.getContentSize();
      view?.setBounds({ x: 0, y: top, width, height: Math.max(1, height - top) });
    },
  };
  await shellWindow.loadFile(path.join(__dirname, 'audio-lab-chrome.html'));
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
