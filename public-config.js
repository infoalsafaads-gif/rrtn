(() => {
  'use strict';
  const root = document.documentElement;
  const base = 'https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/';
  const key = 'sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw';
  const defaults = { contact_phone: '+972594753699', contact_email: 'info.alsafa.ads@gmail.com', whatsapp_number: '972594753699', facebook_url: 'https://www.facebook.com/profile.php?id=61596477453982', brand_accent: '#ff5e52' };
  const supported = ['hero_title','hero_title_en','hero_description','hero_description_en','about_text','about_text_en','selected_work_source','tool_design','tool_motion','tool_ai','contact_phone','contact_email','whatsapp_number','facebook_url','instagram_url','behance_url','linkedin_url','youtube_url','brand_accent'];
  const settings = {...defaults};
  window.SafaConfig = settings;
  // Keep the authored defaults before a CMS response can replace nested markup.
  // These blocks own their translations; storefront.js leaves them intact.
  const content = [...document.querySelectorAll('[data-setting]')].map(node => {
    const english = node.cloneNode(true);
    if (english.hasAttribute('data-en')) english.innerHTML = english.dataset.en;
    else [...english.querySelectorAll('[data-en]')]
      .filter(child => !child.parentElement.closest('[data-en]'))
      .forEach(child => { child.innerHTML = child.dataset.en; });
    return {node, field: node.dataset.setting, ar: node.innerHTML, en: english.innerHTML};
  });
  const phone = value => /^\+?[0-9 ()-]{7,25}$/.test(value || '') ? String(value).replace(/[ ()-]/g, '') : null;
  const email = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '') ? value : null;
  function social(value, hosts) { try { const url = new URL(value); return url.protocol === 'https:' && hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) ? url.href : null; } catch { return null; } }
  function apply() {
    const en = root.lang === 'en';
    content.forEach(({node, field, ar, en: english}) => {
      const value = settings[field + (en && !node.hasAttribute('data-setting-shared') ? '_en' : '')];
      if (typeof value === 'string' && value.trim()) node.textContent = value;
      else node.innerHTML = en ? english : ar;
    });
    const contactPhone = phone(settings.contact_phone) || defaults.contact_phone;
    const contactEmail = email(settings.contact_email) || defaults.contact_email;
    const whatsapp = (phone(settings.whatsapp_number) || defaults.whatsapp_number).replace(/^\+/, '');
    settings.whatsapp_number = whatsapp;
    document.querySelectorAll('a[href^="tel:"]').forEach(link => { link.href = 'tel:' + contactPhone; if (/[0-9]/.test(link.textContent)) link.textContent = contactPhone; });
    document.querySelectorAll('a[href^="mailto:"]').forEach(link => { link.href = 'mailto:' + contactEmail; if (link.textContent.includes('@')) link.textContent = contactEmail; });
    document.querySelectorAll('a[href^="https://wa.me/"]:not([data-store-whatsapp])').forEach(link => {
      const old = new URL(link.href); link.href = 'https://wa.me/' + whatsapp + old.search;
    });
    const container = document.querySelector('#studioSocials');
    if (container) {
      container.replaceChildren();
      const links = [['facebook_url','Facebook',['facebook.com','fb.com']],['instagram_url','Instagram',['instagram.com']],['behance_url','Behance',['behance.net']],['linkedin_url','LinkedIn',['linkedin.com']],['youtube_url','YouTube',['youtube.com','youtu.be']]];
      for (const [field, label, hosts] of links) {
        const url = social(settings[field], hosts);
        if (!url) continue;
        const link = document.createElement('a'); link.href = url; link.textContent = label; link.target = '_blank'; link.rel = 'noopener noreferrer'; container.append(link);
      }
      container.hidden = !container.children.length;
    }
    const accent = ['#ff5e52','#6434ee','#355cf6'].includes(settings.brand_accent) ? settings.brand_accent : defaults.brand_accent;
    root.style.setProperty('--brand-accent', accent);
    root.dataset.accent = accent === '#ff5e52' ? 'coral' : accent === '#355cf6' ? 'cobalt' : 'violet';
    document.dispatchEvent(new CustomEvent('safa:config', {detail: settings}));
  }
  apply();
  document.addEventListener('safa:language', apply);
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
  window.SafaConfigReady = fetch(base + 'site_settings?select=key,value&key=in.(' + supported.join(',') + ')', {headers: {apikey: key}, signal: controller.signal})
    .then(response => { if (!response.ok) throw Error('settings'); return response.json(); })
    .then(rows => {
      if (!Array.isArray(rows)) return false;
      for (const row of rows) if (supported.includes(row.key) && typeof row.value === 'string') settings[row.key] = row.value;
      apply();
      return true;
    })
    .catch(() => false).finally(() => clearTimeout(timeout));
})();
