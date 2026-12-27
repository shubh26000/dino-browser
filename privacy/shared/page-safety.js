// Local heuristics only. Never inspect submitted values or send reports.
(() => {
  if (!/^https?:$/.test(window.location.protocol)) return;
  function warn(message) {
    if (!document.body || document.querySelector('dino-safety-notice')) return;
    const box = document.createElement('dino-safety-notice');
    box.setAttribute('role', 'alert');
    box.style.cssText = 'all:initial;position:fixed;top:12px;left:4%;right:4%;margin:auto;max-width:520px;z-index:2147483647';
    const root = box.attachShadow({ mode: 'closed' });
    const panel = document.createElement('div');
    panel.style.cssText = 'padding:16px;background:#291f14;color:#fff5e5;font:15px/1.5 system-ui;border:1px solid #e9b872;border-radius:14px;box-shadow:0 4px 18px #0004';
    panel.textContent = 'Dino Shields · ' + message;
    const close = document.createElement('button');
    close.textContent = 'Dismiss';
    close.style.cssText = 'display:block;color:#fff;background:#62431d;padding:8px 14px;border:0;border-radius:8px;margin-top:8px';
    close.onclick = () => box.remove();
    panel.append(close);
    root.append(panel);
    document.body.append(box);
  }
  window.addEventListener('paste', event => {
    if (!event.isTrusted) return;
    const text = event.clipboardData?.getData('text/plain')?.slice(0, 4096) || '';
    if (/\b(?:powershell|pwsh|mshta|certutil|wscript)(?:\.exe)?\s+[-/]|(?:wget|curl)\s+[^|]{1,512}\|\s*(?:sh|bash|zsh)\b/i.test(text)) {
      warn('This paste contains a system command. Never run commands to verify your identity.');
    }
  }, true);
  window.addEventListener('focusin', event => {
    if (event.target?.type !== 'password') return;
    const action = event.target.form?.action || window.location.href;
    try {
      const target = new URL(action, window.location.href);
      if (window.location.protocol !== 'https:' || target.protocol !== 'https:') {
        warn('This sign-in uses an insecure connection. Check the address before entering a password.');
      } else if (target.origin !== window.location.origin) {
        warn('This form sends your password to a different site. Check ' + target.hostname + ' first.');
      }
    } catch { /* An invalid form action cannot be evaluated. */ }
  }, true);
  if (window !== window.top) return;
  document.addEventListener('DOMContentLoaded', () => {
    const heading = (document.title + ' ' + (document.querySelector('h1')?.textContent || '')).slice(0, 1024);
    if (/your (?:pc|device|computer|phone) (?:is|has been) (?:infected|locked|blocked)|(?:critical|urgent|required) (?:browser|chrome|dino) update|call (?:microsoft|apple|windows) support (?:now|immediately)/i.test(heading)) {
      warn('Possible fake support or update alert. Use the browser’s own update menu. Never call a number from a pop-up.');
    }
  }, { once: true });
})();
