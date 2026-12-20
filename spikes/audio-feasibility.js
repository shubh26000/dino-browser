'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { _electron } = require('playwright');

const root = path.join(__dirname, '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const outputArgs = process.argv.slice(2);
const offlineMode = outputArgs.includes('--dsp-only');
const outputDirectory = path.resolve(outputArgs.find((arg) => arg.startsWith('--out='))?.slice(6) || path.join(root, 'docs', 'audio', 'evidence'));

function makeTone() {
  const sampleRate = 48000;
  const count = sampleRate * 2;
  const wave = Buffer.alloc(44 + count * 2);
  wave.write('RIFF', 0);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(sampleRate, 24);
  wave.writeUInt32LE(sampleRate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i += 1) {
    wave.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 650), 44 + i * 2);
  }
  return wave;
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const fixtureHtml = '<!doctype html><meta charset="utf-8"><title>Audio routes</title><body><h1>Audio fixture</h1><script src="audio-lab-fixture.js"></script>';

function evaluateFixture(app, name, argument, frameUrl = null) {
  return app.evaluate((_, { name, argument, frameUrl }) => {
    const wc = globalThis.audioLab.view.webContents;
    const frame = frameUrl ? wc.mainFrame.framesInSubtree.find((entry) => entry.url === frameUrl) : null;
    const receiver = frameUrl ? frame : wc;
    if (!receiver) throw new Error('Expected audio test frame did not load');
    return receiver.executeJavaScript(`window.audioLabFixture[${JSON.stringify(name)}](${JSON.stringify(argument)})`, true);
  }, { name, argument, frameUrl });
}

function runRoute(app, options) {
  return app.evaluate(async ({ app }, options) => {
    const wc = globalThis.audioLab.view.webContents;
    const t0 = Date.now();
    const events = [];
    const consoleMessages = [];
    function audible(event) {
      events.push({ audible: Boolean(event.audible), ms: Date.now() - t0, poll: wc.isCurrentlyAudible() });
    }
    function message(event) {
      if (/cors|zeroes|cross.origin/i.test(event.message || '')) consoleMessages.push(event.message);
    }
    wc.on('audio-state-changed', audible);
    wc.on('console-message', message);
    app.getAppMetrics();
    try {
      const probed = await wc.executeJavaScript(`window.audioLabFixture.probe(${JSON.stringify(options)})`, true);
      const cpu = app.getAppMetrics().find((entry) => entry.pid === wc.getOSProcessId())?.cpu?.percentCPUUsage;
      await new Promise((resolve) => setTimeout(resolve, 90));
      return { ...probed, events, consoleMessages, cpuPercent: Number.isFinite(cpu) ? +cpu.toFixed(2) : null };
    } finally {
      wc.off('audio-state-changed', audible);
      wc.off('console-message', message);
    }
  }, options);
}

function measureChrome(app, contrast = false) {
  return app.evaluate((_, contrast) => {
    const lab = globalThis.audioLab;
    const shell = lab.shell.webContents;
    if (contrast) lab.position(310);
    else lab.position(96);
    const bounds = lab.view.getBounds();
    return shell.executeJavaScript(`(async () => {
      const title = document.querySelector('#title-slot');
      const toolbar = document.querySelector('#toolbar-slot');
      const address = document.querySelector('.address');
      const panel = document.querySelector('#sound');
      const without = address.getBoundingClientRect().width;
      title.hidden = false;
      const titleWidth = address.getBoundingClientRect().width;
      title.hidden = true;
      toolbar.hidden = false;
      const toolbarWidth = address.getBoundingClientRect().width;
      panel.hidden = ${!contrast};
      const frameTimes = [];
      for (const material of ['glass', 'glass blur', 'glass solid']) {
        panel.className = material;
        let last = null;
        const deltas = [];
        for (let i = 0; i < 35; i += 1) {
          const t = await new Promise(requestAnimationFrame);
          if (last !== null) deltas.push(t - last);
          last = t;
          panel.style.transform = 'translateX(' + Math.sin(i / 5) * 3 + 'px)';
        }
        deltas.sort((a,b) => a-b);
        frameTimes.push({ material, medianMs: +deltas[16].toFixed(1), p95Ms: +deltas[32].toFixed(1), maxMs: +deltas.at(-1).toFixed(1) });
      }
      panel.className = 'glass';
      panel.style.transform = '';
      return { addressWidth: [without,titleWidth,toolbarWidth], frameTimes,
        panelBottom: panel.getBoundingClientRect().bottom, webViewTop: ${bounds.y} };
    })()`);
  }, contrast);
}

async function saveChromeVariants(app) {
  for (const [name, title, toolbar, panel, solid] of [
    ['title-strip', true, false, false, false],
    ['toolbar', false, true, false, false],
    ['chrome-panel', false, true, true, false],
    ['reduce-effects', false, true, true, true],
  ]) {
    await app.evaluate(async (_, options) => {
      const lab = globalThis.audioLab;
      lab.position(options.panel ? 310 : 96);
      await lab.shell.webContents.executeJavaScript(`(() => {
        document.querySelector('#title-slot').hidden = ${!options.title};
        document.querySelector('#toolbar-slot').hidden = ${!options.toolbar};
        const panel = document.querySelector('#sound');
        panel.hidden = ${!options.panel};
        panel.className = ${JSON.stringify(options.solid ? 'glass solid' : 'glass')};
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 80));
      await process.getBuiltinModule('fs/promises').writeFile(options.filename, (await lab.shell.capturePage()).toPNG());
    }, { title, toolbar, panel, solid, filename: path.join(outputDirectory, `audio-${name}.png`) });
  }
}

async function run() {
  const potentialFixtureAudio = makeTone();
  const script = await fs.readFile(path.join(__dirname, 'audio-lab-fixture.js'));
  const dsp = offlineMode ? await fs.readFile(path.join(root, 'audio', 'dsp.js')) : null;
  const offline = offlineMode ? await fs.readFile(path.join(__dirname, 'audio-dsp-offline.js')) : null;
  const secondary = await listen((req, res) => {
    if (req.url === '/audio-lab-fixture.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(script);
    }
    if (req.url === '/frame') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(fixtureHtml);
    }
    res.writeHead(200, {
      'Content-Type': 'audio/wav',
      ...(req.url === '/cors.wav' ? { 'Access-Control-Allow-Origin': '*' } : {}),
    });
    return res.end(potentialFixtureAudio);
  });
  const primary = await listen((req, res) => {
    if (req.url.startsWith('/audio-lab-fixture.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(script);
    }
    if (req.url === '/tone.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      return res.end(potentialFixtureAudio);
    }
    if (offlineMode && (req.url === '/dsp' || req.url === '/dsp.js' || req.url === '/offline.js')) {
      if (req.url === '/dsp') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<!doctype html><meta charset="utf-8"><title>Offline DSP tests</title><script src="/dsp.js"></script><script src="/offline.js"></script>');
      }
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(req.url === '/dsp.js' ? dsp : offline);
    }
    if (req.url === '/redirect.wav') {
      res.writeHead(302, { Location: secondary.base + '/no-cors.wav' });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(fixtureHtml);
  });

  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-audio-lab-'));
  let app;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.mkdir(outputDirectory, { recursive: true });
    app = await _electron.launch({
      executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
      args: [path.join(__dirname, 'audio-lab-main.js'), `--user-data-dir=${profile}`],
      cwd: root,
    });
    await app.firstWindow();
    const open = (url) => app.evaluate((_, url) => globalThis.audioLab.open(url), url);
    if (offlineMode) {
      await open(primary.base + '/dsp');
      const results = await app.evaluate(() => globalThis.audioLab.view.webContents.executeJavaScript('window.measureOfflineDsp()'));
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
      await fs.writeFile(path.join(outputDirectory, 'offline-dsp-results.json'), JSON.stringify(results, null, 2) + '\n');
      console.log(JSON.stringify(results));
      if (results.maxGainErrorDb > 0.5 || results.hotPeak > 1 || results.bypassMaxSampleError > 1e-7
        || results.smoothedChangeMaxSampleStep > 0.02 || !results.stereoWidthBalanced
        || results.crossfeedRightChannel < 0.003 || results.stereoOffRightChannel > 0.0001
        || results.surroundPass.some(({ minSignal, maxLeakage }) => minSignal < 0.023 || maxLeakage > 0.0001)
        || !(results.digitalDelayMs >= 0 && results.digitalDelayMs <= 15)) {
        throw new Error('Offline DSP exceeded a verification threshold.');
      }
      return;
    }
    const fixtureUrl = primary.base + '/fixture';
    await open(fixtureUrl);
    const report = { runtime: await app.evaluate(() => ({ electron: process.versions.electron, chromium: process.versions.chrome })), routes: {} };
    report.autoplayWithoutActivation = await app.evaluate(() => globalThis.audioLab.view.webContents.executeJavaScript('window.audioLabFixture.contextStates()'));
    report.startup = await app.evaluate(() => globalThis.audioLab.view.webContents.executeJavaScript('window.audioLabFixture.startup'));
    report.capabilities = await evaluateFixture(app, 'capabilities');
    const urls = { cors: secondary.base + '/cors.wav', noCors: secondary.base + '/no-cors.wav' };
    const cases = {
      directWav: {}, detachedHook: { hook: true, duplicate: true },
      lateAttachedHook: { hook: true, attached: true, late: true },
      corsHook: { hook: true, cors: true, url: urls.cors },
      noCorsDirect: { url: urls.noCors }, noCorsHook: { hook: true, url: urls.noCors },
      corsHeaderWithoutAttribute: { hook: true, url: urls.cors },
      sameOriginRedirect: { hook: true, url: primary.base + '/redirect.wav' },
      sourceSwitchToCrossOrigin: { hook: true, changeUrl: urls.noCors },
      blobHook: { hook: true, blob: true }, mseHook: { hook: true, mse: true },
      videoHook: { hook: true, video: true, attached: true },
      pictureInPicture: { hook: true, video: true, attached: true, pip: true },
      shadowOpen: { hook: true, shadow: 'open' }, shadowClosed: { hook: true, shadow: 'closed' },
      muted: { muted: true }, zeroVolume: { zero: true },
      streamDirect: { stream: true }, streamHook: { stream: true, hook: true },
      ownWebAudio: { ownGraph: true }, emeSignals: { eme: true },
      eqCpu: { hook: true, bench: 'eq' },
      eqAnalyserCpu: { hook: true, bench: 'analyser' },
      eqHrtfCpu: { hook: true, bench: 'hrtf' },
      balancedLatency: { hook: true, latencyHint: 'balanced' },
      playbackLatency: { hook: true, latencyHint: 'playback' },
    };
    for (const [name, options] of Object.entries(cases)) {
      await open(fixtureUrl);
      // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
      report.routes[name] = await runRoute(app, options);
      // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
      const { firstRms, currentTimeAdvances, error } = report.routes[name];
      console.log(name, JSON.stringify({ firstRms, currentTimeAdvances, error }));
    }
    await open(fixtureUrl);
    report.parallelCapture = {
      sameOrigin: await evaluateFixture(app, 'reversibleCapture'),
      crossOriginWithoutCors: await evaluateFixture(app, 'reversibleCapture', urls.noCors),
    };
    await open(fixtureUrl);
    report.reversibleSwitch = await evaluateFixture(app, 'reversibleSwitch', urls.noCors);
    await open(fixtureUrl);
    report.manyMutedElements = await evaluateFixture(app, 'manyMutedElements');

    const frames = {};
    for (const [name, origin] of [['sameOrigin', primary.base], ['crossOrigin', secondary.base]]) {
      const frameUrl = origin + '/frame';
      await open(fixtureUrl + '?iframe=' + encodeURIComponent(frameUrl));
      const child = await evaluateFixture(app, 'probe', { hook: true }, frameUrl);
      const audit = await app.evaluate((_, url) => {
        const wc = globalThis.audioLab.view.webContents;
        return wc.mainFrame.framesInSubtree.find((entry) => entry.url === url).executeJavaScript('window.audioLabFixture.startup');
      }, frameUrl);
      // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
      frames[name] = { child, audit };
    }
    report.frames = frames;
    report.preloadFrames = await app.evaluate(() => {
      const reports = globalThis.audioLab.preloadReports;
      return { mainFrame: reports.filter((record) => record.mainFrame).length, childFrame: reports.filter((record) => !record.mainFrame).length };
    });

    const fileFixture = path.join(profile, 'audio-file.html');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.writeFile(fileFixture, fixtureHtml);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.writeFile(path.join(profile, 'audio-lab-fixture.js'), script);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.writeFile(path.join(profile, 'tone.wav'), potentialFixtureAudio);
    await open(pathToFileURL(fileFixture).href);
    report.fileRoute = await runRoute(app, { hook: true, fileHref: pathToFileURL(path.join(profile, 'tone.wav')).href });

    await open(fixtureUrl);
    report.chrome = await measureChrome(app, true);
    await saveChromeVariants(app);

    if (outputArgs.includes('--real')) {
      await app.evaluate(() => globalThis.audioLab.disableProbePreload());
      report.publicPages = {};
      for (const [label, url] of [
        ['MDN audio example', 'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/audio'],
        ['MDN audio player', 'https://interactive-examples.mdn.mozilla.net/pages/tabbed/audio.html'],
        ['MDN public audio sample', 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3'],
        ['YouTube public clip', 'https://www.youtube.com/watch?v=jNQXAC9IVRw'],
        ['hls.js demo', 'https://hlsjs.video-dev.org/demo/'],
        ['Shaka DRM demo', 'https://shaka-player-demo.appspot.com/demo/'],
      ]) {
        try {
          await Promise.race([open(url), sleep(11000).then(() => { throw new Error('navigation timeout'); })]);
          const publicInfo = await app.evaluate(() => {
            const wc = globalThis.audioLab.view.webContents;
            return wc.executeJavaScript(`(async () => {
              const elements = [...document.querySelectorAll('audio, video')];
              const first = elements.find((element) => element.currentSrc && !element.mediaKeys);
              const initialPlaying = elements.some((element) => !element.paused);
              const state = { media: elements.length, initialPlaying,
                emeApi: typeof navigator.requestMediaKeySystemAccess === 'function',
                hlsLibraryCapable: typeof window.Hls?.isSupported === 'function' ? window.Hls.isSupported() : null };
              if (!(location.host.endsWith('.mozilla.net') && first)) return state;
              try {
                first.volume = 0.02;
                const before = first.currentTime;
                await Promise.race([first.play(), new Promise((_, reject) => setTimeout(() => reject(new Error('play timeout')), 1800))]);
                await new Promise((resolve) => setTimeout(resolve, 220));
                state.quietPlaybackAdvanced = first.currentTime > before;
              } catch (error) { state.playError = error.name; }
              finally { first.pause(); }
              return state;
            })()`, true);
          });
          // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
          report.publicPages[label] = publicInfo;
          console.log(label, JSON.stringify(publicInfo));
        // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
        } catch (error) { report.publicPages[label] = { error: error.message }; }
      }
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.writeFile(path.join(outputDirectory, 'phase-0-results.json'), JSON.stringify(report, null, 2) + '\n');
    console.log('Audio feasibility artifacts: ' + outputDirectory);
  } finally {
    await app?.close().catch(() => {});
    primary.server.close();
    secondary.server.close();
    await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
