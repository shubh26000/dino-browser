#!/usr/bin/env bash
set -euo pipefail

# Called only in a disposable session with a private HOME, runtime dir and D-Bus.
export XDG_SESSION_TYPE=wayland LIBGL_ALWAYS_SOFTWARE=1
unset DISPLAY
if [[ "$XDG_CURRENT_DESKTOP" == KDE ]]; then
  export KDE_SESSION_VERSION=5 KDE_FULL_SESSION=true QT_QPA_PLATFORM=wayland
  kwin_wayland --virtual --width 1366 --height 900 --no-lockscreen --socket dino-ci &
else
  weston --backend=headless-backend.so --width=1366 --height=900 --socket=dino-ci --idle-time=0 &
fi
compositor=$!
export WAYLAND_DISPLAY=dino-ci
for attempt in {1..100}; do
  kill -0 "$compositor"
  if wayland-info >"$HOME/wayland-info.log" 2>/dev/null; then break; fi
  sleep .2
done
grep -q xdg_wm_base "$HOME/wayland-info.log"
dbus-update-activation-environment WAYLAND_DISPLAY XDG_CURRENT_DESKTOP XDG_SESSION_TYPE
if [[ "$XDG_CURRENT_DESKTOP" == KDE ]]; then
  python3 test/e2e/linux-wallet.py
  QT_QUICK_BACKEND=software plasmashell --no-respawn >"$HOME/plasma.log" 2>&1 &
  plasma=$!
  for attempt in {1..100}; do
    if gdbus introspect --session --dest org.kde.plasmashell --object-path /PlasmaShell 2>/dev/null | grep -q 'org.kde.PlasmaShell'; then break; fi
    sleep .2
  done
  kill -0 "$plasma" || { tail -40 "$HOME/plasma.log"; exit 1; }
  gdbus call --session --dest org.kde.plasmashell --object-path /PlasmaShell --method org.freedesktop.DBus.Peer.Ping
else
  eval "$(printf %s "$(openssl rand -hex 20)" | gnome-keyring-daemon --unlock --components=secrets)"
fi
node test/e2e/linux-preview.js "$DINO_EXE"
node test/e2e/desktop-new-tab.js
kill -0 "$compositor"
if [[ "$XDG_CURRENT_DESKTOP" == KDE ]]; then kill -0 "$plasma"; fi
