/* CMS and language integration regressions. Every request is mocked. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.JSDOM_PATH || 'jsdom');
const config = fs.readFileSync(path.join(__dirname, '../public-config.js'), 'utf8');
const storefront = fs.readFileSync(path.join(__dirname, '../storefront.js'), 'utf8');
const markup = `<!doctype html><html lang="ar" dir="rtl"><body>
  <header class="header-inner">
    <nav id="mainNav" aria-label="التنقل الرئيسي" data-aria-en="Main navigation"><a href="#services" data-en="Services">الخدمات</a></nav>
    <button class="menu-button" aria-expanded="false" aria-controls="mainNav" aria-label="القائمة"></button>
    <button data-language-toggle>EN</button><button data-cart-open></button>
  </header>
  <h1 id="heroTitle" data-setting="hero_title"><span data-en="Your identity.">هويتك.</span><span class="second" data-en="Your presence.">حضورك <em data-en="Unmistakable">المميز</em>.</span></h1>
  <p id="description" data-setting="hero_description" data-en="Design and development.">تصميم <strong>وتطوير</strong>.</p>
  <p id="about" data-setting="about_text" data-en="I’m Safa.">أنا صفا.</p>
  <input id="search" placeholder="ابحث هنا" data-placeholder-en="Search here" aria-label="ابحث عن خدمة" data-aria-en="Search services">
  <a id="nested" data-en="Meet &lt;strong&gt;Safa&lt;/strong&gt;">تعرّف على <strong data-en="Safa">صفا</strong></a>
  <div id="studioSocials"></div>
</body></html>`;
function setup({preferred = 'ar'} = {}) {
  const dom = new JSDOM(markup, {url: 'https://preview.example.test/', runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window;
  w.matchMedia = () => ({matches: false});
  w.localStorage.setItem('safa-language', preferred);
  let resolve, reject;
  const requested = new Promise((yes, no) => { resolve = yes; reject = no; });
  let requests = 0;
  w.fetch = (url, options = {}) => {
    requests++;
    assert.match(url, /site_settings\?select=key,value/);
    assert.ok(!options.method || options.method === 'GET');
    return requested;
  };
  return {
    w,
    document: w.document,
    startConfig: () => w.eval(config),
    startLanguage: () => w.eval(storefront),
    resolve: async rows => { resolve({ok: true, json: async () => rows}); await settle(); },
    reject: async () => { reject(new Error('offline')); await settle(); },
    requests: () => requests,
    close: () => w.close()
  };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const row = (key, value) => ({key, value});
const text = (h, selector) => h.document.querySelector(selector).textContent;

test('Arabic CMS loaded before language initialization keeps English defaults and returns to CMS Arabic', async t => {
  const h = setup({preferred: 'en'}); t.after(h.close);
  h.startConfig();
  await h.resolve([row('hero_title', 'هويتك من الصفا\nوحضورك بطريقتك'), row('hero_description', 'نبذة عربية مخصصة')]);
  assert.equal(text(h, '#heroTitle'), 'هويتك من الصفا\nوحضورك بطريقتك');
  h.startLanguage();
  assert.equal(text(h, '#heroTitle'), 'Your identity.Your presence.');
  assert.equal(h.document.querySelectorAll('#heroTitle > span').length, 2);
  assert.equal(text(h, '#description'), 'Design and development.');
  h.w.SafaLanguage.set('ar');
  assert.equal(text(h, '#heroTitle'), 'هويتك من الصفا\nوحضورك بطريقتك');
  assert.equal(text(h, '#description'), 'نبذة عربية مخصصة');
  assert.equal(h.requests(), 1);
});

test('Late Arabic CMS responses preserve the selected English locale through repeated switches', async t => {
  const h = setup(); t.after(h.close);
  h.startConfig(); h.startLanguage(); h.w.SafaLanguage.set('en');
  await h.resolve([row('hero_title', 'عنوان من لوحة التحكم'), row('about_text', 'نبذة من لوحة التحكم')]);
  assert.equal(text(h, '#heroTitle'), 'Your identity.Your presence.');
  assert.equal(text(h, '#about'), 'I’m Safa.');
  for (let i = 0; i < 3; i++) {
    h.w.SafaLanguage.set('ar');
    assert.equal(text(h, '#heroTitle'), 'عنوان من لوحة التحكم');
    assert.equal(text(h, '#about'), 'نبذة من لوحة التحكم');
    h.w.SafaLanguage.set('en');
    assert.equal(text(h, '#heroTitle'), 'Your identity.Your presence.');
    assert.equal(text(h, '#about'), 'I’m Safa.');
  }
  assert.equal(h.requests(), 1, 'Switching locales must not refetch the settings');
});

test('Bilingual CMS overrides render multiline text without interpreting HTML', async t => {
  const h = setup(); t.after(h.close);
  h.startConfig(); h.startLanguage();
  const arabic = 'عنوان عربي\n<img src=x onerror="window.bad=1">';
  const english = 'Safa\n<script>window.bad=1</script>';
  await h.resolve([row('hero_title', arabic), row('hero_title_en', english), row('hero_description_en', 'A personal introduction.')]);
  assert.equal(text(h, '#heroTitle'), arabic);
  assert.equal(h.document.querySelector('#heroTitle img'), null);
  h.w.SafaLanguage.set('en');
  assert.equal(text(h, '#heroTitle'), english);
  assert.equal(text(h, '#description'), 'A personal introduction.');
  assert.equal(h.document.querySelector('#heroTitle script'), null);
  assert.equal(h.w.bad, undefined);
  h.w.SafaLanguage.set('ar');
  assert.equal(text(h, '#description'), 'تصميم وتطوير.');
  assert.ok(h.document.querySelector('#description strong'));
});

test('Empty overrides and either script order retain authored fallback markup', async t => {
  const h = setup({preferred: 'en'}); t.after(h.close);
  h.startLanguage(); h.startConfig();
  await h.resolve([row('hero_title', ' '), row('hero_title_en', ''), row('about_text_en', null)]);
  assert.equal(text(h, '#heroTitle'), 'Your identity.Your presence.');
  assert.equal(text(h, '#description'), 'Design and development.');
  h.w.SafaLanguage.set('ar');
  assert.equal(text(h, '#heroTitle'), 'هويتك.حضورك المميز.');
  assert.ok(h.document.querySelector('#heroTitle em'));
  assert.ok(h.document.querySelector('#description strong'));
  assert.equal(text(h, '#nested'), 'تعرّف على صفا');
  h.w.SafaLanguage.set('en');
  assert.equal(text(h, '#nested'), 'Meet Safa');
  assert.ok(h.document.querySelector('#nested strong'));
});

test('Settings network failure leaves both default locales available', async t => {
  const h = setup(); t.after(h.close);
  h.startConfig(); h.startLanguage();
  await h.reject();
  assert.equal(text(h, '#heroTitle'), 'هويتك.حضورك المميز.');
  h.w.SafaLanguage.set('en');
  assert.equal(text(h, '#heroTitle'), 'Your identity.Your presence.');
  assert.equal(text(h, '#description'), 'Design and development.');
});

test('Language changes update navigation and form labels, menu state and document direction', async t => {
  const h = setup(); t.after(h.close);
  h.startConfig(); h.startLanguage(); await h.resolve([]);
  const menu = h.document.querySelector('.menu-button');
  const nav = h.document.querySelector('#mainNav');
  const search = h.document.querySelector('#search');
  assert.equal(menu.getAttribute('aria-label'), 'فتح القائمة');
  menu.click(); assert.equal(menu.getAttribute('aria-expanded'), 'true');
  h.w.SafaLanguage.set('en');
  assert.equal(menu.getAttribute('aria-label'), 'Close menu');
  assert.equal(nav.getAttribute('aria-label'), 'Main navigation');
  assert.equal(search.getAttribute('aria-label'), 'Search services');
  assert.equal(search.placeholder, 'Search here');
  assert.equal(h.document.documentElement.dir, 'ltr');
  assert.equal(h.document.querySelector('[data-cart-open]').getAttribute('aria-label'), 'Open your service bag');
  h.document.dispatchEvent(new h.w.KeyboardEvent('keydown', {key: 'Escape'}));
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  assert.equal(menu.getAttribute('aria-label'), 'Open menu');
  assert.equal(h.document.activeElement, menu);
  assert.equal(nav.classList.contains('is-open'), false);
  h.w.SafaLanguage.set('ar');
  assert.equal(menu.getAttribute('aria-label'), 'فتح القائمة');
  assert.equal(nav.getAttribute('aria-label'), 'التنقل الرئيسي');
  assert.equal(search.getAttribute('aria-label'), 'ابحث عن خدمة');
  assert.equal(search.placeholder, 'ابحث هنا');
  assert.equal(h.document.documentElement.dir, 'rtl');
  assert.equal(h.w.localStorage.getItem('safa-language'), 'ar');
});
