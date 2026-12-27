// src/components/home-motion.js
// Minimal homepage motion orchestrator: scroll progress bar, scroll-spy,
// one-shot IntersectionObserver reveals, and standalone Hero 3D Stage init.

import { mountHero3DStage } from './hero-3d-stage.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export function initHomeMotion() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { destroy() {} };
  }

  const rootHtml = document.documentElement;
  rootHtml.classList.add('hm-ready');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let destroyed = false;
  const cleanups = [];

  const heroEl = document.querySelector('.hero');
  const heroStage = heroEl ? mountHero3DStage(heroEl, { cycleIntervalMs: 6000 }) : null;
  if (heroStage) {
    cleanups.push(() => heroStage.destroy());
  }

  const mast = document.querySelector('.mast');
  const navLinks = Array.from(document.querySelectorAll('.mast nav a[href^="#"]'));
  const spyTargets = navLinks
    .map((link) => {
      const id = link.getAttribute('href').slice(1);
      const sec = id ? document.getElementById(id) : null;
      return sec ? { link, sec } : null;
    })
    .filter(Boolean);

  let scrollRaf = null;
  function updateScroll() {
    scrollRaf = null;
    if (destroyed) return;

    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(1, rootHtml.scrollHeight - window.innerHeight);
    if (mast) {
      mast.style.setProperty('--scroll-progress', clamp(scrollY / maxScroll, 0, 1).toFixed(4));
    }

    if (spyTargets.length > 0) {
      const mastH = mast ? mast.offsetHeight : 64;
      const probeY = scrollY + mastH + window.innerHeight * 0.28;
      let activeLink = null;

      if (scrollY + window.innerHeight >= rootHtml.scrollHeight - 24) {
        activeLink = spyTargets[spyTargets.length - 1].link;
      } else {
        for (let i = 0; i < spyTargets.length; i++) {
          const top = spyTargets[i].sec.getBoundingClientRect().top + scrollY;
          if (probeY >= top) activeLink = spyTargets[i].link;
        }
      }

      spyTargets.forEach(({ link }) => {
        link.classList.toggle('is-active', link === activeLink);
      });
    }
  }

  const onScroll = () => {
    if (scrollRaf === null) scrollRaf = requestAnimationFrame(updateScroll);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  cleanups.push(() => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
  });
  updateScroll();

  const revealSelector = [
    '.proof-strip',
    '.engine-row',
    '.evidence-card',
    '.chart-slot',
    '.about-decisions',
    '.builder-card'
  ].join(', ');

  const revealEls = Array.from(document.querySelectorAll(revealSelector));
  const parentCounts = new Map();

  revealEls.forEach((el) => {
    const parent = el.parentElement || document.body;
    const idx = parentCounts.get(parent) || 0;
    parentCounts.set(parent, idx + 1);
    el.classList.add('hm-reveal');
    el.style.setProperty('--hm-delay', `${Math.min(idx, 3) * 65}ms`);
  });

  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('hm-in'));
  } else {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('hm-in');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -20px 0px' }
    );

    revealEls.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.96) {
        el.classList.add('hm-in');
      } else {
        obs.observe(el);
      }
    });

    cleanups.push(() => obs.disconnect());
  }

  cleanups.push(() => {
    rootHtml.classList.remove('hm-ready');
    if (mast) mast.style.removeProperty('--scroll-progress');
    navLinks.forEach((a) => a.classList.remove('is-active'));
    revealEls.forEach((el) => {
      el.classList.remove('hm-reveal', 'hm-in');
      el.style.removeProperty('--hm-delay');
    });
  });

  return {
    heroStage,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (let i = cleanups.length - 1; i >= 0; i--) {
        try { cleanups[i](); } catch (_) {}
      }
      cleanups.length = 0;
    }
  };
}
