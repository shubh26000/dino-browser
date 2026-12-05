'use strict';

const crypto = require('node:crypto');

function deriveOriginSeed(sessionSecret, siteKey) {
  const keyBuffer = Buffer.isBuffer(sessionSecret)
    ? sessionSecret
    : Buffer.from(String(sessionSecret || 'dino-default-seed'));
  const digest = crypto.createHmac('sha256', keyBuffer).update(String(siteKey || 'unknown')).digest();
  return digest.readUInt32BE(0);
}

module.exports = {
  deriveOriginSeed,
};
