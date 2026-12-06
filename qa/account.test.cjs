/* Account UI regression suite. SafaAuth and its database calls are isolated mocks.
 * No email, SMS, Facebook operation, network request or real account is used.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'account-ui.js'), 'utf8');
const accountHTML = fs.readFileSync(path.join(root, 'account/content.html'), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 12));
const plain = value => JSON.parse(JSON.stringify(value));
const userA = {id: '8b9870d1-7d32-49ec-9a49-f89322f66b11', email: 'a@example.invalid', user_metadata: {full_name: 'عميل أ', role: 'owner'}};
const userB = {id: '295e37d3-a96e-47ea-9a39-f89322f66b22', email: 'b@example.invalid', user_metadata: {full_name: 'عميل ب'}};
const profileA = {user_id: userA.id, full_name: 'اسم <img src=x onerror="window.bad=1">', email: userA.email, phone: '', contact_phone: '+970590000001', company: 'شركة أ', city: 'رام الله', website: 'https://example.invalid/a', auth_providers: ['email']};
const profileB = {...profileA, user_id: userB.id, full_name: 'عميل ب', email: userB.email, contact_phone: '+970590000002', company: 'شركة ب'};
const requestRows = [userA, userB].flatMap((user, userIndex) => Array.from({length: userIndex ? 2 : 13}, (_, i) => ({
  id: '13c7f249-c412-4d23-8e50-' + String(userIndex * 100 + i).padStart(12, '0'), customer_id: user.id,
  name: userIndex ? 'عميل ب' : 'عميل أ', created_at: '2026-12-06T12:00:00Z', status: i === 0 ? 'in_progress' : 'new',
  services: ['خدمة اختبار'], details: '<img src=x onerror="window.bad=1"> تفاصيل المشروع ' + i,
  order_items: [{title: (userIndex ? 'خدمة ب ' : 'خدمة أ ') + i, title_en: 'Service ' + i, quantity: 2, unit_price: 100, line_total: 200, currency: 'ILS', pricing_mode: 'from', billing_period: 'monthly'}],
  estimated_totals: [{currency: 'ILS', billing_period: 'monthly', total: 200, is_from: true, quote_count: 0}], estimated_total: 200, currency: 'ILS'
})));
const makeError = (code, message = 'PRIVATE_BACKEND_DETAIL') => Object.assign(new Error(message), {code});

function create(options = {}) {
  const calls = [], queries = [], pending = [];
  let ctx;
  const html = '<!doctype html><html lang="ar" dir="rtl"><body><a href="/account/" data-account-link><span data-account-label>تسجيل الدخول</span></a>' + (options.headerOnly ? '' : accountHTML) + '</body></html>';
  const dom = new JSDOM(html, {url: 'https://preview.example.invalid/account/', runScripts: 'outside-only', beforeParse(w) {
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.fetch = () => {throw Error('Unexpected live request');};
  }});
  const w = dom.window, d = w.document;
  const state = {loading: false, user: options.user || null, profile: options.profile || null, role: options.role || null,
    recovery: !!options.recovery, error: options.error || null,
    providers: {known: true, email: true, facebook: false, whatsapp: false, phone: false, signupEnabled: true, ...options.providers}};
  const emit = (values = {}, event = 'STATE') => {
    Object.assign(state, values);
    d.dispatchEvent(new w.CustomEvent('safa:auth', {detail: {event, ...state, providers: {...state.providers}}}));
  };
  const auth = {
    getState: () => ({...state, providers: {...state.providers}}),
    ready: Promise.resolve({...state}),
    sanitizeNext(value) {calls.push({method: 'sanitizeNext', value}); return '/account/';},
    consumeNext: () => '/account/',
    async signUp(fields) {calls.push({method: 'signUp', fields}); if (options.signupError) throw options.signupError; return {session: null};},
    async signIn(fields) {calls.push({method: 'signIn', fields}); if (options.signInError) throw options.signInError; emit({user: userA, profile: profileA, role: null}, 'SIGNED_IN'); return {session: {user: userA}};},
    async resetPassword(email) {calls.push({method: 'resetPassword', email}); return {sent: true};},
    async updateProfile(fields) {calls.push({method: 'updateProfile', fields}); const profile = {...state.profile, ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()]))}; emit({profile}, 'PROFILE'); return profile;},
    async updatePassword(password) {calls.push({method: 'updatePassword', password}); if (options.passwordError) throw options.passwordError; emit({recovery: false}, 'PASSWORD_UPDATED'); return state.user;},
    async signOut() {calls.push({method: 'signOut'}); emit({user: null, profile: null, role: null, recovery: false}, 'SIGNED_OUT');},
    async signInWithFacebook(values) {calls.push({method: 'signInWithFacebook', values}); if (!state.providers.facebook) throw makeError('facebook_disabled');},
    async linkFacebook(values) {calls.push({method: 'linkFacebook', values}); if (!state.providers.facebook) throw makeError('facebook_disabled');},
    async sendWhatsAppOtp(phone) {calls.push({method: 'sendWhatsAppOtp', phone}); if (!state.providers.whatsapp) throw makeError('whatsapp_disabled'); return {sent: true, phone: '+970590000001'};},
    async verifyWhatsAppOtp(values) {calls.push({method: 'verifyWhatsAppOtp', values}); emit({user: userA, profile: profileA}, 'SIGNED_IN'); return {session: {user: userA}};},
    client: {from(table) {
      const query = {table, filters: [], order: []};
      const builder = {
        select(fields) {query.fields = fields; return this;},
        eq(field, value) {query.filters.push([field, value]); return this;},
        order(field, values) {query.order.push([field, values]); return this;},
        range(from, to) {
          query.range = [from, to]; queries.push(query);
          const id = query.filters.find(([field]) => field === 'customer_id')?.[1];
          const data = requestRows.filter(row => row.customer_id === id).slice(from, to + 1);
          if (options.holdRequests) return new Promise(resolve => pending.push({query, resolve: () => resolve({data, error: null})}));
          return Promise.resolve({data, error: options.requestError || null});
        }
      };
      return builder;
    }}
  };
  w.SafaAuth = auth;
  ctx = {dom, w, d, calls, queries, pending, auth, state, emit, options};
  w.eval(source);
  return ctx;
}
const submit = (context, selector) => context.d.querySelector(selector).dispatchEvent(new context.w.Event('submit', {bubbles: true, cancelable: true}));
const input = (context, control, value) => {control.value = value; control.dispatchEvent(new context.w.Event('input', {bubbles: true}));};

(async () => {
  const guest = create(); await tick();
  assert.equal(guest.d.querySelector('#accountGuest').hidden, false);
  assert.equal(guest.d.querySelector('#accountMember').hidden, true);
  assert.match(guest.d.querySelector('[data-account-label]').textContent, /تسجيل الدخول/);
  assert.equal(guest.queries.length, 0, 'guest never queries customer requests');
  assert.equal(guest.d.querySelector('#facebookSignIn').disabled, true);
  assert.equal(guest.d.querySelector('#whatsappSignIn').disabled, true);
  guest.d.querySelector('#facebookSignIn').click(); guest.d.querySelector('#whatsappSignIn').click();
  assert.equal(guest.calls.some(call => /Facebook|WhatsApp/.test(call.method)), false, 'disabled providers do not invoke auth');
  guest.d.querySelector('#signupTab').click();
  assert.equal(guest.d.querySelector('#signupNameField').hidden, false);
  assert.equal(guest.d.querySelector('#signupNameField input').required, true);
  assert.equal(guest.d.querySelector('#accountPassword').autocomplete, 'new-password');
  const emailForm = guest.d.querySelector('#emailAuthForm');
  emailForm.elements.fullName.value = 'اسم الاختبار'; emailForm.elements.email.value = 'new@example.invalid'; emailForm.elements.password.value = 'Strong-password-123';
  submit(guest, '#emailAuthForm'); await tick();
  assert.deepEqual(plain(guest.calls.find(call => call.method === 'signUp').fields), {fullName: 'اسم الاختبار', email: 'new@example.invalid', password: 'Strong-password-123', next: '/account/'});
  assert.match(guest.d.querySelector('#accountFeedback').textContent, /تأكيد الحساب/);
  assert.equal(guest.d.querySelector('#accountMember').hidden, true, 'confirmation-required signup does not pretend a session exists');
  assert.equal(emailForm.elements.password.value, '', 'signup clears entered password');
  guest.d.querySelector('#loginTab').click();
  emailForm.elements.email.value = userA.email; emailForm.elements.password.value = 'Valid-password';
  guest.d.querySelector('#forgotPassword').click(); await tick();
  assert.equal(guest.calls.find(call => call.method === 'resetPassword').email, userA.email);
  assert.match(guest.d.querySelector('#accountFeedback').textContent, /إذا كان هناك حساب/);
  submit(guest, '#emailAuthForm'); await tick(); await tick();
  assert.equal(guest.d.querySelector('#accountMember').hidden, false);
  assert.match(guest.d.querySelector('[data-account-label]').textContent, /حسابي/);
  assert.equal(guest.d.querySelector('#ownerDashboard').hidden, true, 'editable user metadata cannot reveal staff entry');
  assert.equal(guest.d.querySelector('#memberGreeting img'), null, 'name is rendered as text');
  assert.equal(guest.d.querySelectorAll('.request-card').length, 10);
  assert.equal(guest.d.querySelector('#moreRequests').hidden, false);
  assert.deepEqual(guest.queries[0].filters, [['customer_id', userA.id]], 'requests explicitly filter authenticated UID');
  assert.deepEqual(guest.queries[0].range, [0, 10], 'fetches one extra row for pagination');
  assert.equal(guest.d.querySelectorAll('#customerRequests img').length, 0, 'request detail text is inert');
  assert.match(guest.d.querySelector('.request-total').textContent, /شهري/);
  guest.d.querySelector('#moreRequests').click(); await tick();
  assert.equal(guest.d.querySelectorAll('.request-card').length, 13);
  assert.deepEqual(guest.queries[1].range, [10, 20]);
  assert.equal(guest.d.querySelector('#moreRequests').hidden, true);
  for (const query of guest.queries) {
    assert.equal(query.table, 'service_requests');
    assert.deepEqual(query.filters, [['customer_id', userA.id]]);
  }
  guest.d.querySelector('[data-member-tab="profile"]').click();
  const profileForm = guest.d.querySelector('#customerProfileForm');
  assert.equal(profileForm.elements.contact_phone.value, profileA.contact_phone);
  assert.equal(profileForm.elements.company.value, profileA.company);
  input(guest, profileForm.elements.full_name, 'اسم معدل');
  input(guest, profileForm.elements.company, 'شركة جديدة');
  guest.emit({profile: {...profileA, full_name: 'قيمة تحديث خلفي'}}, 'PROFILE');
  assert.equal(profileForm.elements.full_name.value, 'اسم معدل', 'background profile event preserves unsaved fields for same user');
  submit(guest, '#customerProfileForm'); await tick();
  const saved = guest.calls.find(call => call.method === 'updateProfile');
  assert.deepEqual(Object.keys(saved.fields).sort(), ['city', 'company', 'contact_phone', 'full_name', 'website']);
  assert.equal(saved.fields.full_name, 'اسم معدل');
  assert.match(guest.d.querySelector('#accountFeedback').textContent, /لإدارة الصفا/);
  guest.emit({providers: {...guest.state.providers, facebook: true}});
  guest.d.querySelector('[data-member-tab="security"]').click();
  assert.equal(guest.d.querySelector('#linkFacebook').disabled, false);
  guest.d.querySelector('#linkFacebook').click(); await tick();
  assert.equal(guest.calls.filter(call => call.method === 'linkFacebook').length, 1);
  guest.emit({profile: {...guest.state.profile, auth_providers: ['email', 'facebook']}});
  assert.equal(guest.d.querySelector('#linkFacebook').disabled, true, 'already-linked provider cannot be linked twice');
  guest.d.querySelector('#accountSignOut').click(); await tick();
  assert.equal(guest.d.querySelector('#accountMember').hidden, true);
  assert.equal(guest.d.querySelector('#customerRequests').textContent, '');
  assert.equal(profileForm.elements.full_name.value, '');
  assert.match(guest.d.querySelector('[data-account-label]').textContent, /تسجيل الدخول/);
  guest.dom.window.close();

  for (const [code, expected] of [['invalid_credentials', /غير صحيحة/], ['email_not_confirmed', /تأكيد البريد/], ['over_email_send_rate_limit', /انتظر/]]) {
    const failed = create({signInError: makeError(code)}); await tick();
    const form = failed.d.querySelector('#emailAuthForm'); form.elements.email.value = userA.email; form.elements.password.value = 'Valid-password';
    submit(failed, '#emailAuthForm'); await tick();
    const feedback = failed.d.querySelector('#accountFeedback');
    assert.match(feedback.textContent, expected); assert.equal(feedback.getAttribute('role'), 'alert');
    assert.equal(feedback.textContent.includes('PRIVATE_BACKEND_DETAIL'), false);
    assert.equal(failed.d.querySelector('#emailAuthSubmit').disabled, false, 'failed action restores form controls');
    failed.dom.window.close();
  }

  const recovery = create({user: userA, profile: profileA, recovery: true}); await tick();
  assert.equal(recovery.d.querySelector('#passwordRecoveryForm').hidden, false);
  assert.equal(recovery.d.querySelector('#accountMember').hidden, true);
  recovery.d.querySelector('#passwordRecoveryForm').elements.password.value = 'Replacement-password-123';
  submit(recovery, '#passwordRecoveryForm'); await tick();
  assert.equal(recovery.calls.find(call => call.method === 'updatePassword').password, 'Replacement-password-123');
  assert.equal(recovery.d.querySelector('#passwordRecoveryForm').hidden, true);
  assert.equal(recovery.d.querySelector('#passwordRecoveryForm').elements.password.value, '');
  assert.equal(recovery.d.querySelector('#accountMember').hidden, false);
  recovery.dom.window.close();

  const whatsapp = create({providers: {facebook: true, whatsapp: true}}); await tick();
  whatsapp.d.querySelector('#whatsappSignIn').click();
  assert.equal(whatsapp.d.querySelector('#whatsappAuthForm').hidden, false);
  const whatsappForm = whatsapp.d.querySelector('#whatsappAuthForm'); whatsappForm.elements.phone.value = '+970590000001';
  whatsapp.d.querySelector('#sendWhatsAppCode').click(); await tick();
  assert.equal(whatsapp.d.querySelector('#whatsappVerifyFields').hidden, false);
  whatsappForm.elements.token.value = '123456'; submit(whatsapp, '#whatsappAuthForm'); await tick();
  assert.deepEqual(plain(whatsapp.calls.find(call => call.method === 'verifyWhatsAppOtp').values), {phone: '+970590000001', token: '123456'});
  assert.equal(whatsapp.d.querySelector('#accountMember').hidden, false);
  whatsapp.dom.window.close();

  const stale = create({user: userA, profile: profileA, holdRequests: true}); await tick();
  assert.equal(stale.pending.length, 1);
  stale.d.querySelector('#accountSignOut').click(); await tick();
  stale.pending[0].resolve(); await tick();
  assert.equal(stale.d.querySelector('#customerRequests').textContent, '', 'late request response cannot repopulate signed-out account');
  assert.equal(stale.d.querySelector('#customerProfileForm').elements.company.value, '');
  stale.dom.window.close();

  const switched = create({user: userA, profile: profileA, holdRequests: true}); await tick();
  switched.emit({user: userB, profile: null, role: null}, 'SIGNED_IN'); await tick();
  assert.equal(switched.d.querySelector('#customerProfileForm').elements.company.value, '', 'direct A-to-B switch clears former account contact data before B profile loads');
  assert.equal(switched.pending.length, 2, 'direct account switch starts B request fetch even if A request is pending');
  switched.pending[0].resolve(); await tick();
  assert.equal(switched.d.querySelectorAll('.request-card').length, 0, 'late A request cannot enter B account');
  switched.emit({profile: profileB}, 'PROFILE');
  switched.pending[1].resolve(); await tick();
  assert.equal(switched.d.querySelectorAll('.request-card').length, 2);
  assert.match(switched.d.querySelector('#customerRequests').textContent, /خدمة ب/);
  assert.equal(switched.d.querySelector('#customerProfileForm').elements.company.value, profileB.company);
  switched.dom.window.close();

  const header = create({headerOnly: true}); await tick();
  header.emit({user: userA, profile: profileA});
  assert.match(header.d.querySelector('[data-account-label]').textContent, /حسابي/);
  assert.equal(header.queries.length, 0, 'header-only pages do not read private requests');
  header.emit({user: null, profile: null});
  assert.match(header.d.querySelector('[data-account-label]').textContent, /تسجيل الدخول/);
  header.dom.window.close();
  console.log('PASS: account login/signup confirmation, mapped failures, profile edit/prefill, own-request pagination, provider guards/linking, recovery, WhatsApp UI, signout and cross-account stale-response isolation. No live requests.');
})().catch(error => {console.error(error); process.exitCode = 1;});
