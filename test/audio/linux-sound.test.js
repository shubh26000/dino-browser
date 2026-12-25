'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { openLinuxSound } = require('../../audio/linux-sound');

test('Linux sound controls select desktop tools and fall back without passing AppImage libraries', async () => {
  const attempts = [];
  const launch = (program, args, options) => {
    attempts.push([program, args]);
    assert.equal(options.env.LD_LIBRARY_PATH, undefined);
    assert.equal(options.env.WAYLAND_DISPLAY, 'wayland-0');
    const child = new EventEmitter();
    child.unref = () => {};
    process.nextTick(() => child.emit(program.endsWith('systemsettings5') ? 'spawn' : 'error'));
    return child;
  };
  const env = { XDG_CURRENT_DESKTOP: 'KDE', APPIMAGE: '/app', LD_LIBRARY_PATH: '/mount', WAYLAND_DISPLAY: 'wayland-0' };
  assert.equal(await openLinuxSound(env, launch), true);
  assert.equal(env.LD_LIBRARY_PATH, '/mount');
  assert.deepEqual(attempts.pop(), ['/usr/bin/systemsettings5', ['kcm_pulseaudio']]);
  attempts.length = 0;
  assert.equal(await openLinuxSound({ ...env, XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }, launch), false);
  assert.deepEqual(attempts, [['/usr/bin/gnome-control-center', ['sound']], ['/usr/bin/pavucontrol', []]]);
});
