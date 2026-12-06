/* AL SAFA customers. Load after experience.js, pro-tools.js and app.js.
 * All reads use the signed-in staff session and database row-level policies.
 * Customer content is rendered as text; account roles never come from profiles.
 */
(function () {
  'use strict';
  if (window.__safaCustomersInstalled) return;
  window.__safaCustomersInstalled = true;

  const PAGE_SIZE = 25;
  const REQUEST_PAGE_SIZE = 20;
  const CHAT_PAGE_SIZE = 50;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const PROFILE_FIELDS = 'user_id,full_name,email,phone,contact_phone,company,city,website,auth_providers,created_at,updated_at,last_sign_in_at';
  const REQUEST_FIELDS = 'id,name,phone,email,company,services,details,status,created_at,budget,deadline,attachment_path,customer_id,order_items,estimated_total,currency,estimated_totals';
  const providerNames = {email: 'البريد الإلكتروني', facebook: 'فيسبوك', phone: 'رقم الهاتف'};
  let customerDialog = null;
  let dialogSequence = 0;
  let badgeSequence = 0;
  let customerCount = null;

  const isStaff = () => !!token && !!user && canRequests();
  const active = run => run === epoch && isStaff();
  const billingName = value => value === 'monthly' ? 'شهرياً' : value === 'one_time' ? 'مرة واحدة' : 'دورية غير مسجّلة';
  const money = (value, currency) => {
    const number = Number(value);
    if (!Number.isFinite(number) || !['ILS', 'USD', 'SAR'].includes(currency)) return '—';
    return new Intl.NumberFormat('ar', {style: 'currency', currency, maximumFractionDigits: 2}).format(number);
  };
  const providerTags = values => (Array.isArray(values) && values.length ? values : []).slice(0, 16)
    .map(value => '<span class="customer-provider">' + esc(providerNames[value] || value) + '</span>').join('') || '<span class="muted">—</span>';
  const identity = profile => profile.full_name || profile.email || profile.contact_phone || profile.phone || 'حساب جديد';
  const safeSearch = value => String(value || '').normalize('NFKC').trim().slice(0, 100)
    .replace(/[%*(),\\"\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

  function closeCustomerDialog() {
    dialogSequence++;
    if (customerDialog?.open) customerDialog.close();
    customerDialog = null;
  }

  async function refreshCustomerBadge(run) {
    const badge = document.getElementById('customerNavCount');
    if (!badge || !active(run)) return;
    const sequence = ++badgeSequence;
    try {
      if (token && expiresAt && Date.now() > expiresAt - 60000) await refreshSession();
      if (!active(run)) return;
      const response = await fetch(SUPABASE_URL + '/rest/v1/customer_profiles?select=user_id&limit=1', {
        headers: {...headers(), Prefer: 'count=exact'}, cache: 'no-store'
      });
      const count = (response.headers.get('Content-Range') || '').split('/').pop();
      if (!response.ok || !/^\d+$/.test(count)) throw Error('Count unavailable');
      if (!active(run) || sequence !== badgeSequence) return;
      customerCount = {run, value: Number(count)};
      badge.textContent = new Intl.NumberFormat('ar').format(Number(count));
      badge.hidden = false;
      const metric = document.querySelector('[data-customer-total]');
      if (metric) metric.textContent = new Intl.NumberFormat('ar').format(Number(count));
    } catch {
      if (sequence === badgeSequence) badge.hidden = true;
    }
  }

  function customerOverviewCard(run) {
    if (!active(run) || page !== 'overview') return;
    const stats = document.querySelector('#content .stats');
    if (!stats || document.querySelector('.customer-overview-card')) return;
    const card = document.createElement('section');
    card.className = 'customer-overview-card';
    const count = customerCount?.run === run ? new Intl.NumberFormat('ar').format(customerCount.value) : '—';
    card.innerHTML = '<div class="customer-overview-number"><b data-customer-total>' + esc(count) + '</b><span>حساب مسجّل</span></div><div class="customer-overview-copy"><h2>اعرف عميلك قبل أن تبدأ.</h2><p>بيانات التواصل، الطلبات ومحادثات المساعد في ملف واحد.</p></div><button type="button" class="secondary" data-go="customers">افتح ملفات العملاء <span aria-hidden="true">←</span></button>';
    stats.after(card);
  }

  function customerTable(records) {
    return '<div class="table-wrap customer-table"><table><thead><tr><th>العميل</th><th>التواصل</th><th>الشركة</th><th>طريقة الدخول</th><th>تاريخ التسجيل</th><th>الملف</th></tr></thead><tbody>' + records.map(profile =>
      '<tr><td><div class="customer-cell"><span class="customer-avatar" aria-hidden="true">' + esc(identity(profile).trim().slice(0, 1)) + '</span><div><b>' + esc(identity(profile)) + '</b><small>' + esc(profile.city || '') + '</small></div></div></td>' +
      '<td class="customer-contact-cell" data-label="التواصل"><bdi>' + esc(profile.email || '—') + '</bdi><small><bdi>' + esc(profile.contact_phone || profile.phone || '') + '</bdi></small></td>' +
      '<td data-label="الشركة">' + esc(profile.company || '—') + '</td><td data-label="طريقة الدخول"><div class="customer-providers">' + providerTags(profile.auth_providers) + '</div></td>' +
      '<td class="date-cell" data-label="تاريخ التسجيل">' + esc(when(profile.created_at)) + '</td><td><button type="button" class="secondary" data-customer-open="' + esc(profile.user_id) + '" aria-label="فتح ملف ' + esc(identity(profile)) + '">عرض العميل</button></td></tr>'
    ).join('') + '</tbody></table></div>';
  }

  async function customersPage(run) {
    if (!active(run)) return;
    $('#content').innerHTML = '<section class="panel customers-intro"><div><p class="eyebrow">علاقاتك، في مكان واحد</p><h2>ملفات العملاء</h2><p class="muted">بيانات الحساب والتواصل، الطلبات وسجل المساعد لكل عميل مسجّل.</p></div><span class="customers-intro-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 21v-2a6 6 0 0 0-4-5.7"/></svg></span></section>' +
      '<form id="customerSearchForm" class="toolbar customer-toolbar"><input id="customerSearch" type="search" maxlength="100" placeholder="ابحث بالاسم، البريد، الهاتف أو الشركة…" aria-label="بحث العملاء"><select id="customerProvider" aria-label="طريقة تسجيل الدخول"><option value="">كل طرق الدخول</option><option value="email">البريد الإلكتروني</option><option value="facebook">فيسبوك</option><option value="phone">رقم الهاتف</option></select><button type="submit" class="secondary">بحث</button></form>' +
      '<div id="customerResults" aria-live="polite"></div><div class="customer-pager"><span id="customerRange" class="muted"></span><div class="actions"><button type="button" id="customerPrev" class="secondary" disabled>السابق</button><button type="button" id="customerNext" class="secondary" disabled>التالي</button></div></div>';
    let offset = 0;
    let requestSequence = 0;
    const results = $('#customerResults');
    const previous = $('#customerPrev');
    const next = $('#customerNext');
    const range = $('#customerRange');
    const draw = async () => {
      if (!active(run)) return;
      const sequence = ++requestSequence;
      previous.disabled = next.disabled = true;
      results.innerHTML = '<div class="loading">جارٍ تحميل العملاء…</div>';
      const params = new URLSearchParams({select: PROFILE_FIELDS, order: 'created_at.desc,user_id.asc', limit: String(PAGE_SIZE + 1), offset: String(offset)});
      const search = safeSearch($('#customerSearch').value);
      if (search) params.set('or', '(' + ['full_name', 'email', 'phone', 'contact_phone', 'company'].map(field => field + '.ilike.*' + search + '*').join(',') + ')');
      const provider = $('#customerProvider').value;
      if (Object.hasOwn(providerNames, provider)) params.set('auth_providers', 'cs.{' + provider + '}');
      try {
        const records = await api('/rest/v1/customer_profiles?' + params.toString());
        if (!active(run) || sequence !== requestSequence) return;
        if (!Array.isArray(records)) throw Error('تعذّر قراءة ملفات العملاء.');
        const visible = records.slice(0, PAGE_SIZE);
        results.innerHTML = visible.length ? customerTable(visible) : '<div class="panel empty"><h3>' + (search || provider ? 'لا توجد نتائج مطابقة' : 'هنا تبدأ حكاية عميلك القادم') + '</h3><p>' + (search || provider ? 'جرّب اسماً أو طريقة دخول أخرى.' : 'تظهر بيانات العملاء هنا عندما ينشئون حساباً في الموقع.') + '</p></div>';
        range.textContent = visible.length ? 'عرض ' + (offset + 1) + '–' + (offset + visible.length) : 'لا توجد نتائج';
        previous.disabled = offset === 0;
        next.disabled = records.length <= PAGE_SIZE;
        results.querySelectorAll('[data-customer-open]').forEach(button => {
          button.onclick = () => openCustomer(button.dataset.customerOpen);
        });
      } catch (error) {
        if (!active(run) || sequence !== requestSequence) return;
        results.innerHTML = '<div class="panel error">' + esc(error.message) + '</div>';
        range.textContent = '';
        previous.disabled = offset === 0;
      }
    };
    $('#customerSearchForm').onsubmit = event => {event.preventDefault(); offset = 0; draw();};
    $('#customerProvider').onchange = () => {offset = 0; draw();};
    previous.onclick = () => {offset = Math.max(0, offset - PAGE_SIZE); draw();};
    next.onclick = () => {offset += PAGE_SIZE; draw();};
    await draw();
  }

  function profileMarkup(profile) {
    const website = mediaURL(profile.website);
    const fields = [
      ['البريد المرتبط بالحساب', profile.email], ['هاتف تسجيل الدخول', profile.phone],
      ['هاتف التواصل', profile.contact_phone], ['الشركة', profile.company], ['المدينة', profile.city],
      ['تاريخ التسجيل', when(profile.created_at)], ['آخر دخول', profile.last_sign_in_at ? when(profile.last_sign_in_at) : '—'],
      ['آخر تحديث للملف', when(profile.updated_at)]
    ];
    return '<header class="customer-profile-head"><span class="customer-avatar" aria-hidden="true">' + esc(identity(profile).trim().slice(0, 1)) + '</span><div><p class="eyebrow">ملف العميل</p><h2>' + esc(identity(profile)) + '</h2><div class="customer-providers">' + providerTags(profile.auth_providers) + '</div></div></header>' +
      '<dl class="customer-profile-fields">' + fields.map(([label, value]) => '<div><dt>' + label + '</dt><dd><bdi>' + esc(value || '—') + '</bdi></dd></div>').join('') +
      '<div class="customer-website"><dt>الموقع الإلكتروني</dt><dd>' + (website ? '<a href="' + esc(website) + '" target="_blank" rel="noopener noreferrer"><bdi>' + esc(website) + '</bdi></a>' : '—') + '</dd></div></dl>';
  }

  async function openCustomer(id) {
    if (!isStaff() || !UUID.test(id || '')) return;
    closeCustomerDialog();
    const sequence = ++dialogSequence;
    const run = epoch;
    const {d, content} = proDialog('ملف العميل');
    customerDialog = d;
    d.classList.add('customer-dialog');
    const current = () => active(run) && d.open && sequence === dialogSequence;
    content.innerHTML = '<div class="loading">جارٍ تحميل ملف العميل…</div>';
    try {
      const profiles = await api('/rest/v1/customer_profiles?select=' + PROFILE_FIELDS + '&user_id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!current()) return;
      const profile = profiles?.[0];
      if (!profile) throw Error('ملف العميل غير متاح.');
      content.innerHTML = profileMarkup(profile) +
        '<section class="customer-section"><div class="section-head"><div><h3>طلبات العميل</h3><p class="muted">الخدمات والمبالغ المسجّلة عند إرسال كل طلب.</p></div></div><div id="customerRequestList"></div><div class="customer-pager"><span id="customerRequestRange" class="muted"></span><div class="actions"><button type="button" class="secondary" id="customerRequestPrev" disabled>السابق</button><button type="button" class="secondary" id="customerRequestNext" disabled>التالي</button></div></div></section>' +
        '<section class="customer-section"><div class="section-head"><div><h3>محادثات المساعد</h3><p class="muted">السجل الذي يشاركه العميل مع الصفا لمتابعة احتياجاته.</p></div></div><div id="customerChatList"></div><button type="button" class="secondary" id="customerChatOlder" hidden>عرض رسائل أقدم</button></section>';
      let requestOffset = 0, requestSequence = 0, chatOffset = 0, chatSequence = 0;
      const requestBox = content.querySelector('#customerRequestList');
      const requestPrev = content.querySelector('#customerRequestPrev');
      const requestNext = content.querySelector('#customerRequestNext');
      const requestRange = content.querySelector('#customerRequestRange');
      const chatBox = content.querySelector('#customerChatList');
      const older = content.querySelector('#customerChatOlder');
      const loadRequests = async () => {
        const request = ++requestSequence;
        requestPrev.disabled = requestNext.disabled = true;
        requestBox.innerHTML = '<div class="loading">جارٍ تحميل الطلبات…</div>';
        try {
          const records = await api('/rest/v1/service_requests?select=' + REQUEST_FIELDS + '&customer_id=eq.' + encodeURIComponent(id) + '&order=created_at.desc,id.desc&limit=' + (REQUEST_PAGE_SIZE + 1) + '&offset=' + requestOffset);
          if (!current() || request !== requestSequence) return;
          if (!Array.isArray(records)) throw Error('تعذّر قراءة الطلبات.');
          const visible = records.slice(0, REQUEST_PAGE_SIZE);
          requestBox.innerHTML = visible.length ? adminRequestTable(visible, true) : empty('لم يرسل هذا العميل طلبات من حسابه بعد.');
          requestRange.textContent = visible.length ? 'عرض ' + (requestOffset + 1) + '–' + (requestOffset + visible.length) : '';
          requestPrev.disabled = requestOffset === 0;
          requestNext.disabled = records.length <= REQUEST_PAGE_SIZE;
          requestBox.querySelectorAll('[data-view-request]').forEach(button => {
            button.onclick = event => {event.stopPropagation(); closeCustomerDialog(); adminOpenRequest(button.dataset.viewRequest);};
          });
        } catch (error) {
          if (current() && request === requestSequence) requestBox.innerHTML = '<div class="error">' + esc(error.message) + '</div>';
        }
      };
      const loadChat = async (append = false) => {
        const request = ++chatSequence;
        older.disabled = true;
        if (!append) chatBox.innerHTML = '<div class="loading">جارٍ تحميل المحادثات…</div>';
        try {
          const records = await api('/rest/v1/customer_chat_messages?select=id,conversation_id,role,content,created_at&customer_id=eq.' + encodeURIComponent(id) + '&order=created_at.desc,id.desc&limit=' + (CHAT_PAGE_SIZE + 1) + '&offset=' + chatOffset);
          if (!current() || request !== chatSequence) return;
          if (!Array.isArray(records)) throw Error('تعذّر قراءة المحادثات.');
          const visible = records.slice(0, CHAT_PAGE_SIZE).reverse();
          const markup = visible.map(message => '<article class="customer-chat-message ' + (message.role === 'assistant' ? 'from-assistant' : 'from-customer') + '"><header><b>' + (message.role === 'assistant' ? 'المساعد' : 'العميل') + '</b><time datetime="' + esc(message.created_at) + '">' + esc(when(message.created_at)) + '</time><small>محادثة ' + esc(String(message.conversation_id || '').slice(0, 8)) + '</small></header><p>' + esc(message.content) + '</p></article>').join('');
          if (append) chatBox.insertAdjacentHTML('afterbegin', markup);
          else chatBox.innerHTML = markup || empty('لا توجد محادثات محفوظة لهذا الحساب.');
          older.hidden = records.length <= CHAT_PAGE_SIZE;
          older.disabled = false;
          return true;
        } catch (error) {
          if (!current() || request !== chatSequence) return;
          if (!append) chatBox.innerHTML = '<div class="error">' + esc(error.message) + '</div>';
          else notice(error.message, true);
          older.disabled = false;
          return false;
        }
      };
      requestPrev.onclick = () => {requestOffset = Math.max(0, requestOffset - REQUEST_PAGE_SIZE); loadRequests();};
      requestNext.onclick = () => {requestOffset += REQUEST_PAGE_SIZE; loadRequests();};
      older.onclick = async () => {const priorOffset = chatOffset; chatOffset += CHAT_PAGE_SIZE; if (!(await loadChat(true))) chatOffset = priorOffset;};
      await Promise.allSettled([loadRequests(), loadChat()]);
    } catch (error) {
      if (current()) content.innerHTML = '<div class="error">' + esc(error.message) + '</div>';
    }
  }

  function requestTotalsMarkup(request) {
    const items = Array.isArray(request.order_items) ? request.order_items : [];
    const groups = Array.isArray(request.estimated_totals) ? request.estimated_totals : [];
    if (!items.length && !groups.length && request.estimated_total == null) return '';
    const rows = items.slice(0, 50).map(item => '<tr><td>' + esc(item.title || item.title_en || 'خدمة') + '</td><td>' + esc(item.quantity) + '</td><td>' + esc(billingName(item.billing_period)) + '</td><td>' + (item.pricing_mode === 'quote' || item.unit_price == null ? 'حسب العرض' : esc((item.pricing_mode === 'from' ? 'يبدأ من ' : '') + money(item.unit_price, item.currency))) + '</td><td>' + (item.line_total == null ? 'حسب العرض' : esc(money(item.line_total, item.currency))) + '</td></tr>').join('');
    const totals = groups.length ? groups.slice(0, 6).map(group => '<div><span>' + esc(billingName(group.billing_period)) + (group.is_from ? ' · يبدأ من' : '') + '</span><strong><bdi>' + esc(money(group.total, group.currency)) + '</bdi></strong>' + (Number(group.quote_count) > 0 ? '<small>تُضاف تكلفة ' + esc(group.quote_count) + ' خدمة بعد مراجعة تفاصيلها.</small>' : '') + '</div>').join('') :
      (request.estimated_total != null ? '<div><span>المجموع المسجّل</span><strong><bdi>' + esc(money(request.estimated_total, request.currency)) + '</bdi></strong></div>' : '');
    return '<section class="customer-order-prices"><h3>تفاصيل الأسعار عند الإرسال</h3>' + (rows ? '<div class="table-wrap"><table><thead><tr><th>الخدمة</th><th>الكمية</th><th>الفوترة</th><th>سعر الوحدة</th><th>المجموع</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
      '<div class="customer-order-totals">' + totals + '</div><p class="muted">الأسعار التي تبدأ من والخدمات حسب العرض تتحدد نهائياً بعد مراجعة المشروع. المبالغ الشهرية منفصلة عن المبالغ لمرة واحدة.</p></section>';
  }

  // Extend the existing request detail instead of creating a separate status editor.
  const originalOpenRequest = adminOpenRequest;
  adminOpenRequest = async function (id) {
    if (!isStaff()) return;
    const before = new Set(document.querySelectorAll('dialog'));
    originalOpenRequest(id);
    const dialog = [...document.querySelectorAll('dialog')].find(item => !before.has(item));
    if (!dialog) return;
    const run = epoch;
    let record = adminRequestRecords.get(id);
    if (!record) return;
    if (!Object.hasOwn(record, 'order_items')) {
      try {
        const records = await api('/rest/v1/service_requests?select=customer_id,order_items,estimated_total,currency,estimated_totals&id=eq.' + encodeURIComponent(id) + '&limit=1');
        if (!active(run) || !dialog.open) return;
        if (records?.[0]) record = {...record, ...records[0]};
      } catch {
        if (active(run) && dialog.open) {
          const warning = document.createElement('p'); warning.className = 'muted';
          warning.textContent = 'تعذّر تحميل تفاصيل الأسعار. بيانات الطلب الأساسية ظاهرة أعلاه.';
          dialog.querySelector('.request-update')?.before(warning);
        }
      }
    }
    if (!active(run) || !dialog.open) return;
    const markup = requestTotalsMarkup(record);
    if (markup) dialog.querySelector('.request-update')?.insertAdjacentHTML('beforebegin', markup);
    if (UUID.test(record.customer_id || '')) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'secondary customer-profile-link'; button.textContent = 'عرض ملف العميل ومحادثاته';
      button.onclick = () => {dialog.close(); openCustomer(record.customer_id);};
      dialog.querySelector('.request-contact')?.after(button);
    }
  };

  // Billing is editable alongside the existing price fields in the service editor.
  const originalEnhanceEditor = adminEnhanceEditor;
  adminEnhanceEditor = function (form, options) {
    originalEnhanceEditor(form, options);
    if (!options.isService) return;
    const label = document.createElement('label'); label.className = 'field';
    label.innerHTML = 'دورية الفوترة<select name="billing_period"><option value="one_time">مرة واحدة لكل طلب</option><option value="monthly">شهرياً</option></select><small>تظهر المبالغ الشهرية منفصلة عن الخدمات لمرة واحدة.</small>';
    form.querySelector('.service-product-fields .form-grid')?.append(label);
    form.elements.billing_period.value = options.item.billing_period === 'monthly' ? 'monthly' : 'one_time';
    const drawBilling = () => {
      const preview = form.querySelector('#serviceCardPreview');
      if (!preview) return;
      preview.querySelector('.customer-billing-preview')?.remove();
      const note = document.createElement('span'); note.className = 'customer-billing-preview';
      note.textContent = billingName(form.elements.billing_period.value);
      preview.lastElementChild?.append(note);
    };
    form.addEventListener('input', drawBilling); form.addEventListener('change', drawBilling); drawBilling();
  };
  const originalServiceFields = adminServiceFields;
  adminServiceFields = async function (form) {
    const values = await originalServiceFields(form);
    const billing = form.elements.billing_period?.value || 'one_time';
    if (!['one_time', 'monthly'].includes(billing)) throw Error('اختر دورية فوترة صحيحة.');
    return {...values, billing_period: billing};
  };
  const originalServiceCardMedia = adminServiceCardMedia;
  adminServiceCardMedia = function (item) {
    return originalServiceCardMedia(item) + '<p class="customer-service-billing">' + esc(billingName(item.billing_period || 'one_time')) + '</p>';
  };

  titles.customers = 'العملاء';
  descriptions.customers = 'بيانات العملاء وطلباتهم ومحادثاتهم مع المساعد.';
  const originalAllowed = allowed;
  allowed = function (target) {return target === 'customers' ? canRequests() : originalAllowed(target);};
  const originalProRender = proRender;
  proRender = async function (target, run) {
    if ((target === 'overview' || target === 'customers') && isStaff()) refreshCustomerBadge(run);
    if (target === 'customers') {await customersPage(run); return true;}
    const handled = await originalProRender(target, run);
    if (target === 'overview') customerOverviewCard(run);
    return handled;
  };
  const originalRender = render;
  render = function () {closeCustomerDialog(); return originalRender.apply(this, arguments);};

  const nav = document.createElement('button');
  nav.type = 'button'; nav.dataset.page = 'customers'; nav.hidden = true;
  nav.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 21v-2a6 6 0 0 0-4-5.7"/></svg><span>العملاء</span><small id="customerNavCount" class="customer-nav-count" hidden></small>';
  const requestsNav = document.querySelector('#nav [data-page="requests"]');
  if (requestsNav) requestsNav.after(nav); else $('#nav').append(nav);
  $('#logout').addEventListener('click', () => {
    closeCustomerDialog(); badgeSequence++; customerCount = null;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    const badge = document.getElementById('customerNavCount'); if (badge) {badge.textContent = ''; badge.hidden = true;}
  });
  syncNav();
})();
