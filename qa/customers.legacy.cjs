/* Isolated integration tests: no live requests, credentials or customer data. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '..');
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
const profiles = Array.from({length: 27}, (_, index) => ({
  user_id: 'b61d427c-1f75-491f-86df-' + String(index + 1).padStart(12, '0'),
  full_name: index === 0 ? 'عميل <img src=x onerror="window.bad=1">' : 'عميل ' + index,
  email: 'customer' + index + '@example.invalid', phone: '', contact_phone: '+970590000001',
  company: 'شركة <script>window.bad=1</script>', city: 'رام الله', website: 'https://example.invalid/',
  auth_providers: ['email', 'facebook'], created_at: '2026-12-06T18:00:00Z', updated_at: '2026-12-06T18:00:00Z', last_sign_in_at: '2026-12-06T19:00:00Z'
}));
const service = {id: '4c0fc60b-1f5f-4f4c-b992-34844df0decb', title: 'إدارة السوشيال', pricing_mode: 'fixed', price: 1200, currency: 'ILS', billing_period: 'monthly', is_active: true, personal_visible: true, category: 'marketing'};
// Distinct private markers avoid matching ordinary static Arabic UI/source copy.
const request = {id: 'f94fc60b-1f5f-4f4c-b992-34844df0decb', customer_id: profiles[0].user_id, name: 'عميل طلب معزول 491', phone: '+970590000001', services: ['هوية بصرية × 1', 'إدارة السوشيال × 1'], details: 'تفاصيل العميل المعزولة 491', status: 'new', created_at: '2026-12-06T19:00:00Z',
  order_items: [{service_id: service.id, title: 'إدارة السوشيال', quantity: 1, unit_price: 1200, line_total: 1200, currency: 'ILS', pricing_mode: 'fixed', billing_period: 'monthly'}, {service_id: 'a94fc60b-1f5f-4f4c-b992-34844df0decb', title: 'هوية بصرية', quantity: 1, unit_price: 800, line_total: 800, currency: 'ILS', pricing_mode: 'from', billing_period: 'one_time'}],
  estimated_totals: [{currency: 'ILS', billing_period: 'monthly', total: 1200, is_from: false, quote_count: 0}, {currency: 'ILS', billing_period: 'one_time', total: 800, is_from: true, quote_count: 0}], estimated_total: null, currency: null};
const chat = [{id: 'c94fc60b-1f5f-4f4c-b992-34844df0decb', conversation_id: 'd94fc60b-1f5f-4f4c-b992-34844df0decb', role: 'user', content: '<img src=x onerror="window.bad=1"> أحتاج حملة جديدة', created_at: '2026-12-06T19:00:00Z'}];

function create(role = 'owner', options = {}) {
  const calls = [], held = [];
  let html = fs.readFileSync(path.join(root, 'admin/index.html'), 'utf8');
  html = html.replace(/<script src="([^"?]+)(?:\?[^\"]*)?"><\/script>/g, (_, file) => '<script>' + fs.readFileSync(path.join(root, 'admin', file), 'utf8') + '</script>');
  if (!html.includes('__safaCustomersInstalled')) html = html.replace('</body>', '<script>' + fs.readFileSync(path.join(root, 'admin/customers.js'), 'utf8') + '</script></body>');
  const dom = new JSDOM(html, {url: 'https://preview.example.invalid/admin/', runScripts: 'dangerously', beforeParse(w) {
    w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
    w.HTMLDialogElement.prototype.showModal = function () {this.open = true;};
    w.HTMLDialogElement.prototype.close = function () {this.open = false; this.dispatchEvent(new w.Event('close'));};
    w.fetch = async (url, opts = {}) => {
      const u = new URL(url), method = opts.method || 'GET';
      calls.push({url: u, method, body: opts.body ? JSON.parse(opts.body) : null});
      let data = [], count = 1;
      if (u.pathname === '/auth/v1/token') data = {access_token: 'isolated-token', refresh_token: 'isolated-refresh', expires_in: 3600};
      else if (u.pathname === '/auth/v1/user') data = {id: '68d395aa-1e4f-4f2d-88e1-d471791705df', email: 'owner@example.invalid'};
      else if (u.pathname.endsWith('/user_roles')) data = role ? [{role}] : [];
      else if (u.pathname.endsWith('/customer_profiles')) {
        count = profiles.length;
        const id = u.searchParams.get('user_id')?.replace(/^eq\./, '');
        data = id ? profiles.filter(profile => profile.user_id === id) : profiles.slice(Number(u.searchParams.get('offset') || 0), Number(u.searchParams.get('offset') || 0) + Number(u.searchParams.get('limit') || 100));
        if (options.holdList && !id && u.searchParams.get('select') !== 'user_id') await new Promise(resolve => held.push(resolve));
      }
      else if (u.pathname.endsWith('/customer_chat_messages')) data = chat;
      else if (u.pathname.endsWith('/service_requests')) data = method === 'PATCH' ? [{...request, ...JSON.parse(opts.body)}] : [request];
      else if (u.pathname.endsWith('/services')) data = method === 'POST' ? [{id: service.id, ...JSON.parse(opts.body)}] : [service];
      return {ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data), headers: {get: key => key.toLowerCase() === 'content-range' ? '0-0/' + count : null}};
    };
  }});
  return {dom, w: dom.window, d: dom.window.document, calls, held};
}
async function login(context) {
  context.d.querySelector('#email').value = 'owner@example.invalid';
  context.d.querySelector('#password').value = 'isolated-password';
  context.d.querySelector('#loginForm').dispatchEvent(new context.w.Event('submit', {bubbles: true, cancelable: true}));
  await tick(); await tick();
}
function assertPrivateCustomerCleanup(context) {
  assert.equal(context.d.querySelector('dialog[open]'), null, 'logout leaves no customer, request or command dialog open');
  assert.equal(context.d.querySelector('dialog.pro-dialog'), null, 'sensitive detail dialogs are removed from the document');
  assert.equal(context.d.querySelector('.customer-dialog,.customer-chat-message,.customer-order-prices,[data-customer-open],[data-view-request]'), null, 'no hidden customer data or record actions remain');
  const command = context.d.querySelector('#studioCommandDialog');
  assert.ok(command, 'the permanent command shell is retained');
  assert.equal(command.open, false, 'the permanent command shell is closed');
  const surface = context.d.body.textContent + '\n' + context.d.body.innerHTML + '\n' +
    [...context.d.querySelectorAll('input,textarea,select')].map(control => control.value).join('\n');
  const privateValues = new Set([
    ...profiles.flatMap(profile => [profile.user_id, profile.full_name, profile.email, profile.contact_phone, profile.company, profile.city, profile.website]),
    request.id, request.name, request.phone, request.details,
    ...chat.flatMap(message => [message.id, message.conversation_id, message.content])
  ]);
  for (const value of privateValues) assert.equal(surface.includes(value), false, 'logout removes private customer value: ' + value);
  assert.equal(context.w.eval('adminRequestRecords.size'), 0, 'logout clears cached customer requests');
  assert.equal(context.w.eval('token'), '', 'logout clears the access token');
  assert.equal(context.w.eval('refreshToken'), '', 'logout clears the refresh token');
}

(async () => {
  const owner = create();
  assert.equal(owner.calls.length, 0, 'no customer data read before sign-in');
  assert.equal(owner.d.querySelector('[data-page="customers"]').hidden, true);
  await login(owner);
  assert.equal(owner.d.querySelector('[data-page="customers"]').hidden, false);
  assert.equal(owner.d.querySelector('#customerNavCount').hidden, false, 'badge reads real count with user_id');
  assert.ok(owner.d.querySelector('.customer-overview-card [data-go="customers"]'), 'overview links to full customer records');
  assert.equal(owner.d.querySelector('[data-customer-total]').textContent, new Intl.NumberFormat('ar').format(27));
  owner.d.querySelector('[data-page="customers"]').click(); await tick();
  assert.equal(owner.d.querySelectorAll('[data-customer-open]').length, 25);
  assert.equal(owner.d.querySelector('#customerNext').disabled, false);
  assert.equal(owner.d.querySelectorAll('#customerResults img,#customerResults script').length, 0, 'profile values are inert text');
  assert.equal(owner.w.bad, undefined);
  owner.d.querySelector('#customerNext').click(); await tick();
  assert.equal(owner.d.querySelectorAll('[data-customer-open]').length, 2, 'second page is reachable');
  assert.equal(owner.d.querySelector('#customerPrev').disabled, false);
  owner.d.querySelector('#customerPrev').click(); await tick();
  owner.d.querySelector('#customerSearch').value = 'customer,(phone.eq.1)*%';
  owner.d.querySelector('#customerSearchForm').dispatchEvent(new owner.w.Event('submit', {bubbles: true, cancelable: true})); await tick();
  const searchCall = owner.calls.filter(call => call.url.pathname.endsWith('/customer_profiles') && call.url.searchParams.has('or')).at(-1);
  const query = searchCall.url.searchParams.get('or');
  assert.equal((query.match(/ilike/g) || []).length, 5, 'search keeps the five intended filters');
  assert.equal(query.includes('customer,('), false, 'search syntax cannot add an OR clause');
  owner.d.querySelector('[data-customer-open]').click(); await tick(); await tick();
  assert.match(owner.d.querySelector('.customer-dialog').textContent, /هاتف التواصل/);
  assert.match(owner.d.querySelector('.customer-dialog').textContent, /أحتاج حملة جديدة/);
  assert.equal(owner.d.querySelectorAll('.customer-dialog img,.customer-dialog script').length, 0, 'chat and profile text remain inert');
  for (const call of owner.calls.filter(call => call.url.pathname.endsWith('/customer_chat_messages'))) assert.equal(call.url.searchParams.get('customer_id'), 'eq.' + profiles[0].user_id, 'history is scoped to selected customer');
  owner.d.querySelector('.customer-dialog [data-view-request]').click(); await tick();
  assert.equal(owner.d.querySelector('.customer-dialog'), null, 'request opens after customer dialog closes');
  assert.match(owner.d.querySelector('.customer-order-prices').textContent, /شهرياً/);
  assert.match(owner.d.querySelector('.customer-order-prices').textContent, /مرة واحدة/);
  assert.equal(owner.d.querySelectorAll('.customer-order-totals>div').length, 2, 'monthly and once totals remain separate');
  owner.d.querySelector('.customer-profile-link').click(); await tick(); await tick();
  assert.ok(owner.d.querySelector('.customer-dialog'), 'request links back to customer profile');
  owner.d.querySelector('.customer-dialog .section-head button').click();
  owner.d.querySelector('[data-page="services"]').click(); await tick();
  owner.d.querySelector('[data-edit]').click();
  const form = owner.d.querySelector('#itemForm');
  assert.equal(form.elements.billing_period.value, 'monthly', 'billing period is editable and keeps saved value');
  assert.equal((await owner.w.adminServiceFields(form)).billing_period, 'monthly');
  form.elements.billing_period.value = 'one_time';
  assert.equal((await owner.w.adminServiceFields(form)).billing_period, 'one_time');
  owner.d.querySelector('[data-page="customers"]').click(); await tick();
  owner.d.querySelector('[data-customer-open]').click(); await tick();
  assert.ok(owner.d.querySelector('dialog.customer-dialog[open]'), 'logout is exercised while a private customer dialog is open');
  assert.match(owner.d.querySelector('dialog.customer-dialog[open]').textContent, /أحتاج حملة جديدة/, 'sensitive chat content is present before logout');
  owner.d.querySelector('#logout').click(); await tick();
  assertPrivateCustomerCleanup(owner);
  assert.equal(owner.d.querySelector('#content').textContent, '', 'logout clears customer page');
  assert.equal(owner.d.querySelector('#customerNavCount').textContent, '', 'logout clears badge');
  owner.dom.window.close();

  const editor = create('editor'); await login(editor);
  assert.equal(editor.d.querySelector('[data-page="customers"]').hidden, true);
  await editor.w.goPage('customers');
  assert.equal(editor.calls.some(call => /customer_profiles|customer_chat_messages|service_requests/.test(call.url.pathname)), false, 'editor cannot trigger customer or request reads');
  editor.dom.window.close();

  const client = create('client'); await login(client);
  assert.equal(client.d.querySelector('#appView').hidden, true, 'customer role does not grant dashboard access');
  assert.equal(client.calls.some(call => /customer_profiles|customer_chat_messages/.test(call.url.pathname)), false);
  client.dom.window.close();

  const pending = create('support', {holdList: true}); await login(pending);
  pending.d.querySelector('[data-page="customers"]').click(); await tick();
  assert.equal(pending.held.length, 1);
  pending.d.querySelector('#logout').click(); await tick();
  pending.held[0](); await tick();
  assert.equal(pending.d.querySelector('#content').textContent, '', 'late customer response cannot repopulate signed-out UI');
  assertPrivateCustomerCleanup(pending);
  pending.dom.window.close();
  console.log('PASS: customer staff gates, pagination/search, inert profile/chat content, request relationship and separated totals, editable billing, logout cleanup and late-response protection. No live writes.');
})().catch(error => {console.error(error); process.exitCode = 1;});
