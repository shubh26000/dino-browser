'use strict';

const parameters = new URLSearchParams(location.search);
const theme = parameters.get('fixture');
if (theme === 'dark' || theme === 'video') document.body.classList.add('dark');
const bands = document.querySelector('#bands');
for (let i = 0; i < 30; i += 1) {
  const band = document.createElement('section');
  if (theme === 'checker' && i % 2 === 0) band.className = 'checker';
  band.textContent = `WebView band ${i + 1}`;
  bands.append(band);
}

if (theme === 'video') {
  const media = document.querySelector('#media');
  media.hidden = false;
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const video = media.querySelector('video');
  function draw(time) {
    ctx.fillStyle = '#1c286e';
    ctx.fillRect(0, 0, 360, 160);
    ctx.fillStyle = '#ffd147';
    ctx.fillRect((time / 8) % 300, 36, 60, 76);
    ctx.fillStyle = '#f9ffe7';
    ctx.font = '18px system-ui';
    ctx.fillText('Generated motion', 18, 138);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  video.srcObject = canvas.captureStream(30);
  video.play().catch(() => {});
  document.getElementById('fullscreen').addEventListener('click', () => {
    video.requestFullscreen().catch(() => {});
  });
}
