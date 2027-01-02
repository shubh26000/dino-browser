'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');
const { setImmediate } = require('node:timers/promises');
const { tabLimit, creationLimit, handlePageOpens, toggleFullscreen, trackPlayer, detachView } = require('./mac-stability');

test('tab and window bursts stop before allocation, recover, and coalesce notices', () => {
  let time = 0;
  const warnings = [];
  const allow = creationLimit(5, 3, full => warnings.push(full), () => time);
  assert.ok(allow(0) && allow(1) && allow(2));
  for (let i = 0; i < 5000; i++) assert.equal(allow(3), false);
  assert.deepEqual(warnings, [false]);
  time += 3100;
  assert.equal(allow(3), true);
  assert.equal(allow(5), false);
  assert.deepEqual(warnings, [false, true]);
  assert.equal(tabLimit(() => {})(100), false);
});

test('one recent source interaction allows at most one tab and cannot outlive its owner', async () => {
  let now = 0, active = true;
  const events = new EventEmitter();
  events.isDestroyed = () => false;
  events.setWindowOpenHandler = fn => { events.request = fn; };
  const opened = [];
  handlePageOpens(events, () => active, url => url === 'https://example.org/', url => opened.push(url), () => now);
  const request = () => assert.deepEqual(events.request({ url: 'https://example.org/' }), { action: 'deny' });
  const click = () => events.emit('before-mouse-event', {}, { type: 'mouseDown', button: 'left' });
  request();
  click();
  now += 1500;
  request();
  click();
  events.emit('did-navigate');
  request();
  click();
  for (let i = 0; i < 200; i++) request();
  await setImmediate();
  assert.equal(opened.length, 1);
  click();
  request();
  active = false;
  await setImmediate();
  assert.equal(opened.length, 1);
});

test('native fullscreen transitions are serialized and cleaned up', async () => {
  const win = new EventEmitter();
  const calls = [];
  win.focus = () => {};
  let closed = false;
  win.isDestroyed = () => closed;
  win.setFullScreen = flag => calls.push(flag);
  win.isFullScreen = () => calls.length > 0;
  toggleFullscreen(win);
  toggleFullscreen(win);
  await setImmediate();
  assert.deepEqual(calls, [true]);
  toggleFullscreen(win);
  win.emit('enter-full-screen');
  await setImmediate();
  await setImmediate();
  closed = true;
  win.emit('closed');
  assert.deepEqual(calls, [true, false]);
  assert.equal(win.listenerCount('leave-full-screen'), 0);
});

function playbackFixture(simple = false) {
  const calls = [];
  const win = {
    isFullScreen: () => false, isSimpleFullScreen: () => simple,
    isDestroyed: () => false, isMinimized: () => false, isFocused: () => true,
    setSimpleFullScreen(flag) { simple = flag; calls.push(flag); },
    contentView: { removeChildView() {} },
  };
  function makeView() {
    const contents = new EventEmitter();
    const view = { webContents: contents, active: true, changes: [], cancelled: 0 };
    contents.isDestroyed = () => false;
    contents.executeJavaScriptInIsolatedWorld = () => { view.cancelled++; return Promise.resolve(); };
    trackPlayer(win, view, () => view.active, value => view.changes.push(value));
    return view;
  }
  return { win, makeView, calls };
}

test('Mac player expands only the foreground window and preserves browser fullscreen', () => {
  for (const simple of [false, true]) {
    const { win, makeView, calls } = playbackFixture(simple);
    const view = makeView();
    view.active = false;
    view.webContents.emit('enter-html-full-screen');
    view.active = true;
    win.isFocused = () => false;
    view.webContents.emit('enter-html-full-screen');
    assert.equal(view.cancelled, 2);
    assert.deepEqual(calls, []);
    win.isFocused = () => true;
    view.webContents.emit('enter-html-full-screen');
    view.webContents.emit('enter-html-full-screen');
    view.webContents.emit('leave-html-full-screen');
    assert.deepEqual(calls, simple ? [] : [true, false]);
    assert.deepEqual(view.changes, [true, false]);
  }
});

test('detaching, crashing or closing a player restores only its own window once', () => {
  const { win, makeView, calls } = playbackFixture();
  const a = makeView(), b = makeView();
  a.webContents.emit('enter-html-full-screen');
  detachView(win, a);
  assert.equal(a.cancelled, 1);
  b.webContents.emit('enter-html-full-screen');
  a.webContents.emit('leave-html-full-screen');
  a.webContents.emit('destroyed');
  assert.equal(win.isSimpleFullScreen(), true);
  b.webContents.emit('render-process-gone');
  b.webContents.emit('destroyed');
  assert.deepEqual(calls, [true, false, true, false]);
  const c = makeView();
  c.webContents.emit('enter-html-full-screen');
  c.webContents.emit('destroyed');
  assert.equal(win.isSimpleFullScreen(), false);
});
