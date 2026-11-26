/**
 * Pulse — Motion & Animation Controller
 * Uses motion library when available or progressive enhancement fallback.
 */

(async () => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  try {
    const { animate, inView, scroll, stagger } = await import('https://cdn.jsdelivr.net/npm/motion@13.4.6/+esm');

    document.documentElement.classList.add('motion-ready');

    // Hero content stagger
    const heroElements = [
      '.hero-badge',
      '.hero h1',
      '.hero-copy',
      '.hero-actions',
      '.hero-status-row',
      '.hero-stats-strip',
    ].flatMap((sel) => [...document.querySelectorAll(sel)]);

    if (heroElements.length) {
      animate(heroElements, { opacity: [0, 1], y: [24, 0] }, {
        duration: 0.7,
        delay: stagger(0.08),
        ease: [0.16, 1, 0.3, 1],
      });
    }

    // Hero Visual showcase entrance
    const heroVisual = document.querySelector('.hero-showcase');
    if (heroVisual) {
      animate(heroVisual, { opacity: [0, 1], y: [30, 0], scale: [0.97, 1] }, {
        duration: 0.9,
        delay: 0.25,
        ease: [0.16, 1, 0.3, 1],
      });
    }

    // Bento cards stagger
    inView('.bento-grid', () => {
      animate('.bento-item', { opacity: [0, 1], y: [20, 0] }, {
        duration: 0.65,
        delay: stagger(0.09),
        ease: [0.16, 1, 0.3, 1],
      });
    });

    // Experience steps stagger
    inView('.flow-grid', () => {
      animate('.flow-card', { opacity: [0, 1], y: [20, 0] }, {
        duration: 0.6,
        delay: stagger(0.12),
        ease: [0.16, 1, 0.3, 1],
      });
    });

    // Scroll progress synchronization
    const scrollBar = document.querySelector('.scroll-progress');
    if (scrollBar) {
      scroll(animate(scrollBar, { scaleX: [0, 1] }, { ease: 'linear' }));
    }
  } catch (err) {
    // If CDN fails, the standard CSS transitions and IntersectionObserver in main.js take care of everything
    document.documentElement.classList.add('motion-fallback');
  }
})();
