/**
 * Pulse — Interactive Engine & Site Controller
 * Clean, authentic interactions without artificial AI colors.
 * Dynamic island simulation, background atmosphere switcher, and release config.
 */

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
    if (releaseStatus) releaseStatus.textContent = 'Pulse v1.0.3 · Native Windows 64-bit installer';
    if (downloadStatus) downloadStatus.textContent = 'Windows installer · v1.0.3 stable';
  } else {
    if (releaseStatus) releaseStatus.textContent = 'Windows installer will be available with the next public release.';
    if (downloadStatus) downloadStatus.textContent = 'Build from source on GitHub';
  }

  // ─── 2. Real Photography Background Switcher ──────────────────────
  const heroSection = document.getElementById('hero');
  const bgBtns = document.querySelectorAll('[data-hero-bg]');
  bgBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetBg = btn.dataset.heroBg;
      bgBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      if (heroSection) {
        heroSection.classList.toggle('bg-temple', targetBg === 'temple');
      }
    });
  });

  // ─── 3. Interactive Living Pulse Island Simulator ─────────────────
  const island = document.getElementById('pulse-island');
  const modeTabs = document.querySelectorAll('[data-sim-mode]');
  const playPauseBtn = document.getElementById('sim-play-pause');
  const eqBars = document.querySelectorAll('.sim-eq-bar');
  const islandStates = document.querySelectorAll('.island-state');

  let currentMode = 'media';
  let isPlaying = true;

  function setSimMode(mode) {
    currentMode = mode;

    modeTabs.forEach((tab) => {
      const active = tab.dataset.simMode === mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    islandStates.forEach((state) => {
      const active = state.dataset.state === mode;
      state.classList.toggle('active', active);
      state.hidden = !active;
    });

    if (island) {
      island.dataset.activeMode = mode;
      island.classList.remove('mode-media', 'mode-notification', 'mode-hardware', 'mode-privacy', 'mode-download');
      island.classList.add(`mode-${mode}`);
    }
  }

  modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      setSimMode(tab.dataset.simMode);
    });
  });

  const prevBtn = document.getElementById('sim-prev-track');
  const nextBtn = document.getElementById('sim-next-track');
  const trackTitleEl = document.querySelector('.island-track-title');
  const trackArtistEl = document.querySelector('.island-track-artist');

  const tracks = [
    { title: 'Stargazing', artist: 'Travis Scott · Spotify' },
    { title: 'Midnight City', artist: 'M83 · Apple Music' },
    { title: 'After Hours', artist: 'The Weeknd · YouTube Music' },
  ];
  let currentTrackIdx = 0;

  const switchTrack = (dir) => {
    currentTrackIdx = (currentTrackIdx + dir + tracks.length) % tracks.length;
    if (trackTitleEl) trackTitleEl.textContent = tracks[currentTrackIdx].title;
    if (trackArtistEl) trackArtistEl.textContent = tracks[currentTrackIdx].artist;
  };

  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      switchTrack(-1);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      switchTrack(1);
    });
  }

  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      isPlaying = !isPlaying;
      playPauseBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
      const icon = playPauseBtn.querySelector('.play-icon');
      if (icon) {
        icon.innerHTML = isPlaying
          ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>'
          : '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5.5v13a1 1 0 0 0 1.55.83l10-6.5a1 1 0 0 0 0-1.66l-10-6.5A1 1 0 0 0 7 5.5z"/></svg>';
      }

      eqBars.forEach((bar) => {
        bar.style.animationPlayState = isPlaying ? 'running' : 'paused';
      });
    });
  }

  if (island) {
    island.addEventListener('click', () => {
      const modes = ['media', 'notification', 'hardware', 'privacy', 'download'];
      const nextIdx = (modes.indexOf(currentMode) + 1) % modes.length;
      setSimMode(modes[nextIdx]);
    });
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
    { threshold: 0.1 }
  );

  document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

  setSimMode('media');
})();
