'use strict';

// Only the directory chosen in the native picker and immutable, UUID-named batches.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { encryptLinks, decryptLinks, limit } = require('./link-transfer');
const batch = /^Dino-[a-f0-9-]{36}\.dinolinks$/u;

function createSync(folder, phrase, snapshot, merge) {
  const read = new Set();
  const known = new Set();
  let stopped = false;
  async function tick() {
    if (stopped) return;
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Native directory picker.
    const files = (await fs.readdir(folder, { withFileTypes: true })).filter(f => batch.test(f.name));
    if (files.length > 128) throw new Error('Batch limit');
    const pending = new Map();
    for (const file of files) {
      if (stopped) return;
      if (read.has(file.name)) continue;
      if (!file.isFile()) throw new Error('Invalid batch');
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Strict batch name, no user path components.
      const handle = await fs.open(path.join(folder, file.name), 'r');
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > limit) throw new Error('Invalid batch');
        const bytes = Buffer.alloc(stat.size);
        if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error('Incomplete batch');
        for (const item of await decryptLinks(bytes, phrase)) {
          if (!known.has(item.url)) pending.set(item.url, item);
          if (pending.size > 2000) throw new Error('Bookmark limit');
        }
        read.add(file.name);
      } finally { await handle.close(); }
    }
    if (stopped) return;
    if (pending.size) await merge([...pending.values()]);
    for (const url of pending.keys()) known.add(url);
    const additions = snapshot().filter(item => !known.has(item.url));
    if (stopped || !additions.length) return;
    if (files.length >= 128) throw new Error('Batch limit');
    const bytes = await encryptLinks(additions, phrase);
    if (stopped) return;
    const name = 'Dino-' + randomUUID() + '.dinolinks';
    const dest = path.join(folder, name);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exclusive write in user-selected folder.
    await fs.writeFile(dest + '.partial', bytes, { flag: 'wx', mode: 0o600 });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Publish only completed batches.
    await fs.rename(dest + '.partial', dest);
    read.add(name);
    for (const item of additions) known.add(item.url);
  }
  return { tick, stop() { stopped = true; phrase = ''; } };
}

module.exports = { createSync };
