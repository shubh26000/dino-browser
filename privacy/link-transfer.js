'use strict';

const { createCipheriv, createDecipheriv, randomBytes, pbkdf2 } = require('node:crypto');
const derive = require('node:util').promisify(pbkdf2);
const magic = Buffer.from('DINOLINK1');
const limit = 24 * 1024 * 1024;

function portable(entries) {
  if (!Array.isArray(entries) || entries.length > 2000) throw new Error('Invalid bookmark count.');
  return entries.map(({ url, title }) => {
    if (typeof url !== 'string' || typeof title !== 'string' || url.length > 4096) throw new Error('Invalid bookmark.');
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Unsupported address.');
    return { url, title: title.slice(0, 512) };
  });
}

async function encryptLinks(entries, phrase) {
  const plain = Buffer.from(JSON.stringify(portable(entries)));
  if (plain.length > limit - 64) throw new Error('Bookmark file too large.');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([magic, salt, iv]);
  const key = await derive(phrase, salt, 600000, 32, 'sha256');
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(header);
    return Buffer.concat([header, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  } finally {
    key.fill(0);
    plain.fill(0);
  }
}

async function decryptLinks(file, phrase) {
  if (file.length < 53 || file.length > limit || !file.subarray(0, 9).equals(magic)) throw new Error('Invalid bookmarks file.');
  const key = await derive(phrase, file.subarray(9, 25), 600000, 32, 'sha256');
  let plain;
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, file.subarray(25, 37));
    cipher.setAAD(file.subarray(0, 37));
    cipher.setAuthTag(file.subarray(-16));
    plain = cipher.update(file.subarray(37, -16));
    cipher.final();
    return portable(JSON.parse(plain.toString()));
  } finally {
    key.fill(0);
    plain?.fill(0);
  }
}

module.exports = { encryptLinks, decryptLinks, limit };
