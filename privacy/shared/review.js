/* global jsQR, createImageBitmap */
(() => {
  const field = id => document.getElementById(id);
  const host = field('host');
  const message = field('message');
  const link = field('link');
  let ticket = 0;
  function review() {
    ticket++;
    host.textContent = '';
    let url;
    try { url = new URL(link.value.trim()); } catch { message.textContent = 'This is not a complete web address.'; return; }
    if (!['http:', 'https:'].includes(url.protocol)) {
      message.textContent = 'This is not a web link. Do not use it to launch an app or run a command.';
      return;
    }
    host.textContent = url.host;
    const alerts = [];
    if (url.username || url.password) alerts.push('The link includes embedded credentials. The real destination is shown above.');
    if (url.protocol !== 'https:') alerts.push('This address uses unencrypted HTTP.');
    if (url.host.includes('xn--')) alerts.push('This is an internationalized address. Check the spelling carefully.');
    if (/(?:^|\.)(?:bit\.ly|tinyurl\.com|t\.co|is\.gd|cutt\.ly)$/.test(url.hostname)) alerts.push('A shortened link can conceal the final site.');
    if (/\.(?:apk|exe|msi|pkg|dmg|deb|appimage|js|iso)$/i.test(url.pathname)) alerts.push('This link may download software.');
    if (Array.from(url.searchParams.values()).some(value => /^https?:\/\//i.test(value))) alerts.push('This link contains another address and may redirect.');
    message.textContent = alerts.join(' ') || 'Check the domain before continuing. This preview does not establish that a site is safe.';
  }

  function clear() {
    ticket++;
    for (const fieldName of ['link', 'photo']) field(fieldName).value = '';
    host.textContent = message.textContent = '';
  }
  field('check').onclick = review;
  field('reset').onclick = clear;
  link.oninput = () => { ticket++; host.textContent = message.textContent = ''; };
  field('photo').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    clear();
    const current = ticket;
    message.textContent = 'Reading on this device…';
    let image;
    try {
      if (file.size > 8388608 || !/^image\/(?:jpeg|png|webp)$/.test(file.type)) throw new Error();
      image = await createImageBitmap(file);
      if (current !== ticket) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height);
      if (!code || code.data.length > 8192) throw new Error();
      link.value = code.data;
      review();
    } catch {
      if (current === ticket) message.textContent = 'No readable QR code. Choose a clear PNG, JPEG or WebP image up to 8 MB.';
    } finally { image?.close(); }
  };
})();
