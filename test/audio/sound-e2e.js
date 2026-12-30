'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { launchBrowser } = require('../e2e/harness');
const evidence = process.argv.find((arg) => arg.startsWith('--evidence='))?.slice(11);
const scale = process.argv.find((arg) => arg.startsWith('--scale='))?.slice(8);
const measurePower = process.argv.includes('--measure-power');

function tone(silentAfter = 3) {
  const rate = 48000, samples = rate * 3, bytes = 2 * samples;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(bytes + 36, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(bytes, 40);
  for (let i = 0; i < Math.min(samples, rate * silentAfter); i += 1) wav.writeInt16LE(Math.round(625 * Math.sin(i * 2 * Math.PI * 440 / rate)), 44 + i * 2);
  return wav;
}

async function server(send) {
  const instance = http.createServer(send);
  await new Promise((resolve, reject) => {
    instance.once('error', reject);
    instance.listen(0, '127.0.0.1', resolve);
  });
  return { instance, origin: `http://127.0.0.1:${instance.address().port}` };
}

async function pageReady(app, url) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const ready = await app.evaluate(({ webContents }, url) => {
      const page = webContents.getAllWebContents().find((entry) => entry.getURL() === url);
      return page && !page.isLoadingMainFrame();
    }, url);
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Fixture failed to finish loading: ${url}`);
}

function waitForSoundPanel(app) {
  return app.waitForEvent('window', { timeout: 8000,
    predicate: (page) => page.waitForURL('**/audio/sound-panel.html', { timeout: 2500 }).then(() => true, () => false),
  });
}

function sampleSoundCpu(app, url) {
  return app.evaluate(async ({ app, BrowserWindow, webContents }, url) => {
    const shell = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('/index.html'));
    const media = webContents.getAllWebContents().find((page) => page.getURL() === url);
    const targets = { shell: shell.webContents.getOSProcessId(), media: media.getOSProcessId(), main: process.pid };
    app.getAppMetrics();
    const samples = [];
    for (let i = 0; i < 5; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const metrics = app.getAppMetrics();
      const reads = Object.entries(targets).map(([name, pid]) => [name, metrics.find((entry) => entry.pid === pid)?.cpu.percentCPUUsage ?? null]);
      const gpu = metrics.find((entry) => entry.type === 'GPU');
      samples.push(Object.fromEntries([...reads, ['gpuProcess', gpu?.cpu.percentCPUUsage ?? null]]));
    }
    return samples;
  }, url);
}

async function main() {
  const wav = tone();
  const quiet = tone(0.68);
  function audio(req, res) {
    const data = req.url === '/quiet.wav' ? quiet : wav;
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': data.length,
      ...(req.url === '/cors.wav' ? { 'Access-Control-Allow-Origin': '*' } : {}) });
    res.end(data);
  }
  const cross = await server(audio);
  const fixture = await server((req, res) => {
    if (req.url === '/tone.wav' || req.url === '/quiet.wav') return audio(req, res);
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><title>Sound regression fixture</title><audio id="sound-test" controls loop src="/tone.wav"></audio>');
  });
  let browser;
  let step = 'launch';
  try {
    browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'sound-e2e',
      extraArgs: scale ? [`--force-device-scale-factor=${scale}`] : [] });
    const { electronApp: app, uiPage: ui } = browser;
    await ui.evaluate((url) => window.browser.navigate(url), fixture.origin);
    await ui.waitForFunction((origin) => document.querySelector('#address').value.startsWith(origin), fixture.origin);
    await pageReady(app, fixture.origin + '/');
    const capsule = ui.locator('#sound-capsule');
    const initialAddress = await ui.locator('#address').boundingBox();
    await capsule.evaluate((element) => {
      globalThis.soundRevealedAt = 0;
      const observer = new window.MutationObserver(() => {
        if (!element.classList.contains('sound-visible')) return;
        globalThis.soundRevealedAt = Date.now();
        observer.disconnect();
      });
      observer.observe(element, { attributes: true, attributeFilter: ['class'] });
    });
    await app.evaluate(async ({ webContents }, origin) => {
      const wc = webContents.getAllWebContents().find((item) => item.getURL().startsWith(origin));
      globalThis.soundEventAt = 0;
      function firstAudible(event) {
        if (!event.audible) return;
        globalThis.soundEventAt = Date.now();
        wc.removeListener('audio-state-changed', firstAudible);
      }
      wc.on('audio-state-changed', firstAudible);
      await wc.executeJavaScript('document.querySelector("#sound-test").play()', true);
    }, fixture.origin);
    await capsule.waitFor({ state: 'visible', timeout: 8000 });
    const audibleAt = await app.evaluate(() => globalThis.soundEventAt);
    const reveal = (await ui.evaluate(() => globalThis.soundRevealedAt)) - audibleAt;
    assert.ok(audibleAt && reveal >= 280 && reveal <= 500, `audible event to capsule: ${reveal} ms`);
    assert.deepEqual(await ui.locator('#address').boundingBox(), initialAddress, 'The reserved capsule slot cannot move the address field');
    if (measurePower) console.log(JSON.stringify({ stage: 'direct', cpuPercent: await sampleSoundCpu(app, fixture.origin + '/') }));

    const panelGeometry = () => app.evaluate(({ BrowserWindow }) => {
      const parent = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('/index.html'));
      const page = parent.contentView.children.find((view) => view.webContents?.getURL().startsWith('http:'));
      const panel = parent.getChildWindows().find((win) => win.webContents.getURL().endsWith('/sound-panel.html'));
      return { page: page.getBounds(), panel: panel?.getBounds(), parent: parent.getContentBounds() };
    });
    const before = await panelGeometry();
    const animated = await capsule.locator('.sound-mini i').first().evaluate((bar) => bar.getAnimations().some((animation) => animation.playState === 'running'));
    assert.equal(animated, true, 'Direct playback should animate the activity bars before EQ is enabled');
    step = 'open floating Sound';
    const pendingPanel = waitForSoundPanel(app);
    await capsule.click();
    const panel = await pendingPanel;
    const dock = panel.locator('#sound-dock');
    await dock.waitFor({ state: 'visible' });
    const displayed = await panelGeometry();
    assert.deepEqual(displayed.page, before.page, 'Opening Sound must preserve the website viewport');
    assert.ok(displayed.panel.y < displayed.parent.y + displayed.page.y + displayed.page.height
      && displayed.panel.y + displayed.panel.height > displayed.parent.y + displayed.page.y, 'Sound must overlap the webpage');
    step = 'check Sound contrast in dark and light themes';
    const { theme: originalTheme } = await ui.evaluate(async () => (await window.browser.getLibrary()).settings);
    for (const theme of ['night', 'daylight']) {
      await ui.evaluate((value) => window.browser.updateSettings({ theme: value }), theme);
      await panel.locator(`body.palette-${theme}`).waitFor();
      const ratios = await dock.evaluate((root) => {
        const card = root.querySelector('.sound-card');
        const base = document.createElement('span');
        base.style.backgroundColor = 'var(--surface-1)';
        card.append(base);
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.globalCompositeOperation = 'copy';
        const luminance = (color) => {
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
          const linear = (value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
        };
        const contrast = (foreground, background) => {
          const first = luminance(foreground) + 0.05;
          const second = luminance(background) + 0.05;
          return Math.max(first, second) / Math.min(first, second);
        };
        const controls = [...card.querySelectorAll('.sound-heading select, .sound-actions select')];
        const ratios = controls.map((control) => {
          const { color, backgroundColor } = window.getComputedStyle(control);
          return contrast(color, backgroundColor);
        });
        const caption = card.querySelector('.sound-label');
        ratios.push(contrast(window.getComputedStyle(caption).color, window.getComputedStyle(base).backgroundColor));
        base.remove();
        return ratios;
      });
      assert.equal(ratios.length, 3, 'Profile, preset and caption contrast must all be measured');
      assert.ok(ratios.every((ratio) => ratio >= 4.5), `${theme} Sound contrast: ${ratios.join(', ')}`);
    }
    await ui.evaluate((theme) => window.browser.updateSettings({ theme }), originalTheme);
    await dock.getByRole('button', { name: 'Use EQ on this site' }).click();
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 9000 });
    step = 'route EQ and compare output peak';
    const outputLevel = dock.locator('meter');
    await outputLevel.waitFor({ state: 'visible' });
    const cleanLevel = await outputLevel.evaluate((node) => node.value);
    await dock.getByLabel('Volume boost').focus();
    await panel.keyboard.press('End');
    await panel.waitForFunction((baseline) => document.querySelector('meter').value > baseline * 1.5, cleanLevel);
    const boostedLevel = await outputLevel.evaluate((node) => node.value);
    await dock.getByRole('button', { name: 'Hold to compare' }).focus();
    await panel.keyboard.down('Space');
    await panel.waitForFunction((baseline) => document.querySelector('meter').value <= baseline + 1, cleanLevel);
    await panel.keyboard.up('Space');
    await panel.waitForFunction((baseline) => document.querySelector('meter').value > baseline * 1.5, cleanLevel);
    await dock.getByLabel('Volume boost').focus();
    await panel.keyboard.press('Home');
    if (measurePower) console.log(JSON.stringify({ stage: 'eq-with-dock', cpuPercent: await sampleSoundCpu(app, fixture.origin + '/') }));
    const frameGaps = await ui.evaluate(async () => {
      const times = [];
      for (let i = 0; i < 45; i += 1) {
        const frame = await new Promise(requestAnimationFrame);
        times.push(frame);
      }
      return times.slice(1).map((time, i) => +(time - times.at(i)).toFixed(1)).sort((a, b) => a - b);
    });
    if (evidence) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      await fs.mkdir(evidence, { recursive: true });
      if (scale) await panel.screenshot({ path: path.join(evidence, `sound-scale-${scale}.png`) });
      else {
        for (const theme of ['night', 'daylight', 'aurora', 'ember', 'green', 'high-contrast']) {
          await ui.evaluate((theme) => window.browser.updateSettings({ theme, highContrast: theme === 'high-contrast' }), theme);
          await ui.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          await panel.screenshot({ path: path.join(evidence, `sound-${theme}.png`) });
        }
        await ui.evaluate(() => window.browser.updateSettings({ theme: 'night', highContrast: false, reduceEffects: true }));
        await ui.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await panel.screenshot({ path: path.join(evidence, 'sound-reduce-effects.png') });
        await ui.evaluate(() => window.browser.updateSettings({ reduceEffects: false }));
        await panel.emulateMedia({ forcedColors: 'active' });
        await panel.screenshot({ path: path.join(evidence, 'sound-forced-colors.png') });
        await panel.emulateMedia({ forcedColors: null });
        const previous = await app.evaluate(({ BrowserWindow }) => {
          const win = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().includes('/index.html'));
          const maximized = win.isMaximized();
          const bounds = win.getNormalBounds();
          if (maximized) win.unmaximize();
          win.setBounds({ ...bounds, width: 800 });
          return { maximized, bounds };
        });
        await ui.waitForFunction(() => window.innerWidth <= 810, null, { timeout: 8000 });
        assert.ok((await capsule.boundingBox()).width < 40, 'The narrow-window capsule should be icon-only');
        await ui.screenshot({ path: path.join(evidence, 'sound-narrow.png') });
        await app.evaluate(({ BrowserWindow }, { maximized, bounds }) => {
          const win = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().includes('/index.html'));
          win.setBounds(bounds);
          if (maximized) win.maximize();
        }, previous);
        await ui.waitForFunction(() => window.innerWidth > 800);
      }
    }

    function media(code) {
      return app.evaluate(({ webContents }, { origin, code }) => webContents.getAllWebContents()
        .find((item) => item.getURL().startsWith(origin)).executeJavaScript(code, true), { origin: fixture.origin, code });
    }
    assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'The verified parallel stream has taken over');
    step = 'output change';
    const deviceSwap = await media(`(() => {
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      const player = document.querySelector('#sound-test');
      return { muted: player.muted, paused: player.paused };
    })()`);
    assert.deepEqual(deviceSwap, { muted: false, paused: false }, 'An output change must restore direct sound immediately and keep playing');
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 9000 });
    await ui.evaluate(() => {
      window.browser.onSoundState((value) => { globalThis.latestSoundState = value; });
    });
    await ui.waitForFunction(() => Array.isArray(globalThis.latestSoundState?.spectrum));
    step = 'battery policy and reopen';
    await app.evaluate(({ powerMonitor }) => {
      globalThis.restoreSoundTestPower = powerMonitor.isOnBatteryPower;
      powerMonitor.isOnBatteryPower = () => true;
    });
    try {
      await panel.keyboard.press('Escape');
      await ui.waitForFunction(() => !globalThis.latestSoundState?.panel
        && globalThis.latestSoundState?.routed && globalThis.latestSoundState.spectrum === null);
      assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'Battery policy must keep the active audio route');
      if (measurePower) console.log(JSON.stringify({ stage: 'simulated-battery-capsule', cpuPercent: await sampleSoundCpu(app, fixture.origin + '/') }));
      await capsule.click();
      await ui.waitForFunction(() => globalThis.latestSoundState?.panel && Array.isArray(globalThis.latestSoundState.spectrum));
    } finally {
      await app.evaluate(({ powerMonitor }) => {
        powerMonitor.isOnBatteryPower = globalThis.restoreSoundTestPower;
        delete globalThis.restoreSoundTestPower;
      });
    }
    step = 'comparison control';
    const compare = dock.getByRole('button', { name: 'Hold to compare' });
    await compare.focus();
    await panel.keyboard.down('Space');
    await dock.getByText('Comparing the unprocessed audio.', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'A/B must keep the verified stream and crossfade inside the graph');
    await panel.keyboard.up('Space');
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });

    step = 'source compatibility';
    await dock.getByLabel('Enable EQ').uncheck();
    await dock.getByText('Original playback is active.', { exact: true }).waitFor();
    assert.equal(await media('document.querySelector("#sound-test").muted'), false, 'Turning off EQ restores native playback');
    await dock.getByLabel('Enable EQ').check();
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    await dock.getByRole('button', { name: 'Use original audio' }).click();
    await dock.getByText('This site is excluded. Original playback is active.').waitFor();
    await dock.getByRole('button', { name: 'Use EQ on this site' }).click();
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });

    await media(`(() => { const e = document.querySelector('#sound-test'); e.src = ${JSON.stringify(cross.origin + '/tone.wav')}; return e.play(); })()`);
    await dock.getByText(/plays directly because|Original playback is active/).waitFor({ timeout: 8000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), false, 'A cross-origin source switch must restore direct output');
    await media(`(() => { const e = document.querySelector('#sound-test'); e.crossOrigin = 'anonymous'; e.src = ${JSON.stringify(cross.origin + '/cors.wav')}; return e.play(); })()`);
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    await media(`(() => { const e = document.querySelector('#sound-test'); e.src = '/tone.wav'; return e.play(); })()`);
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    await media(`document.querySelector('#sound-test').dispatchEvent(new MediaEncryptedEvent('encrypted', { initDataType: 'cenc' }))`);
    await dock.getByText('Protected audio plays directly.', { exact: true }).waitFor({ timeout: 6000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), false);
    await media(`(async () => {
      const old = document.querySelector('#sound-test');
      old.pause();
      const next = document.createElement('audio');
      next.id = 'sound-test';
      next.loop = true;
      window.soundBlobUrl = URL.createObjectURL(await (await fetch('/tone.wav')).blob());
      next.src = window.soundBlobUrl;
      old.replaceWith(next);
      await next.play();
    })()`);
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    step = 'Media Source playback';
    await media(`(async () => {
      const mime = 'audio/webm; codecs="opus"';
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = 0.03;
      tone.connect(gain).connect(output);
      tone.start();
      const recorder = new MediaRecorder(output.stream, { mimeType: mime });
      const recorded = new Promise((resolve) => recorder.addEventListener('dataavailable', (e) => resolve(e.data), { once: true }));
      recorder.start();
      await new Promise((resolve) => setTimeout(resolve, 900));
      recorder.stop();
      const bytes = await (await recorded).arrayBuffer();
      await context.close();
      const old = document.querySelector('#sound-test');
      old.pause();
      const player = document.createElement('video');
      player.id = 'sound-test';
      const source = new MediaSource();
      player.src = URL.createObjectURL(source);
      const opened = new Promise((resolve) => source.addEventListener('sourceopen', resolve, { once: true }));
      old.replaceWith(player);
      await opened;
      const buffer = source.addSourceBuffer(mime);
      const appended = new Promise((resolve) => buffer.addEventListener('updateend', resolve, { once: true }));
      buffer.appendBuffer(bytes);
      await appended;
      source.endOfStream();
      await player.play();
    })()`);
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 3000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'Media Source audio must reach the verified EQ route');
    step = 'MediaStream and sound preferences';
    await media(`(async () => {
      document.querySelector('#sound-test').pause();
      URL.revokeObjectURL(window.soundBlobUrl);
      const old = document.querySelector('#sound-test');
      const next = document.createElement('audio');
      next.id = 'sound-test';
      old.replaceWith(next);
      const ctx = new AudioContext(), signal = ctx.createOscillator(), gain = ctx.createGain();
      const out = ctx.createMediaStreamDestination();
      gain.gain.value = 0.02;
      signal.connect(gain).connect(out);
      next.srcObject = out.stream;
      window.soundTestContext = ctx;
      await ctx.resume();
      signal.start();
      await next.play();
    })()`);
    await dock.getByText('Calls and live streams attached by the page play directly.').waitFor({ timeout: 6000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), false);

    await dock.getByRole('button', { name: 'Remember curve for this site' }).click();
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    await ui.waitForFunction(async (origin) => Boolean((await window.browser.getLibrary()).sound.sites[origin]?.eq), fixture.origin);
    await dock.getByLabel('Preset').selectOption('bass');
    await dock.getByLabel('Profile').selectOption('headphones');
    await ui.waitForFunction(async (origin) => {
      const { sound } = await window.browser.getLibrary();
      // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
      return sound.sites[origin]?.eq.preset === 'bass' && sound.sites[origin].profile === 'headphones';
    }, fixture.origin);
    const globalSound = await ui.evaluate(async () => (await window.browser.getLibrary()).sound);
    assert.equal(globalSound.profile, 'speakers');
    assert.equal(globalSound.profiles.speakers.preset, 'flat');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    const stored = await fs.readFile(path.join(browser.profileDir, 'browser-data.enc'), 'utf8');
    assert.match(stored, /^ChromiumBrowserEncrypted:v1\n/);
    assert.ok(!stored.includes(fixture.origin));
    await media(`(async () => {
      const next = new Audio('/quiet.wav');
      next.id = 'sound-test';
      const previous = document.querySelector('#sound-test');
      previous.pause();
      previous.replaceWith(next);
      await window.soundTestContext.close();
      await next.play();
    })()`);
    await dock.getByText('Dino restored direct playback and excluded this site after detecting silence.').waitFor({ timeout: 7500 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), false);
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    await ui.waitForFunction(async (origin) => (await window.browser.getLibrary()).sound.sites[origin]?.allow === false, fixture.origin);
    await dock.getByRole('button', { name: 'Reload without EQ' }).click();
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    await ui.waitForFunction(async (origin) => (await window.browser.getLibrary()).sound.sites[origin]?.allow === false, fixture.origin);
    await ui.evaluate(() => window.browser.clearBrowsingData({ history: false, websiteData: false, cache: true }));
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    assert.equal(await ui.evaluate(async (origin) => (await window.browser.getLibrary()).sound.sites[origin]?.allow, fixture.origin), false);
    await ui.evaluate(() => window.browser.clearBrowsingData({ history: true, websiteData: false, cache: false }));
    await ui.waitForFunction(async () => Object.keys((await window.browser.getLibrary()).sound.sites).length === 0);
    await panel.keyboard.press('Escape');
    await ui.waitForFunction(() => document.querySelector('#sound-capsule').getAttribute('aria-expanded') === 'false');
    await ui.mouse.move(1, 1);
    await ui.locator('#address').focus();
    await media('document.querySelector("#sound-test").pause()');
    await capsule.waitFor({ state: 'hidden', timeout: 12500 });
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.locator('#settings-section-sound').getByText('Advanced filters and import').waitFor();
    step = 'private window';
    const pendingPrivate = app.waitForEvent('window', { timeout: 12000 });
    await ui.evaluate(() => window.browser.newPrivateWindow());
    const privateUi = await pendingPrivate;
    await privateUi.waitForSelector('.tab.active');
    await privateUi.evaluate((url) => window.browser.navigate(url + '/private'), fixture.origin);
    await pageReady(app, fixture.origin + '/private');
    await app.evaluate(async ({ webContents }, url) => {
      const page = webContents.getAllWebContents().find((entry) => entry.getURL() === url);
      await page.executeJavaScript('document.querySelector("#sound-test").play()', true);
    }, fixture.origin + '/private');
    const pendingPrivatePanel = waitForSoundPanel(app);
    await privateUi.locator('#sound-capsule').click({ timeout: 8000 });
    const privatePanel = await pendingPrivatePanel;
    await privatePanel.locator('#sound-dock').getByRole('button', { name: 'Use EQ on this site' }).click();
    await privatePanel.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    assert.equal(await ui.evaluate(async () => Object.keys((await window.browser.getLibrary()).sound.sites).length), 0,
      'A private-window allow rule must not be saved to the regular profile');
    const privatePanelClosed = privatePanel.waitForEvent('close', { timeout: 8000 });
    await app.evaluate(({ BrowserWindow }) => {
      const panel = BrowserWindow.getAllWindows().find((win) => !win.isDestroyed() && win.isVisible()
        && win.webContents.getURL().endsWith('/audio/sound-panel.html'));
      if (!panel) throw new Error('Private Sound popup must still be open before closing the browser');
      panel.getParentWindow().close();
    });
    await privatePanelClosed;
    step = 'close regular browser with Sound visible';
    await ui.evaluate(() => window.browser.soundUpdate({ capsule: 'always' }));
    await capsule.click();
    await ui.waitForFunction(() => document.querySelector('#sound-capsule').getAttribute('aria-expanded') === 'true');
    await dock.getByRole('button', { name: 'Close', exact: true }).focus();
    const finalPanelClosed = panel.waitForEvent('close', { timeout: 8000 });
    await app.evaluate(({ BrowserWindow }) => {
      const popup = BrowserWindow.getAllWindows().find((win) => win.isVisible()
        && win.webContents.getURL().endsWith('/audio/sound-panel.html'));
      if (!popup) throw new Error('Regular Sound popup must still be open before closing the browser');
      popup.getParentWindow().close();
    });
    await finalPanelClosed;
    assert.ok(!browser.logs.mainStderr.join('').includes('Object has been destroyed'), 'Window teardown must not throw');
    console.log(JSON.stringify({ success: true, revealAfterAudibleMs: reveal, cleanLevel, boostedLevel,
      panelBounds: displayed.panel, webBounds: displayed.page,
      frameP95Ms: frameGaps[Math.floor(frameGaps.length * 0.95)], maxFrameGapMs: frameGaps.at(-1),
      checked: ['direct', 'live', 'output change', 'battery policy', 'compare', 'global off', 'per-site exclusion', 'CORS and no-CORS', 'protected', 'blob', 'Media Source', 'MediaStream', 'silence watchdog',
        'remembered curve editing', 'encrypted site settings', 'clear data', 'silence hide', 'settings', 'regular and private window teardown'] }));
  } catch (error) {
    throw new Error(`Sound regression failed during ${step}: ${error.message}`, { cause: error });
  } finally {
    await browser?.close();
    fixture.instance.close();
    cross.instance.close();
  }
}
module.exports = { tone, server, pageReady, waitForSoundPanel };
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });
