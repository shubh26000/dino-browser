'use strict';

const { performance } = require('node:perf_hooks');
const { setImmediate } = require('node:timers');

// Limit creation at the allocation boundary, including IPC, menu and shortcut paths.
// Use elapsed time so a system clock adjustment cannot disable the guard.
function creationLimit(max, burst, report, now = () => performance.now()) {
  let recent = [];
  let lastWarning = -Infinity;
  return (count) => {
    const time = now();
    recent = recent.filter(stamp => time - stamp < 3000);
    if (count && (count >= max || recent.length >= burst)) {
      if (time - lastWarning >= 3000) {
        lastWarning = time;
        report(count >= max);
      }
      return false;
    }
    recent.push(time);
    return true;
  };
}

function tabLimit(report) {
  return creationLimit(100, 12, full => report(full
    ? 'Close a tab before opening another.'
    : 'Dino paused rapid tab creation. Try again in a few seconds.'));
}

// A renderer can issue many requests from a timer, including during page load.
// Only a fresh physical interaction in the visible source can authorize one.
function handlePageOpens(contents, active, allowed, open, now = () => performance.now()) {
  let expires = -Infinity;
  const reset = () => { expires = -Infinity; };
  contents.on('before-mouse-event', (_, input) => {
    if (input.type === 'mouseDown' && ['left', 'middle'].includes(input.button) && active()) expires = now() + 1200;
  });
  contents.on('before-input-event', (_, input) => {
    if (input.type === 'keyDown' && !input.isAutoRepeat && ['Enter', 'Space'].includes(input.code)
        && !input.meta && !input.control && !input.alt && active()) expires = now() + 1200;
  });
  contents.on('did-navigate', reset);
  contents.on('blur', reset);
  contents.setWindowOpenHandler(({ url }) => {
    const fresh = now() < expires;
    reset();
    if (fresh && active() && allowed(url)) {
      setImmediate(() => {
        if (!contents.isDestroyed() && active()) open(url);
      });
    }
    return { action: 'deny' };
  });
}

// An HTML player borrows the current window, never a native fullscreen Space.
// Only that player may undo the change, and only if it expanded the window.
const players = new WeakMap();

function trackPlayer(win, view, active, changed) {
  const contents = view.webContents;
  function finish() {
    const current = players.get(win);
    if (current?.view !== view) return;
    players.delete(win);
    if (win.isDestroyed()) return;
    if (current.expanded && win.isSimpleFullScreen()) win.setSimpleFullScreen(false);
    changed(false);
  }
  function cancel() {
    finish();
    // Detaching a WebContentsView need not make Chromium leave DOM fullscreen.
    if (!contents.isDestroyed()) {
      void contents.executeJavaScriptInIsolatedWorld(1049, [
        { code: 'document.fullscreenElement && document.exitFullscreen()' },
      ]).catch(() => {}); // The document may already have navigated away.
    }
  }
  contents.on('enter-html-full-screen', () => {
    if (win.isDestroyed() || contents.isDestroyed()) return;
    if (!active() || !win.isFocused() || win.isMinimized()) return cancel();
    const player = players.get(win);
    if (player) {
      if (player.view !== view) cancel();
      return;
    }
    const expanded = !win.isSimpleFullScreen() && !win.isFullScreen();
    players.set(win, { view, expanded, cancel });
    if (expanded) win.setSimpleFullScreen(true);
    changed(true);
  });
  contents.on('leave-html-full-screen', finish);
  contents.on('render-process-gone', finish);
  contents.once('destroyed', finish);
}

function detachView(win, view) {
  const player = players.get(win);
  if (player?.view === view) player.cancel();
  win.contentView.removeChildView(view);
}

const transitions = new WeakMap();
function toggleFullscreen(win) {
  if (!win || win.isDestroyed()) return;
  // Browser panels are child windows. Keep them in the same macOS Space
  // instead of moving the owner to another Space while a panel resigns key.
  if (process.platform === 'darwin' && win.setSimpleFullScreen) {
    const player = players.get(win);
    if (player) return player.cancel();
    win.focus();
    if (win.isSimpleFullScreen()) win.setSimpleFullScreen(false);
    else if (win.isFullScreen()) win.setFullScreen(false);
    else win.setSimpleFullScreen(true);
    return;
  }
  const previous = transitions.get(win);
  if (previous) {
    // Cocoa may already report the new state before finishing the animation.
    // Preserve one intentional reversal, without starting a second transition.
    if (win.isFullScreen() === previous.entering) previous.reverse = true;
    return;
  }
  const entering = !win.isFullScreen();
  const transition = { entering, reverse: false };
  transitions.set(win, transition);
  const event = entering ? 'enter-full-screen' : 'leave-full-screen';
  const finish = () => {
    clearTimeout(timer);
    transitions.delete(win);
    win.removeListener(event, finish);
    win.removeListener('closed', finish);
    if (transition.reverse && !win.isDestroyed() && win.isFullScreen() === entering) {
      setImmediate(() => {
        if (!win.isDestroyed() && !transitions.has(win) && win.isFullScreen() === entering) toggleFullscreen(win);
      });
    }
  };
  const timer = setTimeout(finish, 4000);
  win.once(event, finish);
  win.once('closed', finish);
  const apply = () => {
    if (win.isDestroyed() || transitions.get(win) !== transition) return;
    win.focus();
    win.setFullScreen(entering);
  };
  // Let the child panel resign key window before AppKit changes Spaces.
  if (process.platform === 'darwin') setImmediate(apply);
  else apply();
}

module.exports = { creationLimit, tabLimit, handlePageOpens, toggleFullscreen, trackPlayer, detachView };
