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
  await app.evaluate(async ({ webContents }, id) => {
    const contents = webContents.fromId(id);
    // Cross the distance threshold even when the scheduler slows the wheel burst.
    for (let i = 0; i < 8; i += 1) {
      contents.sendInputEvent({
        type: 'mouseWheel', x: 300, y: 300, deltaX: 48, deltaY: 0,
        canScroll: true, hasPreciseScrollingDeltas: true,
      });
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }, await waitForDocument(app, url));
}

module.exports = { waitForDocument, swipeBack };
