(() => {
  'use strict';
  const panel = document.querySelector('#chatPanel'), toggle = document.querySelector('#chatToggle');
  if (!panel || !toggle || typeof createCompanyChat !== 'function') return;
  const input = document.querySelector('#chatInput'), form = document.querySelector('#chatForm'), log = document.querySelector('#chatMessages'), status = document.querySelector('#chatStatus'), close = document.querySelector('#chatClose');
  const agent = createCompanyChat('agent_7701m8pxvj7aer6swh0cfev075t1');
  const tx = (ar, en) => document.documentElement.lang === 'en' ? en : ar;
  let sending = false;
  function message(value, who) { const p = document.createElement('p'); p.className = 'chat-message ' + who; p.textContent = value; p.dir = 'auto'; log.append(p); log.scrollTop = log.scrollHeight; }
  function dismiss() { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
  function localize() { status.textContent = sending ? tx('جارٍ تحضير الرد…','Preparing your reply…') : tx('اسأل عن خدماتنا وطريقة الطلب','Ask about our services and ordering'); close.setAttribute('aria-label', tx('إغلاق المساعد','Close assistant')); }
  toggle.addEventListener('click', () => {
    if (!panel.hidden) return dismiss();
    panel.hidden = false; toggle.setAttribute('aria-expanded','true');
    if (!log.children.length) message(tx('أهلًا! احكي لي عن فكرة مشروعك، أو اسألني عن خدمات الصفا.','Hello! Tell me about your project, or ask about AL SAFA services.'),'assistant');
    input.focus();
  });
  close.addEventListener('click', dismiss);
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); dismiss(); } });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || sending) return;
    message(question,'user'); input.value = ''; sending = true; form.querySelector('button').disabled = true; localize();
    try { const language = /[\u0600-\u06ff]/.test(question) ? 'ar' : 'en'; message(await agent.ask(question, language),'assistant'); }
    catch { message(tx('المساعد غير متاح حاليًا. تقدر تتصفّح الخدمات أو تتواصل معنا على واتساب.','The assistant is unavailable right now. Please explore the services or contact us on WhatsApp.'),'assistant'); }
    finally { sending = false; form.querySelector('button').disabled = false; localize(); input.focus(); }
  });
  document.addEventListener('safa:language', localize); localize();
})();
