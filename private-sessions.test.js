'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { privateSessions } = require('./privacy/private-sessions');
const { attachSessionPipeline } = require('./privacy/request-pipeline');

function session(name, options) {
  assert.match(name, /^private-window-/);
  assert.equal(options.cache, false);
  const noop = () => {};
  const requests = {
    onBeforeRequest(_filter, handler) { this.check = handler; },
    onBeforeSendHeaders: noop, onHeadersReceived: noop, onCompleted: noop, onErrorOccurred: noop,
  };
  return Object.assign(new EventEmitter(), {
    webRequest: requests, isPersistent: () => false, cookies: { get: () => [] },
    serviceWorkers: { getAllRunning: () => ({}) }, setPermissionCheckHandler: noop,
    setPermissionRequestHandler: noop, closeAllConnections: noop, clearStorageData: noop,
    clearData: noop, clearCache: noop, clearCodeCaches: noop, clearHostResolverCache: noop, clearAuthCache: noop,
  });
}

test('private window drops pipeline references immediately, awaits destruction and wipes before reuse', async () => {
  const acquire = privateSessions(session, () => false);
  const lease = acquire();
  const target = lease.session;
  const state = attachSessionPipeline(target, { getRequestContext() { throw new Error('closed'); } });
  state.requestPolicyCache.set(1, {});
  state.navigationHops.set(2, 1);
  const page = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  let cleared = false;
  target.clearStorageData = () => { cleared = true; };
  lease.protect();
  const pending = lease.retire([page]);
  assert.deepEqual(state.deps, {});
  assert.equal(state.requestPolicyCache.size + state.navigationHops.size, 0);
  let blocked;
  target.webRequest.check({}, result => { blocked = result.cancel; });
  assert.equal(blocked, true);
  assert.notEqual(acquire().session, target);
  assert.equal(cleared, false);
  page.emit('destroyed');
  await pending;
  assert.equal(cleared, true);
  await lease.retire([]);
  assert.equal(acquire().session, target);
  assert.equal(target.listenerCount('will-download'), 0);
  assert.notEqual(acquire().session, target);
});

test('private sessions with incomplete cleanup remain isolated', async () => {
  for (const change of [
    target => { target.cookies.get = () => [{}]; },
    target => { target.serviceWorkers.getAllRunning = () => ({ 1: {} }); },
    target => { target.inUse = true; },
  ]) {
    const acquire = privateSessions(session, target => target.inUse);
    const lease = acquire();
    change(lease.session);
    await lease.retire([]);
    assert.notEqual(acquire().session, lease.session);
  }
  const acquire = privateSessions(session, () => false);
  const lease = acquire();
  lease.session.clearData = () => Promise.reject(new Error('cleanup failed'));
  let wiped = false;
  lease.session.clearStorageData = () => { wiped = true; };
  await assert.rejects(lease.retire([]), /cleanup failed/);
  assert.equal(wiped, true);
  assert.notEqual(acquire().session, lease.session);
});
