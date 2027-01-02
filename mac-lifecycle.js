'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

// Only fixed event names and aggregate counts are allowed on disk. No page,
// profile, key text, user-controlled strings or private tab details.
const events = new Set([
  'player-enter', 'player-leave', 'native-enter', 'native-leave',
  'start', 'activate', 'open-url', 'secondary', 'link', 'queued', 'queue-full', 'window-open', 'window-close',
  'window-limit', 'pointer', 'middle', 'shortcut', 'repeat-blocked', 'menu', 'internal',
  'page', 'restore', 'tab-open', 'tab-close', 'tab-limit', 'group-rollback', 'ready', 'quit',
]);

function lifecycleLog(directory) {
  const file = path.join(directory, 'window-events.json');
  const temp = file + '.tmp';
  const entries = [];
  let timer;
  let writing;
  let rotated = false;
  let dirty = false;
  async function save() {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed application diagnostics paths.
    await fs.mkdir(directory, { recursive: true });
    if (!rotated) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed application diagnostics paths.
      await fs.rename(file, path.join(directory, 'window-events.previous.json')).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      rotated = true;
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed application diagnostics paths.
    await fs.writeFile(temp, JSON.stringify(entries), { mode: 0o600 });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed application diagnostics paths.
    await fs.rename(temp, file);
  }
  function flush() {
    clearTimeout(timer);
    timer = null;
    if (writing) return writing.then(flush);
    if (!dirty) return Promise.resolve();
    dirty = false;
    writing = save().catch(() => {
      console.warn('Could not save local window diagnostics');
    }).finally(() => { writing = null; });
    return writing;
  }
  function record(event, tabs, windows) {
    if (!events.has(event) || !Number.isSafeInteger(tabs) || !Number.isSafeInteger(windows)) return;
    entries.push({ at: Date.now(), pid: process.pid, event, tabs, windows });
    if (entries.length > 256) entries.shift();
    dirty = true;
    timer ??= setTimeout(flush, 250);
    timer.unref();
  }
  return { record, flush };
}

module.exports = { lifecycleLog };
