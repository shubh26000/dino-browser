'use strict';

const { domainToUnicode } = require('node:url');
const { getDomain } = require('tldts');

const targets = new Set(['google.com', 'gmail.com', 'microsoft.com', 'live.com', 'outlook.com',
  'apple.com', 'icloud.com', 'paypal.com', 'github.com', 'amazon.com', 'facebook.com',
  'instagram.com', 'whatsapp.com', 'netflix.com', 'youtube.com', 'linkedin.com']);
const confusables = new Map(Array.from('аеорсухіјѕӏαορι', (letter, i) => [letter, 'aeopcyxijslaopi'.charAt(i)]));

function suspiciousAddress(input) {
  let url;
  try { url = new URL(input); } catch { return false; }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  const host = url.hostname.replace(/\.+$/, '');
  if (url.username || url.password) return true;
  const base = getDomain(host, { allowPrivateDomains: true }) || host;
  if (targets.has(base)) return false;
  const plain = domainToUnicode(base).normalize('NFKD').replace(/\p{M}/gu, '');
  const skeleton = Array.from(plain, letter => confusables.get(letter) || letter).join('');
  if (targets.has(skeleton) || targets.has(skeleton.replace(/0/g, 'o').replace(/1/g, 'l'))) return true;
  for (const target of targets) {
    if (('.' + host).includes('.' + target + '.')) return true;
  }
  return false;
}

async function reviewExtension(extension, inspect, prompt) {
  const actual = await inspect(extension.path);
  const added = [
    ...actual.permissions.filter(p => !extension.permissions.includes(p)),
    ...actual.hostPermissions.filter(p => !extension.hostPermissions.includes(p)),
  ];
  if (actual.name !== extension.name || added.length) {
    const result = await prompt({
      type: 'warning', title: 'Review extension changes',
      message: 'Review changes to ' + extension.name + ' before loading it.',
      detail: 'Current name: ' + actual.name + '\nNew access: ' + (added.join(', ') || 'None'),
      buttons: ['Keep disabled', 'Approve changes'], defaultId: 0, cancelId: 0, noLink: true,
    });
    if (result.response !== 1) return null;
  }
  return actual;
}

module.exports = { suspiciousAddress, reviewExtension };
