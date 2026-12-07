/* Progressive motion for the home page. Content remains available without animation. */
(() => {
  'use strict';
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = document.querySelector('.hero-stage');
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

  const chips = [...stage.querySelectorAll('.orbit-chip')];
  const splitTools = value => String(value || '').split(/[·,،\n]/).map(name => name.trim()).filter(Boolean);
  const defaults = chips.map(chip => chip.querySelector('.chip-name').textContent);
  function updateTools() {
    const settings = window.SafaConfig || {};
    const design = splitTools(settings.tool_design);
    const motion = splitTools(settings.tool_motion);
    const ai = splitTools(settings.tool_ai);
    const values = [design[0], design[1], motion[0], ai[0]];
    chips.forEach((chip, index) => {
      const name = values[index] || defaults[index];
      chip.querySelector('.chip-name').textContent = name;
      chip.querySelector('.chip-mark').hidden = name !== defaults[index];
    });
  }
  document.addEventListener('safa:config', updateTools);
  updateTools();

  const finePointer = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 851px)');
  let pointerFrame = 0;
  function resetOrbit() {
    if (pointerFrame) cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    stage.style.removeProperty('--orbit-x');
    stage.style.removeProperty('--orbit-y');
  }
  stage.addEventListener('pointermove', event => {
    if (!finePointer.matches || reduced.matches || pointerFrame) return;
    const {left, top, width, height} = stage.getBoundingClientRect();
    const x = (event.clientX - left) / width - .5;
    const y = (event.clientY - top) / height - .5;
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = 0;
      stage.style.setProperty('--orbit-x', x * 25 + 'px');
      stage.style.setProperty('--orbit-y', y * 18 + 'px');
    });
  }, {passive: true});
  stage.addEventListener('pointerleave', resetOrbit);
  reduced.addEventListener('change', resetOrbit);
  finePointer.addEventListener('change', resetOrbit);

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

  const grid = document.querySelector('#portfolioList');
  function observeCards() {
    [...grid.querySelectorAll('.cms-card')].forEach((card, index) => {
      card.style.setProperty('--card-delay', Math.min(index, 3) * 55 + 'ms');
      if (card.getBoundingClientRect().top < innerHeight) {
        if (!reduced.matches) card.classList.add('motion-in');
      } else {
        observer.observe(card);
      }
    });
  }
  new MutationObserver(observeCards).observe(grid, {childList: true});
  observeCards();
})();
