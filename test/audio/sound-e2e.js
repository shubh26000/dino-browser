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

    await capsule.click();
    const dock = ui.locator('#sound-dock');
    await dock.waitFor({ state: 'visible' });
    const dockBox = await dock.boundingBox();
    assert.equal(await ui.locator('.browser-chrome').evaluate((element) => element.scrollTop), 0, 'Opening Sound cannot scroll window controls out of the header');
    assert.ok(dockBox.y >= initialAddress.y + initialAddress.height, 'The dock should appear below the address field');
    const webTop = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('/index.html')).contentView.children
      .filter((view) => view.webContents && view.webContents.getURL().startsWith('http:')).at(-1)?.getBounds().y ?? 0);
    assert.ok(webTop >= Math.floor(dockBox.y + dockBox.height) - 1, `Dock bottom ${dockBox.y + dockBox.height} exceeds page top ${webTop}`);
    await dock.getByLabel('Enable EQ').check();
    await dock.getByRole('button', { name: 'Use EQ on this site' }).click();
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 9000 });
    if (measurePower) console.log(JSON.stringify({ stage: 'eq-with-dock', cpuPercent: await sampleSoundCpu(app, fixture.origin + '/') }));
    const frameGaps = await ui.evaluate(async () => {
      const times = [];
      for (let i = 0; i < 45; i += 1) {
        const frame = await new Promise(requestAnimationFrame);
        times.push(frame);
      }
      return times.slice(1).map((time, i) => +(time - times[i]).toFixed(1)).sort((a, b) => a - b);
    });
    if (evidence) {
      await fs.mkdir(evidence, { recursive: true });
      if (scale) await ui.screenshot({ path: path.join(evidence, `sound-scale-${scale}.png`) });
      else {
        for (const theme of ['night', 'daylight', 'aurora', 'ember', 'green', 'high-contrast']) {
          await ui.evaluate((theme) => window.browser.updateSettings({ theme, highContrast: theme === 'high-contrast' }), theme);
          await ui.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          await ui.screenshot({ path: path.join(evidence, `sound-${theme}.png`) });
        }
        await ui.evaluate(() => window.browser.updateSettings({ theme: 'night', highContrast: false, reduceEffects: true }));
        await ui.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await ui.screenshot({ path: path.join(evidence, 'sound-reduce-effects.png') });
        await ui.evaluate(() => window.browser.updateSettings({ reduceEffects: false }));
        await ui.emulateMedia({ forcedColors: 'active' });
        await ui.screenshot({ path: path.join(evidence, 'sound-forced-colors.png') });
        await ui.emulateMedia({ forcedColors: null });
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

    async function media(code) {
      return app.evaluate(({ webContents }, { origin, code }) => webContents.getAllWebContents()
        .find((item) => item.getURL().startsWith(origin)).executeJavaScript(code, true), { origin: fixture.origin, code });
    }
    assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'The verified parallel stream has taken over');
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
    await app.evaluate(({ powerMonitor }) => {
      globalThis.restoreSoundTestPower = powerMonitor.isOnBatteryPower;
      powerMonitor.isOnBatteryPower = () => true;
    });
    try {
      await ui.keyboard.press('Escape');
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
    const compare = dock.getByRole('button', { name: 'Hold to compare' });
    await compare.focus();
    await ui.keyboard.down('Space');
    await dock.getByText('Comparing the unprocessed audio.', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await media('document.querySelector("#sound-test").muted'), true, 'A/B must keep the verified stream and crossfade inside the graph');
    await ui.keyboard.up('Space');
    await dock.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });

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
    await ui.waitForFunction(async (origin) => Boolean((await window.browser.getLibrary()).sound.sites[origin]?.eq), fixture.origin);
    await dock.getByLabel('Preset').selectOption('bass');
    await dock.getByLabel('Profile').selectOption('headphones');
    await ui.waitForFunction(async (origin) => {
      const { sound } = await window.browser.getLibrary();
      return sound.sites[origin]?.eq.preset === 'bass' && sound.sites[origin].profile === 'headphones';
    }, fixture.origin);
    const globalSound = await ui.evaluate(async () => (await window.browser.getLibrary()).sound);
    assert.equal(globalSound.profile, 'speakers');
    assert.equal(globalSound.profiles.speakers.preset, 'flat');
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
    await ui.waitForFunction(async (origin) => (await window.browser.getLibrary()).sound.sites[origin]?.allow === false, fixture.origin);
    await dock.getByRole('button', { name: 'Reload without EQ' }).click();
    await ui.waitForFunction(async (origin) => (await window.browser.getLibrary()).sound.sites[origin]?.allow === false, fixture.origin);
    await ui.evaluate(() => window.browser.clearBrowsingData({ history: true, websiteData: false, cache: false }));
    await ui.waitForFunction(async () => Object.keys((await window.browser.getLibrary()).sound.sites).length === 0);
    await ui.keyboard.press('Escape');
    await dock.waitFor({ state: 'hidden' });
    await ui.mouse.move(1, 1);
    await ui.locator('#address').focus();
    await media('document.querySelector("#sound-test").pause()');
    await capsule.waitFor({ state: 'hidden', timeout: 12500 });
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.locator('#settings-section-sound').getByText('Advanced filters and import').waitFor();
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
    await privateUi.locator('#sound-capsule').click({ timeout: 8000 });
    await privateUi.locator('#sound-dock').getByRole('button', { name: 'Use EQ on this site' }).click();
    await privateUi.getByText('Equalizer is processing this tab.', { exact: true }).waitFor({ timeout: 8000 });
    assert.equal(await ui.evaluate(async () => Object.keys((await window.browser.getLibrary()).sound.sites).length), 0,
      'A private-window allow rule must not be saved to the regular profile');
    await privateUi.close();
    console.log(JSON.stringify({ success: true, revealAfterAudibleMs: reveal, dockBottom: dockBox.y + dockBox.height, webTop,
      frameP95Ms: frameGaps[Math.floor(frameGaps.length * 0.95)], maxFrameGapMs: frameGaps.at(-1),
      checked: ['direct', 'live', 'output change', 'battery policy', 'compare', 'global off', 'per-site exclusion', 'CORS and no-CORS', 'protected', 'blob', 'MediaStream', 'silence watchdog',
        'remembered curve editing', 'encrypted site settings', 'clear data', 'silence hide', 'settings', 'private window'] }));
  } finally {
    await browser?.close();
    fixture.instance.close();
    cross.instance.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
