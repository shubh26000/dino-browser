'use strict';

// Use the installed browser and a real web page. Never infer physical GPU
// acceleration from the presence of a Chromium GPU process or WebGL alone.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function paint() {
  const c = document.querySelector('canvas');
  const ctx = c.getContext('2d');
  for (let i = 0; i < 24; i++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    ctx.fillStyle = i % 2 ? '#20c080' : '#406090';
    ctx.fillRect(0, 0, c.width, c.height);
    c.style.transform = 'translateX(' + i + 'px)';
  }
  const pixel = Array.from(ctx.getImageData(24, 32, 1, 1).data);
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return { pixel, renderer: null };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.clearColor(1, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const result = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, result);
  return { pixel, renderer, webglPixel: Array.from(result), error: gl.getError() };
}

async function verify(url, software) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-graphics-'));
  const app = await _electron.launch({
    executablePath: process.argv[2], chromiumSandbox: true,
    args: ['--user-data-dir=' + profile, ...(software ? ['--disable-gpu'] : []), url],
  });
  try {
    app.process().stderr.on('data', chunk => process.stderr.write(chunk));
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), require('../../package.json').version);
    await ui.waitForFunction(async u => (await window.browser.getLibrary()).history.some(h => h.url === u), url);
    const drm = await fs.readdir('/dev/dri').catch(e => { if (e.code === 'ENOENT') return []; throw e; });
    const renderNode = drm.some(n => /^renderD\d+$/.test(n));
    const result = await app.evaluate(async ({ app, webContents }, fixture) => {
      // History can be recorded before the renderer commits the navigation.
      // Wait for the actual document in the web view before reading pixels.
      const deadline = Date.now() + 15000;
      let page;
      do {
        page = webContents.getAllWebContents().find(wc =>
          !wc.isDestroyed() && wc.getURL() === fixture.url && !wc.isLoadingMainFrame());
        if (page) break;
        await new Promise(resolve => setTimeout(resolve, 40));
      } while (Date.now() < deadline);
      if (!page) throw new Error('Graphics fixture did not finish navigating');

      const pixels = await page.executeJavaScript(fixture.code);
      const screenshot = await page.capturePage({ x: 64, y: 32, width: 1, height: 1 });
      const status = app.getGPUFeatureStatus();
      // Detailed info itself requires a working GPU process. A virtual
      // display can still render pages entirely in software.
      const info = fixture.queryHardware ? await app.getGPUInfo('complete') : {};
      return {
        sandbox: !app.commandLine.hasSwitch('no-sandbox'), disabled: app.commandLine.hasSwitch('disable-gpu'),
        ...pixels, captured: Array.from(screenshot.toBitmap().slice(0, 4)),
        driver: info.auxAttributes?.glRenderer, gpu: info.gpuDevice?.find(g => g.active)?.vendorId,
        compositing: status.gpu_compositing, webgl: status.webgl2, raster: status.rasterization,
      };
    }, { url, queryHardware: renderNode && !software, code: '(' + paint.toString() + ')()' });
    console.log(software ? 'Forced software' : 'Default renderer', JSON.stringify(result));
    assert.ok(result.sandbox);
    assert.equal(result.disabled, software);
    const near = (pixel, expected) => assert.ok(expected.every((v, i) => Math.abs(pixel.at(i) - v) <= 4), JSON.stringify(pixel));
    near(result.pixel, [32, 192, 128, 255]);
    near(result.captured, [128, 192, 32, 255]); // Electron native bitmap on x86-64 Linux is BGRA.
    if (result.renderer) {
      assert.equal(result.error, 0);
      near(result.webglPixel, [255, 0, 0, 255]);
    }
    if (software) {
      assert.notEqual(result.compositing, 'enabled');
    } else {
      console.log('DRM devices', drm);
      const hardware = renderNode && result.compositing === 'enabled' && result.webgl === 'enabled'
        && result.renderer && result.driver && [0x8086, 0x1002, 0x10de].includes(result.gpu)
        && !/swiftshader|llvmpipe|lavapipe|software|softpipe|virgl/i.test(result.driver + result.renderer);
      if (hardware) console.log('PASS GPU compositing and hardware WebGL readback');
      else {
        console.log('::notice::Physical acceleration unverified. No matching hardware renderer and DRM device.');
        console.log('SKIP physical GPU check', { renderNode, renderer: result.renderer, compositing: result.compositing });
        if (process.env.DINO_REQUIRE_HARDWARE === '1') assert.fail('Hardware acceleration required');
      }
    }
    console.log('PASS page animation, canvas readback and composited pixels', software ? 'software' : 'default');
  } finally {
    await app.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
}

async function run() {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<title>Graphics</title><canvas width="300" height="180"></canvas>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    for (const software of [false, true]) await verify('http://127.0.0.1:' + server.address().port + '/graphics', software);
  } finally {
    server.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
