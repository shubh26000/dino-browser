const crypto = require('node:crypto');

function encodeLength(length) {
  if (length < 0x80) return Buffer.from([length]);
  const bytes = [];
  let n = length;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.concat(content);
  return Buffer.concat([Buffer.from([tag]), encodeLength(buf.length), buf]);
}

function derSequence(items) {
  return derTag(0x30, items);
}

function derSet(items) {
  return derTag(0x31, items);
}

function derInteger(numOrBuf) {
  let buf;
  if (Buffer.isBuffer(numOrBuf)) {
    buf = numOrBuf;
  } else {
    const hex = numOrBuf.toString(16);
    buf = Buffer.from(hex.length % 2 === 1 ? `0${hex}` : hex, 'hex');
  }
  while (buf.length > 1 && buf[0] === 0x00) {
    buf = buf.subarray(1);
  }
  if (buf.length === 0 || (buf[0] & 0x80)) {
    buf = Buffer.concat([Buffer.from([0x00]), buf]);
  }
  return derTag(0x02, buf);
}

function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOid(oid) {
  const parts = oid.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i += 1) {
    let val = parts.at(i);
    const encoded = [val & 0x7f];
    val >>= 7;
    while (val > 0) {
      encoded.unshift(0x80 | (val & 0x7f));
      val >>= 7;
    }
    out.push(...encoded);
  }
  return derTag(0x06, Buffer.from(out));
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derGeneralizedTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const s = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return derTag(0x18, Buffer.from(s, 'ascii'));
}

function generateSelfSignedCert(commonName = '127.0.0.1') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const sha256WithRsa = derSequence([derOid('1.2.840.113549.1.1.11'), derTag(0x05, Buffer.alloc(0))]);
  const name = derSequence([
    derSet([derSequence([derOid('2.5.4.3'), derUtf8(commonName)])]),
  ]);
  const now = new Date();
  const later = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const validity = derSequence([derGeneralizedTime(now), derGeneralizedTime(later)]);
  const san = derSequence([
    derTag(0x87, Buffer.from([127, 0, 0, 1])), // iPAddress 127.0.0.1
    derTag(0x82, Buffer.from('localhost', 'ascii')),
  ]);
  const extensions = derTag(0xa3, [
    derSequence([
      derSequence([derOid('2.5.29.17'), derTag(0x04, san)]),
    ]),
  ]);

  const tbsCertificate = derSequence([
    derTag(0xa0, [derInteger(2)]), // v3
    derInteger(crypto.randomBytes(8)),
    sha256WithRsa,
    name,
    validity,
    name,
    publicKey,
    extensions,
  ]);

  const signature = crypto.sign('sha256', tbsCertificate, privateKey);
  const certDer = derSequence([tbsCertificate, sha256WithRsa, derBitString(signature)]);
  const b64 = certDer.toString('base64').match(/.{1,64}/g).join('\n');
  return {
    key: privateKey,
    cert: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
  };
}

module.exports = { generateSelfSignedCert };
