(() => {
  'use strict';
  const panel = document.querySelector('#chatPanel');
  const triggers = [...document.querySelectorAll('#chatToggle, [data-assistant-open]')];
  if (!panel || !triggers.length || typeof createCompanyChat !== 'function') return;
  const input = panel.querySelector('#chatInput'), form = panel.querySelector('#chatForm');
  const log = panel.querySelector('#chatMessages'), status = panel.querySelector('#chatStatus'), close = panel.querySelector('#chatClose');
  const submit = form?.querySelector('[type="submit"], button');
  if (!input || !form || !log || !status || !close || !submit) return;

  const agent = createCompanyChat('agent_7701m8pxvj7aer6swh0cfev075t1');
  const tx = (ar, en) => document.documentElement.lang === 'en' ? en : ar;
  const currentUser = () => window.SafaAuth?.getState()?.user?.id || null;
  const node = (tag, className) => { const result = document.createElement(tag); result.className = className; return result; };
  const suggestions = node('div', 'chat-suggestions');
  const saveStatus = node('p', 'chat-save-status');
  let note = panel.querySelector('.chat-note');
  if (!note) { note = node('p', 'chat-note'); panel.append(note); }
  suggestions.setAttribute('role', 'group');
  saveStatus.setAttribute('role', 'status');
  saveStatus.setAttribute('aria-live', 'polite');
  saveStatus.hidden = true;
  form.before(suggestions);
  note.before(saveStatus);
  input.maxLength = 1200;
  log.setAttribute('aria-relevant', 'additions text');

  let owner = currentUser(), generation = 0, conversationId = null;
  let sending = false, activeTurn = null, returnFocus = triggers[0], saveFailed = false;
  let transcriptQueue = Promise.resolve();
  const writes = new Set();

  function uuid() {
    if (typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID();
    if (!window.crypto?.getRandomValues) throw Error('Secure identifiers are unavailable.');
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }

  function message(value, who) {
    const p = node('p', 'chat-message ' + who);
    p.textContent = value; p.dir = 'auto';
    log.append(p); log.scrollTop = log.scrollHeight;
    return p;
  }

  function publicContext() {
    try { return window.SafaStore?.getAssistantContext?.() || {catalog_loaded:false,services:[],cart:[],totals:null}; }
    catch { return {catalog_loaded:false,services:[],cart:[],totals:null}; }
  }

  function syncExpanded() {
    for (const trigger of triggers) {
      trigger.setAttribute('aria-controls', panel.id);
      trigger.setAttribute('aria-expanded', String(!panel.hidden));
    }
  }

  function renderSuggestions() {
    suggestions.replaceChildren();
    suggestions.setAttribute('aria-label', tx('أسئلة مقترحة عن الخدمات', 'Suggested service questions'));
    const context = publicContext();
    const values = [
      {label:tx('ساعدني أختار', 'Help me choose'), question:tx('ساعدني أختار الخدمات المناسبة لفكرة مشروعي.', 'Help me choose suitable services for my project.')}
    ];
    if (window.SafaStore) values.push({label:tx('اشرح مجموع سلّتي', 'Explain my bag total'), question:tx('اشرح مجموع الخدمات في سلّتي، مع فصل رسوم الشهر عن المرة الواحدة.', 'Explain my current bag total, separating monthly fees from one-time work.')});
    const catalog = context.catalog_loaded && Array.isArray(context.services) ? context.services : [];
    const selected = new Set((Array.isArray(context.cart) ? context.cart : []).map(item => item.id));
    const ordered = [...catalog.filter(item => selected.has(item.id)), ...catalog.filter(item => !selected.has(item.id))];
    const seen = new Set();
    for (const service of ordered) {
      if (!service || typeof service.id !== 'string' || seen.has(service.id)) continue;
      const title = document.documentElement.lang === 'en' ? service.title_en || service.title : service.title || service.title_en;
      if (typeof title !== 'string' || !title.trim()) continue;
      seen.add(service.id);
      values.push({label:title,serviceId:service.id,question:tx('اشرح لي خدمة «'+title+'» ونطاقها وسعر البداية المنشور.', 'Explain the scope and published starting price of “'+title+'”.')});
      if (seen.size === 3) break;
    }
    for (const value of values) {
      const button = node('button', 'chat-suggestion');
      button.type = 'button'; button.textContent = value.label; button.disabled = sending;
      if (value.serviceId) button.dataset.serviceId = value.serviceId;
      button.addEventListener('click', () => { input.value = value.question; form.requestSubmit(); });
      suggestions.append(button);
    }
  }

  function localize() {
    status.textContent = sending ? tx('جارٍ تحضير الرد…', 'Preparing your reply…') : window.SafaStore ? tx('اسأل عن الخدمات أو سلّتك', 'Ask about services or your bag') : tx('اسأل عن خدمات الصفا', 'Ask about AL SAFA services');
    close.setAttribute('aria-label', tx('إغلاق المساعد', 'Close assistant'));
    panel.setAttribute('aria-label', tx('مساعد الصفا', 'AL SAFA assistant'));
    const ar = owner
      ? 'تُرسل رسائلك إلى ElevenLabs للرد. تُحفظ رسائلك وردود المساعد في حسابك، ويستطيع فريق الصفا المخوّل الاطلاع عليها للمتابعة. تجنّب مشاركة معلومات حساسة.'
      : 'تُرسل رسائلك إلى ElevenLabs للرد. رسائل الزائر لا تُحفظ في حساب عميل لدى الصفا. تجنّب مشاركة معلومات حساسة.';
    const en = owner
      ? 'Your messages are sent to ElevenLabs. Your messages and AI replies are saved to your account and may be viewed by authorized AL SAFA staff for follow-up. Avoid sharing sensitive details.'
      : 'Your messages are sent to ElevenLabs. Guest messages are not saved to an AL SAFA customer account. Avoid sharing sensitive details.';
    // The site language switcher also manages this pre-existing node.
    note.dataset.ar = ar; note.dataset.en = en; note.textContent = tx(ar, en);
    saveStatus.hidden = !saveFailed;
    saveStatus.textContent = saveFailed ? tx('تعذر حفظ بعض الرسائل في حسابك. يبقى الرد ظاهراً هنا، وقد لا تظهر المحادثة كاملة في لوحة المتابعة.', 'Some messages could not be saved to your account. Your reply remains visible here, but the follow-up transcript may be incomplete.') : '';
    submit.disabled = sending;
    form.setAttribute('aria-busy', String(sending));
    renderSuggestions();
  }

  function syncIdentity(forceReset = false) {
    const next = currentUser();
    if (!forceReset && next === owner) { localize(); return; }
    const hadConversation = log.children.length > 0 || sending;
    generation++; owner = next; conversationId = null; activeTurn = null;
    sending = false; saveFailed = false;
    transcriptQueue = Promise.resolve();
    for (const controller of writes) controller.abort();
    writes.clear();
    agent.reset();
    log.replaceChildren(); input.value = '';
    if (hadConversation && !panel.hidden) message(tx('تغيّر الحساب، فبدأنا محادثة جديدة لحماية خصوصيتك.', 'Your account changed. A new conversation has started to keep your messages separate.'), 'notice');
    localize();
  }

  function isCurrent(turn) {
    if (currentUser() !== owner) syncIdentity();
    return turn.generation === generation && turn.userId === owner;
  }

  function tokenSubject(token) {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(window.atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).sub;
    } catch { return null; }
  }

  async function captureToken(turn) {
    const auth = window.SafaAuth;
    await auth?.ready;
    if (!isCurrent(turn) || !turn.userId) return null;
    if (!auth?.client || typeof auth.getAccessToken !== 'function') throw Error('Account storage is unavailable.');
    const token = await auth.getAccessToken();
    if (!isCurrent(turn)) return null;
    if (!token || tokenSubject(token) !== turn.userId) throw Error('The account session could not be confirmed.');
    return token;
  }

  async function saveMessage(turn, role, content) {
    if (!turn.userId || !isCurrent(turn)) return false;
    if (!turn.token) turn.token = captureToken(turn);
    const token = await turn.token;
    if (!token || !isCurrent(turn)) return false;
    if (!turn.conversationId) throw Error('A conversation reference could not be created.');
    const points = Array.from(content);
    for (let start = 0; start < points.length; start += 6000) {
      const chunk = points.slice(start, start + 6000).join('');
      if (!chunk.trim()) continue;
      if (!isCurrent(turn)) return false;
      const payload = {id:uuid(),conversation_id:turn.conversationId,role,content:chunk};
      const controller = new AbortController();
      writes.add(controller);
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const request = window.SafaAuth.client.from('customer_chat_messages').insert(payload);
        // Pin the initiating customer's JWT: the SDK must not pick up a later login.
        // Missing methods fail closed rather than sending an unbound write.
        if (typeof request.setHeader !== 'function' || typeof request.abortSignal !== 'function') throw Error('Session-bound storage is unavailable.');
        const {error} = await request.setHeader('Authorization', 'Bearer ' + token).abortSignal(controller.signal);
        if (error) throw error;
      } finally {
        clearTimeout(timeout); writes.delete(controller);
      }
    }
    return isCurrent(turn);
  }

  function saveWarning(turn) {
    if (!isCurrent(turn)) return;
    saveFailed = true; localize();
  }

  function queueMessage(turn, role, content, dependency) {
    const saved = transcriptQueue.then(async () => {
      if (dependency && !await dependency) return false;
      return saveMessage(turn, role, content);
    }).catch(() => { saveWarning(turn); return false; });
    // Preserve visible turn order even when an earlier database request is slow.
    transcriptQueue = saved.then(() => undefined);
    return saved;
  }

  function dismiss() {
    panel.hidden = true; syncExpanded();
    const target = returnFocus?.isConnected ? returnFocus : triggers[0];
    target?.focus();
  }

  function open(trigger) {
    if (!panel.hidden && trigger.id === 'chatToggle') return dismiss();
    returnFocus = trigger; panel.hidden = false; syncExpanded(); syncIdentity();
    if (!log.children.length) message(tx('أهلاً! احكِ لي عن فكرة مشروعك، أو اختر سؤالاً عن خدمات الصفا.', 'Hello! Tell me about your project, or choose a question about AL SAFA services.'), 'notice');
    input.focus();
  }

  triggers.forEach(trigger => trigger.addEventListener('click', () => open(trigger)));
  close.addEventListener('click', dismiss);
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); dismiss(); } });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    syncIdentity();
    const question = input.value.trim();
    if (!question || sending) return;
    if (question.length > 1200) { status.textContent = tx('اختصر سؤالك إلى 1200 حرف.', 'Keep your question within 1200 characters.'); return; }
    if (!conversationId) { try { conversationId = uuid(); } catch { /* The reply remains available if account storage cannot start. */ } }
    // Identity is captured before any asynchronous operation for this question.
    const turn = {generation,userId:owner,conversationId};
    activeTurn = turn; sending = true;
    message(question, 'user'); input.value = ''; localize();
    let userSaved = Promise.resolve(false);
    try {
      await window.SafaAuth?.ready;
      if (!isCurrent(turn)) return;
      if (turn.userId) {
        userSaved = queueMessage(turn, 'user', question);
      }
      const language = /[\u0600-\u06ff]/.test(question) ? 'ar' : 'en';
      const answer = await agent.ask(question, language, publicContext);
      if (!isCurrent(turn)) return;
      if (typeof answer !== 'string' || !answer.trim()) throw Error('The assistant returned no answer.');
      message(answer, 'assistant');
      // Save in order, without delaying or replacing the visible provider answer.
      if (turn.userId) void queueMessage(turn, 'assistant', answer, userSaved);
    } catch (error) {
      if (isCurrent(turn)) message(tx('لم يصل رد من المساعد الآن. حاول مجدداً، أو تصفّح الخدمات وتواصل معنا على واتساب.', 'The assistant did not return a reply. Please try again, or explore the services and contact us on WhatsApp.'), 'notice');
    } finally {
      if (activeTurn === turn && isCurrent(turn)) {
        sending = false; activeTurn = null; localize();
        if (!panel.hidden) input.focus();
      }
    }
  });

  document.addEventListener('safa:auth', event => syncIdentity(event.detail?.event === 'SIGNED_OUT'));
  document.addEventListener('safa:language', localize);
  document.addEventListener('safa:catalog', renderSuggestions);
  document.addEventListener('safa:cartchange', renderSuggestions);
  window.addEventListener('pagehide', () => { agent.reset(); for (const controller of writes) controller.abort(); });
  Promise.resolve(window.SafaAuth?.ready).then(() => syncIdentity()).catch(() => localize());
  syncExpanded(); localize();
})();
