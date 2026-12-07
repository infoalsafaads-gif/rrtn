/* Welcome and portfolio motion. Content stays available without animation. */
(() => {
  'use strict';
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = document.querySelector('.hero-stage');

  if (stage) {
    const welcome = document.querySelector('#welcome');
    const heroTools = [...stage.querySelectorAll('.orbit-chip')];
    const welcomeTools = heroTools.map(chip => chip.cloneNode(true));
    welcome.querySelector('.welcome-tools').append(...welcomeTools);

    const splitTools = value => String(value || '').split(/[·,،\n]/).map(name => name.trim()).filter(Boolean);
    const defaults = heroTools.map(chip => chip.querySelector('.chip-name').textContent);
    function updateTools() {
      const settings = window.SafaConfig || {};
      const design = splitTools(settings.tool_design);
      const motion = splitTools(settings.tool_motion);
      const ai = splitTools(settings.tool_ai);
      const values = [design[0], design[1], motion[0], ai[0]];
      for (const tools of [heroTools, welcomeTools]) {
        tools.forEach((chip, index) => {
          const name = values[index] || defaults[index];
          chip.querySelector('.chip-name').textContent = name;
          chip.querySelector('.chip-mark').hidden = name !== defaults[index];
        });
      }
    }
    document.addEventListener('safa:config', updateTools);
    updateTools();

    const ready = () => body.classList.add('portfolio-ready');
    const previewIntro = new URLSearchParams(location.search).get('intro') === '1';
    let seenIntro = false;
    try { seenIntro = sessionStorage.getItem('safa-welcome-v1') === 'seen'; } catch {}
    if (reduced.matches || location.hash || (seenIntro && !previewIntro) || !welcome.showModal) {
      ready();
    } else {
      const duration = 2450;
      welcome.style.setProperty('--intro-duration', duration + 'ms');
      welcome.showModal();
      try { sessionStorage.setItem('safa-welcome-v1', 'seen'); } catch {}

      let leaving = false;
      function closeWelcome(focusHeading) {
        welcome.close();
        ready();
        if (focusHeading) document.querySelector('#heroTitle').focus({preventScroll: true});
      }
      function finishWelcome(skipped) {
        if (leaving) return;
        leaving = true;
        clearTimeout(timer);
        if (reduced.matches) {
          closeWelcome(skipped);
          return;
        }
        welcome.classList.add('is-leaving');
        setTimeout(() => closeWelcome(skipped), 260);
      }
      const timer = setTimeout(() => finishWelcome(false), duration);
      welcome.querySelector('.welcome-skip').addEventListener('click', () => finishWelcome(true));
      welcome.addEventListener('cancel', event => {
        event.preventDefault();
        finishWelcome(true);
      });
      reduced.addEventListener('change', () => {
        if (reduced.matches) finishWelcome(false);
      });
    }

    let scrollFrame = 0;
    function measureProgress() {
      scrollFrame = 0;
      const distance = document.documentElement.scrollHeight - innerHeight;
      const progress = distance > 0 ? Math.min(1, Math.max(0, scrollY / distance)) : 0;
      body.style.setProperty('--motion-scroll', String(progress));
    }
    function scheduleProgress() {
      if (!scrollFrame && !reduced.matches) scrollFrame = requestAnimationFrame(measureProgress);
    }
    addEventListener('scroll', scheduleProgress, {passive: true});
    addEventListener('resize', scheduleProgress, {passive: true});
    reduced.addEventListener('change', scheduleProgress);
    if ('ResizeObserver' in window) new ResizeObserver(scheduleProgress).observe(body);
    scheduleProgress();

    const finePointer = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 851px)');
    let pointerFrame = 0;
    function resetOrbit() {
      if (pointerFrame) cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
      for (const variable of ['--orbit-x', '--orbit-y', '--orbit-turn']) stage.style.removeProperty(variable);
    }
    stage.addEventListener('pointermove', event => {
      if (!finePointer.matches || reduced.matches || pointerFrame) return;
      const {left, top, width, height} = stage.getBoundingClientRect();
      const x = (event.clientX - left) / width - .5;
      const y = (event.clientY - top) / height - .5;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        stage.style.setProperty('--orbit-x', x * 37 + 'px');
        stage.style.setProperty('--orbit-y', y * 27 + 'px');
        stage.style.setProperty('--orbit-turn', x * 5 + 'deg');
      });
    }, {passive: true});
    stage.addEventListener('pointerleave', resetOrbit);
    reduced.addEventListener('change', resetOrbit);
    finePointer.addEventListener('change', resetOrbit);
  }

  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (!reduced.matches) target.classList.add('motion-in');
    }
  }, {threshold: .12});

  const selector = '.section-heading, .studio-layout, .toolkit, .process-grid article, .practice-grid article, .faq-list, .contact-section';
  for (const node of document.querySelectorAll(selector)) {
    if (node.getBoundingClientRect().top >= innerHeight) observer.observe(node);
  }

  for (const grid of document.querySelectorAll('#portfolioList, #videoList')) {
    function observeCards() {
      grid.querySelectorAll('.cms-card').forEach((card, index) => {
        card.style.setProperty('--card-delay', Math.min(index, 3) * 75 + 'ms');
        if (card.getBoundingClientRect().top < innerHeight) {
          if (!reduced.matches) card.classList.add('motion-in');
        } else {
          observer.observe(card);
        }
      });
    }
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node.matches?.('.cms-card')) observer.unobserve(node);
        }
      }
      observeCards();
    }).observe(grid, {childList: true});
    observeCards();
  }
})();
