'use strict';

const { randomUUID } = require('node:crypto');
const { detachSessionPipeline } = require('./request-pipeline');

const deny = () => false;
function denyRequest(_contents, _permission, callback) { callback(false); }
function denyDownload(event) { event.preventDefault(); }

// Electron keeps every Session alive for the lifetime of the process. Give
// each open window exclusive use of a memory-only partition. A dirty or
// incompletely cleared partition must never be assigned to another window.
function privateSessions(create, inUse) {
  const idle = [];
  return function acquire() {
    const target = idle.pop() ?? create('private-window-' + randomUUID(), { cache: false });
    if (target.isPersistent()) throw new Error('Private browsing requires a memory-only session');
    target.off('will-download', denyDownload);
    let retired = false;
    return {
      session: target,
      protect() {
        target.setPermissionRequestHandler(denyRequest);
        target.setPermissionCheckHandler(deny);
        target.on('will-download', denyDownload);
      },
      async retire(pages) {
        if (retired) return;
        retired = true;
        detachSessionPipeline(target);
        target.setPermissionRequestHandler(denyRequest);
        target.setPermissionCheckHandler(deny);
        target.off('will-download', denyDownload);
        target.on('will-download', denyDownload);
        // Include pages already closing after tab removal or navigation.
        await Promise.all(pages.filter(page => !page.isDestroyed()).map(page =>
          new Promise(resolve => page.once('destroyed', resolve))));
        // Keep trying the independent wipes if one operation fails, but
        // quarantine the partition on any failure.
        let failed = false;
        for (const clear of [
          () => target.closeAllConnections(), () => target.clearData(),
          () => target.clearStorageData(), () => target.clearAuthCache(),
          () => target.clearCache(), () => target.clearHostResolverCache(),
          () => target.clearCodeCaches({}), () => target.closeAllConnections(),
        ]) {
          try { await clear(); } catch { failed = true; }
        }
        if (failed) throw new Error('Private session cleanup failed');
        if (inUse(target) || Object.keys(target.serviceWorkers.getAllRunning()).length ||
          (await target.cookies.get({})).length) return;
        idle.push(target);
      },
    };
  };
}

module.exports = { privateSessions };
