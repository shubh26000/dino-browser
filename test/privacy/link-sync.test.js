const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSync } = require('../../privacy/link-sync');

test('concurrent additions converge, idle cycles do not duplicate and wrong passphrases fail closed', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-sync-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const one = [{ title: 'One', url: 'https://one.example/' }];
  const two = [{ title: 'Two', url: 'https://two.example/' }];
  const attach = (items, phrase = 'test-only') => createSync(dir, phrase, () => items, links => { items.push(...links); });
  const a = attach(one);
  const b = attach(two);
  await Promise.all([a.tick(), b.tick()]);
  await Promise.all([a.tick(), b.tick()]);
  assert.deepEqual(one, [...two].reverse());
  assert.equal(one.length, 2);
  await assert.rejects(attach([], 'wrong-key').tick());
  a.stop();
  two.push({ title: 'Three', url: 'https://three.example/' });
  await b.tick();
  await a.tick();
  assert.equal(one.length, 2);
  const third = [];
  await attach(third).tick();
  assert.equal(third.length, 3);
});
