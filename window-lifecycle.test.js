'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { lifecycleLog } = require('./window-lifecycle');

test('window log rejects arbitrary strings, caps events and rotates on restart', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-events-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed diagnostic names.
  const read = async name => JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));
  const log = lifecycleLog(dir);
  for (let i = 0; i < 310; i++) log.record('pointer', i % 100, 1);
  const saving = log.flush();
  log.record('quit', 0, 0);
  log.record('https://example.org', 0, 0);
  log.record('link', 'example', 1);
  await Promise.all([saving, log.flush()]);
  const rows = await read('window-events.json');
  assert.equal(rows.length, 256);
  assert.equal(rows.at(-1).event, 'quit');
  assert.deepEqual(Object.keys(rows[0]), ['at', 'pid', 'event', 'tabs', 'windows']);
  const next = lifecycleLog(dir);
  next.record('start', 0, 0);
  await next.flush();
  assert.deepEqual(await read('window-events.previous.json'), rows);
  assert.equal((await read('window-events.json')).length, 1);
});
