const test = require('node:test');
const assert = require('node:assert/strict');
const {
  describeNavigationError,
  splitLaunchArguments,
  getHomeUrl,
  isAllowedNavigation,
  isAllowedViewSource,
  isTrustedUiUrl,
  normalizeAddress,
  searchUrl,
} = require('./navigation');

test('normalizes web addresses and keeps their paths', () => {
  assert.equal(normalizeAddress('example.com/docs'), 'https://example.com/docs');
  assert.equal(normalizeAddress('http://localhost:8000'), 'http://localhost:8000/');
});

test('uses Google search for words and invalid input', () => {
  assert.equal(
    normalizeAddress('student management'),
    'https://www.google.com/search?q=student%20management',
  );
  assert.equal(normalizeAddress(''), 'https://www.google.com');
  assert.equal(normalizeAddress('weather', 'bing'), 'https://www.bing.com/search?q=weather');
  assert.equal(getHomeUrl('duckduckgo'), 'https://duckduckgo.com');
  assert.equal(normalizeAddress('', 'toString'), 'https://www.google.com');
  assert.equal(normalizeAddress('query', 'constructor'), 'https://www.google.com/search?q=query');
  assert.equal(getHomeUrl('toString'), 'https://www.google.com');
});

test('searches pasted text containing unmatched UTF-16 surrogates', () => {
  assert.equal(normalizeAddress('find \uD83D', 'bing'), 'https://www.bing.com/search?q=find%20%EF%BF%BD');
  assert.equal(normalizeAddress('\uDC00'), 'https://www.google.com/search?q=%EF%BF%BD');
  assert.equal(normalizeAddress('find 🦖'), 'https://www.google.com/search?q=find%20%F0%9F%A6%96');
});

test('blocks unsafe navigation protocols', () => {
  assert.equal(isAllowedNavigation('https://example.com'), true);
  assert.equal(isAllowedNavigation('javascript:alert(1)'), false);
  assert.equal(isAllowedNavigation('file:///C:/Windows/win.ini'), false);
  assert.equal(isAllowedViewSource('view-source:https://example.com/path'), true);
  assert.equal(isAllowedViewSource('view-source:http://localhost:3000/'), true);
  assert.equal(isAllowedViewSource('view-source:file:///C:/Windows/win.ini'), false);
  assert.equal(isAllowedViewSource('view-source:javascript:alert(1)'), false);
});

test('only accepts the exact trusted browser UI URL', () => {
  const trustedUrl = 'file:///C:/browser/index.html';
  assert.equal(isTrustedUiUrl(trustedUrl, trustedUrl), true);
  assert.equal(isTrustedUiUrl('https://example.com', trustedUrl), false);
  assert.equal(isTrustedUiUrl(`${trustedUrl}#redirect`, trustedUrl), false);
});

test('describes common navigation failures with safe recovery guidance', () => {
  assert.deepEqual(
    describeNavigationError(-106, 'ERR_INTERNET_DISCONNECTED', 'https://example.com'),
    {
      title: 'You’re offline',
      description: 'Check your internet connection, then try again.',
      code: 'ERR_INTERNET_DISCONNECTED',
      url: 'https://example.com',
    },
  );
  assert.equal(describeNavigationError(-105, 'ERR_NAME_NOT_RESOLVED').title, 'We couldn’t find that site');
  assert.equal(describeNavigationError(-200, 'ERR_CERT_COMMON_NAME_INVALID').title, 'The connection isn’t private');
});

test('search intent, numeric queries and pasted URLs', () => {
  for (const input of ['10/2', '3.14/2', '2026/12/19', '1/2 cup', '2026#1', '2024?', '123.']) {
    assert.equal(normalizeAddress(input, 'bing'), searchUrl(input, 'bing'));
  }
  assert.equal(normalizeAddress('https://127.1/'), 'https://127.0.0.1/');
  assert.equal(normalizeAddress('192.0.2.1/docs'), 'https://192.0.2.1/docs');
  for (const text of ['123', '3.14', '123.45.6']) assert.equal(normalizeAddress(text), searchUrl(text));
  assert.equal(normalizeAddress('127.0.0.1:8000'), 'https://127.0.0.1:8000/');
  assert.equal(normalizeAddress('https://example.org/a file.pdf'), 'https://example.org/a%20file.pdf');
  assert.equal(normalizeAddress('example.org/?next=https://example.net'), 'https://example.org/?next=https://example.net');
  assert.equal(searchUrl('example.org', 'bing'), 'https://www.bing.com/search?q=example.org');
});

test('desktop launches keep all web links in order and restart without reopening them', () => {
  const args = ['--user-data-dir=/home/user/Dino profile', '--ozone-platform=wayland'];
  const urls = ['https://example.org/one', 'http://localhost:3000/two?x=1&y=2'];
  const split = splitLaunchArguments(['/opt/Dino Browser', ...args, ...urls]);
  assert.deepEqual(split, { args, urls });
  assert.deepEqual(splitLaunchArguments(['dino', ...split.args]).urls, []);
  assert.deepEqual(splitLaunchArguments(['dino', 'file:///tmp/example', 'javascript:void(0)', '--url=https://example.org']).urls, []);
});
