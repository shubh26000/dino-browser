'use strict';

window.animateDinoPopover = (surface, reduced, hold = false) => {
  surface.getAnimations().find((motion) => motion.id === 'popover-enter')?.cancel();
  if (reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const style = window.getComputedStyle(surface);
  const motion = surface.animate([
    { opacity: .82, transform: 'translateY(3px) scale(.99)' },
    { opacity: 1, transform: 'none' },
  ], {
    duration: Number.parseFloat(style.getPropertyValue('--motion-popover')),
    easing: style.getPropertyValue('--ease-out').trim(),
  });
  motion.id = 'popover-enter';
  if (hold) {
    motion.pause();
    motion.currentTime = 0;
  }
  return motion;
};
