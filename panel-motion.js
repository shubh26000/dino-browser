'use strict';

window.animateDinoPopover = (surface, reduced) => {
  surface.getAnimations().find((motion) => motion.id === 'popover-enter')?.cancel();
  if (reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const style = window.getComputedStyle(surface);
  const motion = surface.animate([
    { opacity: .55, transform: 'translateY(-5px) scale(.985)' },
    { opacity: 1, transform: 'none' },
  ], {
    duration: Number.parseFloat(style.getPropertyValue('--motion-popover')),
    easing: style.getPropertyValue('--ease-enter').trim(),
  });
  motion.id = 'popover-enter';
};
