// Navigation, release links and page interactions.

(() => {
  'use strict';

  // ─── 1. Release & Configuration URLs ──────────────────────────────
  const {
    WINDOWS_DOWNLOAD_URL = null,
    WINDOWS_RELEASE_AVAILABLE = false,
    GITHUB_RELEASES_URL = null,
    GITHUB_URL = null,
  } = window.PULSE_SITE_URLS || {};

  const destinations = {
    download: WINDOWS_DOWNLOAD_URL,
    release: GITHUB_RELEASES_URL,
    github: GITHUB_URL,
  };

  const isDestinationAllowed = (url) =>
    typeof url === 'string' && /^https:\/\//i.test(url);

  for (const link of document.querySelectorAll('[data-destination]')) {
    const url = destinations[link.dataset.destination];
    if (isDestinationAllowed(url)) {
      link.href = url;
      link.removeAttribute('aria-disabled');
      link.classList.remove('is-disabled');
    } else {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      link.classList.add('is-disabled');
      link.addEventListener('click', (event) => event.preventDefault());
    }
  }

  // Compact navigation remains usable on touch screens and narrow windows.
  const menuToggle = document.querySelector('.menu-toggle');
  const siteNavigation = document.getElementById('site-navigation');
  if (menuToggle && siteNavigation) {
    const menuIconPath = menuToggle.querySelector('.menu-icon path');
    const setMenuOpen = (open) => {
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      siteNavigation.classList.toggle('is-open', open);
      if (menuIconPath) menuIconPath.setAttribute('d', open ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16');
    };

    menuToggle.addEventListener('click', () => {
      setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
    });
    siteNavigation.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a')) {
        setMenuOpen(false);
        menuToggle.focus({ preventScroll: true });
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
        setMenuOpen(false);
        menuToggle.focus({ preventScroll: true });
      }
    });
    document.addEventListener('click', (event) => {
      if (event.target instanceof Node && !menuToggle.contains(event.target) && !siteNavigation.contains(event.target)) {
        setMenuOpen(false);
      }
    });
    window.matchMedia('(min-width: 769px)').addEventListener('change', () => setMenuOpen(false));
  }

  const repoStatus = document.getElementById('repository-status');
  if (repoStatus && GITHUB_URL) {
    repoStatus.textContent = 'Active open-source repository, issues, and contribution guides.';
  }

  const releaseStatus = document.getElementById('release-status');
  const downloadStatus = document.getElementById('download-status');
  if (WINDOWS_RELEASE_AVAILABLE) {
    if (releaseStatus) releaseStatus.textContent = 'Pulse ' + window.PULSE_SITE_URLS.VERSION + ' · Windows x64 installer';
    if (downloadStatus) downloadStatus.textContent = 'Windows installer · ' + window.PULSE_SITE_URLS.VERSION;
  } else {
    if (releaseStatus) releaseStatus.textContent = 'Windows installer will be available with the next public release.';
    if (downloadStatus) downloadStatus.textContent = 'Build from source on GitHub';
  }

  // ─── 4. Code Copy Buttons ─────────────────────────────────────────
  const copyButtons = document.querySelectorAll('[data-copy-target]');
  copyButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.copyTarget;
      const targetEl = document.getElementById(targetId);
      if (!targetEl) return;

      const text = targetEl.textContent.trim();
      try {
        await navigator.clipboard.writeText(text);
        const originalContent = btn.innerHTML;
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Copied`;
        btn.classList.add('copied');
        setTimeout(() => {
          btn.innerHTML = originalContent;
          btn.classList.remove('copied');
        }, 2000);
      } catch (err) {
        console.error('Copy failed:', err);
      }
    });
  });

  // ─── 5. Collapsible Accordion (shadcn style) ──────────────────────
  const accordionTriggers = document.querySelectorAll('.accordion-trigger');
  accordionTriggers.forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';
      const contentId = trigger.getAttribute('aria-controls');
      const content = document.getElementById(contentId);

      const parentGroup = trigger.closest('.accordion-group');
      if (parentGroup) {
        parentGroup.querySelectorAll('.accordion-trigger').forEach((otherTrigger) => {
          if (otherTrigger !== trigger) {
            otherTrigger.setAttribute('aria-expanded', 'false');
            const otherContent = document.getElementById(otherTrigger.getAttribute('aria-controls'));
            if (otherContent) otherContent.hidden = true;
          }
        });
      }

      trigger.setAttribute('aria-expanded', !isExpanded ? 'true' : 'false');
      if (content) {
        content.hidden = isExpanded;
      }
    });
  });

  // ─── 6. Medanta-Style Scroll Progress Ring & Back-to-Top Button ───
  const scrollTopBtn = document.getElementById('scrollTopBtn');
  const progressBar = scrollTopBtn ? scrollTopBtn.querySelector('.progress-bar') : null;
  const footerEl = document.querySelector('.footer-full');

  const updateScroll = () => {
    const root = document.documentElement;
    const total = root.scrollHeight - root.clientHeight;
    const progress = total > 0 ? Math.min(Math.max(root.scrollTop / total, 0), 1) : 0;

    if (scrollTopBtn && progressBar) {
      const radius = 24;
      const circumference = 2 * Math.PI * radius; // ~150.796
      const offset = circumference - progress * circumference;
      progressBar.style.strokeDashoffset = `${offset}`;

      // Show button after scrolling past 150px
      if (root.scrollTop > 150) {
        scrollTopBtn.classList.add('is-visible');
      } else {
        scrollTopBtn.classList.remove('is-visible');
      }

      // Invert color scheme when over the dark sanctuary footer
      if (footerEl) {
        const footerTop = footerEl.getBoundingClientRect().top;
        if (footerTop < window.innerHeight - 40) {
          scrollTopBtn.classList.add('is-dark');
        } else {
          scrollTopBtn.classList.remove('is-dark');
        }
      }
    }
  };

  if (scrollTopBtn) {
    const radius = 24;
    const circumference = 2 * Math.PI * radius;
    if (progressBar) {
      progressBar.style.strokeDasharray = `${circumference} ${circumference}`;
      progressBar.style.strokeDashoffset = `${circumference}`;
    }

    scrollTopBtn.addEventListener('click', () => {
      window.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    });
  }

  window.addEventListener('scroll', updateScroll, { passive: true });
  updateScroll();

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0 }
  );

  document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));


})();
