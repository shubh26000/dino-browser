const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const { generateSelfSignedCert } = require('./self-signed-cert');

function createHandler(state, baseUrlRef) {
  return (req, res) => {
    const parsed = new URL(req.url, 'http://127.0.0.1');
    const pathname = parsed.pathname;
    state.requests.push({ method: req.method, url: req.url, headers: req.headers, time: Date.now() });

    if (pathname === '/normal') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Fixture Normal</title></head><body><h1>Normal Page</h1><p id="marker">dino-fixture-ok</p><a id="next-link" href="/page2">Next</a><a id="blank-link" href="/popup-child" target="_blank">Blank</a><a id="noopener-link" href="/popup-child" target="_blank" rel="noopener">Noopener</a></body></html>');
      return;
    }

    if (pathname === '/page2') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Page 2</title></head><body><h1>Page Two</h1><script>if (location.search.includes("spa=1")) history.pushState({ p: 2 }, "", "/page2?pushed=1");</script></body></html>');
      return;
    }

    if (pathname === '/slow-headers') {
      const delay = Math.min(5000, Math.max(0, Number(parsed.searchParams.get('ms') || 800)));
      setTimeout(() => {
        if (!res.destroyed) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><html><head><title>Slow Headers</title></head><body>Slow headers done</body></html>');
        }
      }, delay);
      return;
    }

    if (pathname === '/slow-body') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><html><head><title>Slow Body</title></head><body><p>Part 1</p>');
      setTimeout(() => {
        if (!res.destroyed) res.end('<p>Part 2</p></body></html>');
      }, 600);
      return;
    }

    if (pathname === '/hang') {
      // Intentionally keep socket open without writing headers
      return;
    }

    if (pathname === '/reset') {
      req.socket.destroy();
      return;
    }

    if (pathname === '/redirect-chain') {
      const remaining = Math.min(10, Math.max(0, Number(parsed.searchParams.get('n') || 3)));
      if (remaining > 0) {
        res.writeHead(302, { Location: `/redirect-chain?n=${remaining - 1}` });
        res.end();
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><head><title>Redirect Done</title></head><body>Redirect chain finished</body></html>');
      }
      return;
    }

    if (pathname === '/redirect-loop') {
      res.writeHead(302, { Location: '/redirect-loop' });
      res.end();
      return;
    }

    if (pathname === '/status/301' || pathname === '/status/302' || pathname === '/status/307') {
      const code = Number(pathname.split('/').pop());
      res.writeHead(code, { Location: '/normal' });
      res.end();
      return;
    }

    if (pathname === '/status/404' || pathname === '/status/500' || pathname === '/status/503') {
      const code = Number(pathname.split('/').pop());
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Error ${code}</title></head><body>HTTP ${code}</body></html>`);
      return;
    }

    if (pathname === '/download/attachment') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="fixture-sample.txt"',
      });
      res.end('Dino Fixture Attachment\n');
      return;
    }

    if (pathname === '/download/large') {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="large-2mb.bin"',
        'Content-Length': String(2 * 1024 * 1024),
      });
      res.end(Buffer.alloc(2 * 1024 * 1024, 0x41));
      return;
    }

    if (pathname === '/download/nasty-name') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename*=UTF-8\'\'rep%C3%B6rt%3A2026%2A%3F.txt',
      });
      res.end('Unicode/invalid filename test\n');
      return;
    }

    if (pathname === '/download/data-blob') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Blob & Data Download</title></head><body>
        <a id="dl-data" href="data:text/plain;charset=utf-8,hello-data" download="data-file.txt">Data</a>
        <a id="dl-blob" href="#" download="blob-file.txt">Blob</a>
        <script>
          const b = new Blob(["hello-blob"], { type: "text/plain" });
          document.getElementById("dl-blob").href = URL.createObjectURL(b);
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/popup-opener') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Popup Opener</title></head><body>
        <button id="open-popup" onclick="window.open('/popup-child', 'oauth', 'width=400,height=400')">Open</button>
        <button id="open-storm" onclick="for(let i=0;i<5;i++) window.open('/popup-child?'+i)">Storm</button>
        <pre id="msg"></pre>
        <script>window.addEventListener('message', e => { document.getElementById('msg').textContent += e.data + '\\n'; });</script>
      </body></html>`);
      return;
    }

    if (pathname === '/popup-child') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Popup Child</title></head><body>
        <p>Child opened</p>
        <script>if (window.opener) window.opener.postMessage('oauth-token', '*');</script>
      </body></html>`);
      return;
    }

    if (pathname === '/dialogs') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Dialogs</title></head><body>
        <button id="btn-alert" onclick="alert('hi')">Alert</button>
        <button id="btn-confirm" onclick="window.__confirmResult = confirm('ok?')">Confirm</button>
        <button id="btn-beforeunload" onclick="window.onbeforeunload = (e) => { e.preventDefault(); e.returnValue = ''; };">Arm BeforeUnload</button>
      </body></html>`);
      return;
    }

    if (pathname === '/fullscreen-pip') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Fullscreen</title></head><body>
        <div id="box">Box</div>
        <button id="enter-fs" onclick="document.documentElement.requestFullscreen().catch(e => window.__fsErr = e.message)">FS</button>
      </body></html>`);
      return;
    }

    if (pathname === '/permissions') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Permissions</title></head><body>
        <script>
          window.testPermissions = async () => {
            const results = {};
            for (const name of ['notifications', 'geolocation', 'microphone', 'camera']) {
              try {
                const st = await navigator.permissions.query({ name });
                results[name] = st.state;
              } catch (e) {
                results[name] = 'err:' + e.message;
              }
            }
            try {
              results.geoRequest = await new Promise((resolve) => {
                navigator.geolocation.getCurrentPosition(
                  () => resolve('granted'),
                  (err) => resolve('denied:' + err.code + ':' + err.message),
                  { timeout: 1500 }
                );
              });
            } catch (e) {
              results.geoRequest = 'err:' + e.message;
            }
            try {
              results.notifRequest = await Notification.requestPermission();
            } catch (e) {
              results.notifRequest = 'err:' + e.message;
            }
            return results;
          };
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/nasty-title') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head>
        <title>https://bank.com \u202e&lt;img src=x onerror=alert(1)&gt; " onclick="alert(2) 🚀 ${'A'.repeat(400)}</title>
        <link rel="icon" href="data:image/png;base64,INVALID">
      </head><body><h1>Nasty Title</h1></body></html>`);
      return;
    }

    if (pathname === '/hostile') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Hostile Page</title></head><body>
        <iframe id="f-file" src="file:///C:/Windows/win.ini"></iframe>
        <iframe id="f-internal" src="browser://settings"></iframe>
        <script>
          window.__probe = {
            hasBrowser: typeof window.browser !== 'undefined',
            hasApi: typeof window.api !== 'undefined',
            hasRequire: typeof window.require !== 'undefined',
            hasProcess: typeof window.process !== 'undefined',
            hasIpc: typeof window.ipcRenderer !== 'undefined',
          };
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/shields-page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Shields Fixture</title></head><body>
        <script src="http://doubleclick.net/ad.js"></script>
        <script src="http://sub.google-analytics.com/ga.js"></script>
        <script src="http://doubleclick.net./trailing-dot.js"></script>
        <script src="http://roads.example/safe.js"></script>
        <h1>Shields Fixture</h1>
      </body></html>`);
      return;
    }

    if (pathname === '/mixed-content') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Mixed Content</title></head><body>
        <img id="http-img" src="${baseUrlRef.http}/pixel.png">
      </body></html>`);
      return;
    }

    if (pathname === '/pushstate-flood') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>PushState</title></head><body>
        <script>for (let i = 0; i < 50; i++) history.pushState({ i }, '', '/pushstate-flood?i=' + i);</script>
      </body></html>`);
      return;
    }

    if (pathname === '/http-auth') {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="DinoTest"' });
      res.end('Unauthorized');
      return;
    }

    if (pathname === '/infinite-loop') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Loop</title></head><body><script>while(true){}</script></body></html>');
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  };
}

async function startFixtureServers() {
  const state = { requests: [] };
  const baseUrlRef = { http: '', https: '' };
  const handler = createHandler(state, baseUrlRef);

  const httpServer = http.createServer(handler);
  httpServer.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
  });

  const { key, cert } = generateSelfSignedCert('127.0.0.1');
  const httpsServer = https.createServer({ key, cert }, handler);

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => httpsServer.listen(0, '127.0.0.1', resolve));

  baseUrlRef.http = `http://127.0.0.1:${httpServer.address().port}`;
  baseUrlRef.https = `https://127.0.0.1:${httpsServer.address().port}`;

  return {
    httpUrl: baseUrlRef.http,
    httpsUrl: baseUrlRef.https,
    state,
    async close() {
      await Promise.all([
        new Promise((resolve) => httpServer.close(resolve)),
        new Promise((resolve) => httpsServer.close(resolve)),
      ]);
    },
  };
}

module.exports = { startFixtureServers };
