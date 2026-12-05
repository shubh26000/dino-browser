'use strict';

const http = require('node:http');

const WATCH_SCENARIOS = [
  {
    id: '3m-1080p',
    label: '1080p Standard (M7lc1UVf-VE)',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
  },
  {
    id: '4k',
    label: '4K 60fps HDR (LXb3EKWsInQ)',
    url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
  },
  {
    id: 'long',
    label: 'Long / Mid-roll Ad Prone (8jPQjjsBbIc)',
    url: 'https://www.youtube.com/watch?v=8jPQjjsBbIc',
  },
  {
    id: 'music',
    label: 'Music Video (kJQP7kiw5Fk)',
    url: 'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
  },
  {
    id: 'live',
    label: 'Live Stream (jfKfPfyJRdk)',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    isLive: true,
  },
  {
    id: 'short',
    label: 'YouTube Short (fJ9rUzIMcZQ)',
    url: 'https://www.youtube.com/shorts/fJ9rUzIMcZQ',
  },
  {
    id: 'comments',
    label: 'Many Comments (dQw4w9WgXcQ)',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  },
  {
    id: 'embed',
    label: '3rd-Party Embedded Player',
    url: null,
    isEmbed: true,
  },
];

function startEmbedServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if ((req.url || '/').startsWith('/embed.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Third-party YouTube Embed Fixture</title></head>
  <body style="margin:0;background:#111;color:#fff;font-family:sans-serif">
    <h1 style="margin:12px;font-size:16px">Embedded Player Fixture</h1>
    <iframe
      id="yt-embed"
      width="960"
      height="540"
      src="https://www.youtube.com/embed/M7lc1UVf-VE?autoplay=1&mute=1"
      allow="autoplay; encrypted-media; picture-in-picture"
      allowfullscreen
    ></iframe>
  </body>
</html>`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        url: `http://127.0.0.1:${port}/embed.html`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = {
  WATCH_SCENARIOS,
  startEmbedServer,
};
