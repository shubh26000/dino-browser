const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const LOG_DIR = path.join(REPO_ROOT, 'docs', 'bugs', 'logs');
const SCREENSHOT_DIR = path.join(LOG_DIR, 'screenshots');

async function launchBrowser({
  packaged = false,
  userDataDir = null,
  installedExecutable = null,
  extraArgs = [],
  logName = 'e2e',
} = {}) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const tempRoot = userDataDir ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'dino-rig-'));
  const profileDir = userDataDir || path.join(tempRoot, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profileDir, { recursive: true });

  const executablePath = installedExecutable || (packaged
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : require('electron'));
  const args = packaged || installedExecutable
    ? [`--user-data-dir=${profileDir}`, '--enable-logging', '--trace-warnings', ...extraArgs]
    : ['.', `--user-data-dir=${profileDir}`, '--enable-logging', '--trace-warnings', ...extraArgs];

  const logs = { mainStdout: [], mainStderr: [], rendererConsole: [], rendererErrors: [] };
  const electronApp = await _electron.launch({
    executablePath,
    cwd: REPO_ROOT,
    args,
    env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
    timeout: 20000,
  });

  const proc = electronApp.process();
  if (process.platform === 'darwin') {
    console.log('Launched', logName, proc.pid);
    proc.once('exit', (code, signal) => console.log('Exited', logName, code, signal));
  }
  proc?.stdout?.on('data', (d) => logs.mainStdout.push(d.toString()));
  proc?.stderr?.on('data', (d) => logs.mainStderr.push(d.toString()));

  const uiPage = await electronApp.firstWindow({ timeout: 60000 }).catch(error => {
    if (process.platform === 'darwin') {
      const { execFileSync } = require('node:child_process');
      const report = path.join(os.tmpdir(), 'dino-startup-sample.txt');
      execFileSync('sample', [String(proc.pid), '1', '-file', report]);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      const lines = fs.readFileSync(report, 'utf8').split('\n');
      console.error('Startup wait', lines.filter(line => /Keychain|SecItem|SecAccess|SecKey|SafeStorage|OSCrypt|NSAlert|runModal/.test(line)).slice(0, 15));
      console.error('Main thread', lines.slice(25, 45));
    }
    console.error('Startup diagnostics', logs.mainStderr.slice(-12), logs.mainStdout.slice(-5));
    throw error;
  });
  uiPage.on('console', (msg) => logs.rendererConsole.push(`[${msg.type()}] ${msg.text()}`));
  uiPage.on('pageerror', (err) => logs.rendererErrors.push(err.message));

  await uiPage.waitForFunction(() => Boolean(window.browser), { timeout: 10000 });
  await (await uiPage.waitForSelector('.tab', { timeout: 10000 })).dispose();

  return {
    electronApp,
    uiPage,
    profileDir,
    logs,
    async screenshot(name) {
      const target = path.join(SCREENSHOT_DIR, `${name.replace(/[^a-z0-9-_]/gi, '_')}.png`);
      await uiPage.screenshot({ path: target }).catch(() => {});
      return target;
    },
    sampleMetrics() {
      return electronApp.evaluate(({ app }) => ({
        metrics: app.getAppMetrics().map((m) => ({
          pid: m.pid,
          type: m.type,
          memory: m.memory,
        })),
        mainMemory: process.memoryUsage(),
      }));
    },
    getWebViewUrls() {
      return electronApp.evaluate(({ BrowserWindow, webContents }) => {
        const winContents = new Set(BrowserWindow.getAllWindows().map((w) => w.webContents.id));
        return webContents.getAllWebContents()
          .filter((wc) => !winContents.has(wc.id) && !wc.isDestroyed())
          .map((wc) => ({ id: wc.id, url: wc.getURL(), title: wc.getTitle() }));
      });
    },
    evalInWebView(urlSubstring, fnStr) {
      return electronApp.evaluate(({ webContents }, { needle, code }) => {
        const target = webContents.getAllWebContents().find((wc) => !wc.isDestroyed() && wc.getURL().includes(needle));
        if (!target) throw new Error(`No WebContents matching ${needle}`);
        return target.executeJavaScript(code);
      }, { needle: urlSubstring, code: fnStr });
    },
    async close({ keepProfile = false } = {}) {
      if (process.platform === 'darwin' && proc.exitCode === null && !proc.signalCode) {
        const stopped = new Promise(resolve => proc.once('exit', resolve));
        const timer = setTimeout(() => {
          console.error('Mac quit timed out', logName, logs.mainStderr.slice(-12));
          process.exit(1);
        }, 20000);
        try {
          await electronApp.evaluate(({ app }) => {
            for (const event of ['before-quit', 'will-quit', 'quit']) {
              app.on(event, () => console.error('Mac lifecycle', event));
            }
          });
          await electronApp.close();
          if (await stopped !== 0) throw new Error('Mac application did not quit cleanly');
        } finally {
          clearTimeout(timer);
        }
      } else if (process.platform !== 'darwin') {
        await electronApp.close().catch(() => {});
      }
      await new Promise((r) => setTimeout(r, 300));
      const logText = [
        '=== MAIN STDOUT ===',
        logs.mainStdout.join(''),
        '=== MAIN STDERR ===',
        logs.mainStderr.join(''),
        '=== RENDERER CONSOLE ===',
        logs.rendererConsole.join('\n'),
        '=== RENDERER ERRORS ===',
        logs.rendererErrors.join('\n'),
      ].join('\n');
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      await fsPromises.writeFile(path.join(LOG_DIR, `${logName}.log`), logText, 'utf8').catch(() => {});
      if (tempRoot && !keepProfile) {
        await fsPromises.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}

async function clickWebButton(electronApp, url, selector) {
  await electronApp.evaluate(async ({ webContents }, { url, selector }) => {
    const page = webContents.getAllWebContents().find(item => item.getURL() === url);
    const point = await page.executeJavaScript(`(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
    })()`);
    page.focus();
    for (const type of ['mouseDown', 'mouseUp']) {
      page.sendInputEvent({ type, button: 'left', clickCount: 1, ...point });
    }
  }, { url, selector });
}

module.exports = { launchBrowser, clickWebButton };
