/* Progressive motion: no hidden content, no runtime dependencies. */
(() => {
  'use strict';
  const init = () => {
    const body = document.body;
    if (!body || !body.classList.contains('motion-portfolio')) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let scrollFrame = 0;
    const update = () => {
      scrollFrame = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      body.style.setProperty('--motion-scroll', String(max > 0 ? Math.max(0, Math.min(1, scrollY / max)) : 0));
    };
    const schedule = () => { if (!scrollFrame && !reduce.matches) scrollFrame = requestAnimationFrame(update); };
    addEventListener('scroll', schedule, {passive:true});
    addEventListener('resize', schedule, {passive:true});
    schedule();
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(body);
    const art = document.querySelector('.logo-showcase');
    if (art && matchMedia('(hover:hover) and (pointer:fine)').matches) {
      let frame = 0, x = 0, y = 0;
      const paint = () => {
        frame = 0;
        art.style.setProperty('--motion-x', x * 16 + 'px');
        art.style.setProperty('--motion-y', y * 16 + 'px');
        art.style.setProperty('--motion-rx', -y * 9 + 'deg');
        art.style.setProperty('--motion-ry', x * 9 + 'deg');
      };
      art.addEventListener('pointermove', e => {
        if (reduce.matches) return;
        const r = art.getBoundingClientRect();
        if (!r.width || !r.height) return;
        x = (e.clientX-r.left)/r.width-.5;
        y = (e.clientY-r.top)/r.height-.5;
        if (!frame) frame = requestAnimationFrame(paint);
      }, {passive:true});
      const reset = () => { if(frame) cancelAnimationFrame(frame); frame=0; x=0; y=0; paint(); };
      art.addEventListener('pointerleave', reset);
      reduce.addEventListener?.('change', reset);
    }
    if (!('IntersectionObserver' in window) || reduce.matches) return;
    const selector = '.section-heading,.studio-layout,.toolkit,.process-grid article,.faq-list,.contact-section,.service-card,.cms-card';
    const seen = new WeakSet();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        if (!reduce.matches) entry.target.classList.add('motion-in');
      }
    }, {threshold:0.12});
    const watch = node => {
      if (seen.has(node)) return;
      seen.add(node);
      // Already visible elements are never abruptly faded after async rendering.
      const r = node.getBoundingClientRect();
      if (r.top >= innerHeight - 20) observer.observe(node);
    };
    document.querySelectorAll('main '+selector.split(',').join(',main ')).forEach(watch);
    for (const grid of document.querySelectorAll('#serviceGrid,#portfolioList')) {
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches(selector)) watch(node);
          node.querySelectorAll(selector).forEach(watch);
        }
      }).observe(grid,{childList:true,subtree:true});
    }
    reduce.addEventListener?.('change', () => { if(reduce.matches) observer.disconnect(); });
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
