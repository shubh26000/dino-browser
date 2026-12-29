'use strict';

const { setTimeout: sleep } = require('node:timers/promises');

async function waitForDocument(app, url) {
  const deadline = Date.now() + 7000;
  do {
    const id = await app.evaluate(({ webContents }, target) => webContents.getAllWebContents().find(
      (contents) => !contents.isDestroyed() && contents.getURL() === target && !contents.isLoading(),
    )?.id, url);
    if (id !== undefined) return id;
    await sleep(25);
  } while (Date.now() < deadline);
  throw new Error(`Fixture document did not finish loading: ${url}`);
}

async function swipeBack(app, url) {
  return app.evaluate(async ({ webContents, ipcMain, BrowserWindow }, id) => {
    const contents = webContents.fromId(id);
    const focused = BrowserWindow.getFocusedWindow();
    const samples = [];
    const capture = (event, sample) => {
      if (event.sender.id !== id) return;
      samples.push({ dx: sample.dx, n: sample.sampleCount, consumed: sample.pageConsumed,
        focused: focused?.isFocused(), time: Date.now() });
    };
    // Observe the actual preload output without calling the recognizer directly.
    ipcMain.on('gesture:wheel-event', capture);
    try {
      // Establish a hit target, then separate samples by more than a 60 Hz
      // frame so that Chromium does not deliver one coalesced wheel step.
      contents.sendInputEvent({ type: 'mouseMove', x: 300, y: 300 });
      await new Promise(resolve => setTimeout(resolve, 50));
      for (let i = 0; i < 8; i += 1) {
        contents.sendInputEvent({
          type: 'mouseWheel', x: 300, y: 300, deltaX: 48, deltaY: 0,
          canScroll: true, hasPreciseScrollingDeltas: true,
        });
        await new Promise((resolve) => setTimeout(resolve, 34));
      }
      return samples;
    } finally {
      ipcMain.removeListener('gesture:wheel-event', capture);
    }
  }, await waitForDocument(app, url));
}

module.exports = { waitForDocument, swipeBack };
