'use strict';

const { spawn } = require('node:child_process');

// Only launch a known desktop control panel. No command comes from a page or renderer.
async function openLinuxSound(env = process.env, launch = spawn) {
  const desktop = (env.XDG_CURRENT_DESKTOP || '').toLowerCase().split(':');
  const controls = desktop.includes('kde')
    ? [['/usr/bin/systemsettings', 'kcm_pulseaudio'], ['/usr/bin/systemsettings5', 'kcm_pulseaudio']]
    : desktop.some(name => name.includes('cinnamon'))
      ? [['/usr/bin/cinnamon-settings', 'sound']]
      : desktop.includes('mate') ? [['/usr/bin/mate-volume-control']] : [['/usr/bin/gnome-control-center', 'sound']];
  controls.push(['/usr/bin/pavucontrol']);
  const childEnv = { ...env };
  if (env.APPIMAGE) {
    delete childEnv.LD_LIBRARY_PATH;
    delete childEnv.APPDIR;
    delete childEnv.APPIMAGE;
  }
  for (const [file, ...args] of controls) {
    const started = await new Promise(resolve => {
      const child = launch(file, args, { env: childEnv, detached: true, stdio: 'ignore' });
      child.once('error', () => resolve(false));
      child.once('spawn', () => {
        child.unref();
        resolve(true);
      });
    });
    if (started) return true;
  }
  return false;
}

module.exports = { openLinuxSound };
