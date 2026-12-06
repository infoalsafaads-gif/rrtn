(() => {
  'use strict';
  const root = document.documentElement;
  const translated = [...document.querySelectorAll('[data-en]')].filter(node =>
    !node.closest('[data-setting]') && !node.parentElement.closest('[data-en]'));
  translated.forEach(node => { node.dataset.ar = node.innerHTML; });
  const placeholders = [...document.querySelectorAll('[data-placeholder-en]')];
  placeholders.forEach(node => { node.dataset.placeholderAr = node.placeholder; });
  const accessibleLabels = [...document.querySelectorAll('[data-aria-en]')];
  accessibleLabels.forEach(node => { node.dataset.ariaAr = node.getAttribute('aria-label') || ''; });
  const menu = document.querySelector('.menu-button'), nav = document.querySelector('#mainNav');
  function menuLabel() {
    const open = menu?.getAttribute('aria-expanded') === 'true';
    menu?.setAttribute('aria-label', root.lang === 'en' ? (open ? 'Close menu' : 'Open menu') : (open ? 'إغلاق القائمة' : 'فتح القائمة'));
  }
  function language(lang) {
    const en = lang === 'en';
    root.lang = en ? 'en' : 'ar'; root.dir = en ? 'ltr' : 'rtl';
    translated.forEach(node => { node.innerHTML = en ? node.dataset.en : node.dataset.ar; });
    placeholders.forEach(node => { node.placeholder = en ? node.dataset.placeholderEn : node.dataset.placeholderAr; });
    accessibleLabels.forEach(node => { node.setAttribute('aria-label', en ? node.dataset.ariaEn : node.dataset.ariaAr); });
    document.querySelectorAll('[data-language-toggle]').forEach(button => { button.textContent = en ? 'عربي' : 'EN'; button.setAttribute('aria-label', en ? 'التحويل للعربية' : 'Switch to English'); });
    document.querySelectorAll('[data-cart-open]').forEach(button => button.setAttribute('aria-label', en ? 'Open your service bag' : 'افتح سلة الخدمات'));
    menuLabel();
    try { localStorage.setItem('safa-language', root.lang); } catch {}
    document.dispatchEvent(new CustomEvent('safa:language'));
  }
  let preferred = 'ar';
  try { preferred = localStorage.getItem('safa-language') || 'ar'; } catch {}
  language(preferred);
  document.querySelectorAll('[data-language-toggle]').forEach(button => button.addEventListener('click', () => language(root.lang === 'ar' ? 'en' : 'ar')));
  function closeMenu() { menu?.setAttribute('aria-expanded', 'false'); nav?.classList.remove('is-open'); menuLabel(); }
  menu?.addEventListener('click', () => { const open = menu.getAttribute('aria-expanded') !== 'true'; menu.setAttribute('aria-expanded', String(open)); nav?.classList.toggle('is-open', open); menuLabel(); });
  nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); } });
  document.addEventListener('click', event => { if (!event.target.closest('.header-inner')) closeMenu(); });
  document.querySelectorAll('[data-year]').forEach(node => { node.textContent = new Date().getFullYear(); });
  const hero = document.querySelector('.hero'), art = document.querySelector('.hero-sculpture');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (hero && art && matchMedia('(pointer:fine)').matches && !reduce.matches) {
    let frame;
    hero.addEventListener('pointermove', event => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = hero.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - .5, y = (event.clientY - box.top) / box.height - .5;
        art.style.setProperty('--move-x', `${x * 22}px`); art.style.setProperty('--move-y', `${y * 18}px`); art.style.setProperty('--turn', `${x * 5}deg`);
      });
    });
    hero.addEventListener('pointerleave', () => { art.style.setProperty('--move-x', '0px'); art.style.setProperty('--move-y', '0px'); art.style.setProperty('--turn', '0deg'); });
  }
  window.SafaLanguage = { set: language };
})();
