/* AL SAFA workspace presentation. Navigation uses the existing permission gate. */
(() => {
  'use strict';
  if (window.SafaStudioUI || typeof render !== 'function' || typeof allowed !== 'function') return;
  const app = document.querySelector('#appView');
  const content = document.querySelector('#content');
  const nav = document.querySelector('#nav');
  const top = document.querySelector('.top');
  if (!app || !content || !nav || !top) return;

  const LOGO = '/assets/alsafa-logo-original.jpg';
  const paths = {
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    overview:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    requests:'<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
    customers:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 4v2"/>',
    services:'<path d="M3 8h18v12H3zM8 8V4h8v4M3 13h18M10 13v3h4v-3"/>',
    portfolio:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1"/><path d="m3 17 6-5 4 4 3-3 5 5"/>',
    blog:'<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>',
    media:'<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 7V3h14v14h-4m-14 0 5-5 4 4 3-3 2 2"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    arrow:'<path d="M19 12H5m6-6-6 6 6 6"/>',
    globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a17 17 0 0 1 0 18 17 17 0 0 1 0-18"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    alert:'<path d="m12 3 10 18H2zM12 9v5m0 3v.1"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    refresh:'<path d="M20 7v5h-5M4 17v-5h5m-4-5a8 8 0 0 1 14-2l1 2M4 17l1 2a8 8 0 0 0 14-2"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'
  };
  const aliases = {
    overview:'home dashboard الرئيسية البداية',requests:'orders leads requests طلبات العملاء الجديد متابعة',
    customers:'customers clients accounts contacts العملاء الحسابات المحادثات',services:'services shop store prices التسعير المتجر الخدمات الاسعار',
    portfolio:'work projects portfolio معرض الاعمال المشاريع',blog:'blog articles المقالات المدونة',
    announcements:'offers announcements العروض الاعلانات',media:'media images videos library مكتبة الصور فيديو',
    settings:'settings pages content النصوص محتوى الصفحات',social:'social contact whatsapp facebook التواصل واتساب فيسبوك',
    brand:'brand colors logo الهوية الالوان الشعار',users:'users roles permissions صلاحيات المستخدمين',analytics:'analytics statistics الاحصائيات',
    invoices:'invoices billing الفواتير المحاسبة',billing:'invoices billing الفواتير المحاسبة'
  };
  const svg = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.settings)+'</svg>';
  const escapeText = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalizeSearch = value => String(value||'').toLocaleLowerCase().normalize('NFKC').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').trim();
  const isVisible = () => !app.hidden;
  let busy = false;
  let renderId = 0;
  let lastView = null;
  let queued = false;
  let commandItems = [];
  let commandIndex = 0;
  let returnFocus = null;
  let mobileKey = '';

  document.body.classList.add('studio-workspace');
  content.setAttribute('aria-label','محتوى القسم');
  const pageHeading = document.querySelector('#pageTitle');
  pageHeading.tabIndex = -1;

  function exactLogos(root=document) {
    root.querySelectorAll('.brand-mark').forEach(holder=>{
      if (holder.querySelector('img.studio-original-logo')) return;
      const image = document.createElement('img');
      image.className = 'studio-original-logo';
      image.src = LOGO;
      image.alt = 'الصفا للدعاية والإعلان';
      image.width = 120; image.height = 120;
      holder.replaceChildren(image);
      holder.classList.add('studio-logo-frame');
    });
  }
  exactLogos();

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'studio-command-trigger';
  trigger.id = 'studioCommandTrigger';
  trigger.setAttribute('aria-label','البحث والانتقال السريع، Control K');
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML = svg('search')+'<span>ابحث أو انتقل إلى…</span><kbd dir="ltr">Ctrl K</kbd>';
  top.querySelector('.top-actions').prepend(trigger);

  const meta = document.createElement('div');
  meta.className = 'studio-meta-row';
  meta.innerHTML = '<span id="studioViewStatus" class="studio-view-status" role="status"><i aria-hidden="true"></i><span>مساحة عملك جاهزة</span></span><span id="studioToday" class="studio-today"></span>';
  top.after(meta);
  const status = meta.querySelector('#studioViewStatus');
  const date = meta.querySelector('#studioToday');
  const refresh = document.querySelector('#refreshPage');
  refresh.innerHTML = svg('refresh');
  refresh.setAttribute('aria-label','تحديث بيانات القسم الحالي');

  const navEmpty = document.createElement('p');
  navEmpty.className = 'studio-nav-empty';
  navEmpty.textContent = 'لا يوجد قسم بهذا الاسم.';
  navEmpty.hidden = true;
  nav.after(navEmpty);

  const dock = document.createElement('nav');
  dock.className = 'studio-mobile-dock';
  dock.setAttribute('aria-label','تنقل سريع');
  dock.hidden = true;
  document.body.append(dock);

  const dialog = document.createElement('dialog');
  dialog.className = 'studio-command-dialog';
  dialog.id = 'studioCommandDialog';
  dialog.setAttribute('aria-labelledby','studioCommandTitle');
  dialog.innerHTML = '<header><div><p class="eyebrow">مساحة الصفا</p><h2 id="studioCommandTitle">إلى أين ننتقل؟</h2></div><button class="studio-command-close" type="button" aria-label="إغلاق البحث">'+svg('close')+'</button></header><div class="studio-command-input">'+svg('search')+'<input type="search" id="studioCommandSearch" autocomplete="off" placeholder="ابحث عن قسم أو إجراء…" aria-label="البحث في الأقسام والإجراءات" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="studioCommandList"></div><div id="studioCommandList" class="studio-command-list" role="listbox" aria-label="نتائج البحث"></div><footer><span><kbd>↑</kbd><kbd>↓</kbd> للتنقل</span><span><kbd>Enter</kbd> للفتح</span><span><kbd>Esc</kbd> للإغلاق</span></footer>';
  document.body.append(dialog);
  const commandSearch = dialog.querySelector('input');
  const commandList = dialog.querySelector('.studio-command-list');

  function routes() {
    if (!isVisible()) return [];
    return [...nav.querySelectorAll('[data-page]')].filter(button=>allowed(button.dataset.page)).map(button=>({
      page:button.dataset.page,
      label:titles[button.dataset.page] || button.querySelector('span')?.textContent || button.textContent,
      hint:descriptions[button.dataset.page] || 'افتح هذا القسم في مساحة العمل',
      icon:button.dataset.page
    }));
  }
  async function navigate(target,add=false,filter=null) {
    if (!isVisible() || !allowed(target)) return;
    await goPage(target,add);
    if (page !== target || !isVisible()) return;
    if (filter && target === 'requests') {
      const select = content.querySelector('#requestStatus');
      if (select) { select.value=filter; select.dispatchEvent(new Event('change',{bubbles:true})); }
    }
    if (!add) pageHeading.focus({preventScroll:true});
  }
  function commands() {
    const entries = routes().map(route=>({...route,id:'page-'+route.page,group:'الأقسام',add:false}));
    const quick = [
      {page:'services',label:'إضافة خدمة جديدة',hint:'السعر، الصورة ومدة التنفيذ'},
      {page:'portfolio',label:'إضافة عمل جديد',hint:'اعرض مشروعاً في معرض أعمالك'},
      {page:'blog',label:'كتابة مقال',hint:'ابدأ بمسودة جديدة'},
      {page:'announcements',label:'إضافة عرض',hint:'جهّز عرضاً أو إعلاناً جديداً'}
    ].filter(item=>allowed(item.page)).map(item=>({...item,id:'add-'+item.page,icon:'plus',group:'إجراءات سريعة',add:true}));
    if (allowed('requests')) quick.unshift({id:'new-requests',page:'requests',label:'مراجعة الطلبات الجديدة',hint:'افتح الطلبات بفلتر «جديد»',icon:'requests',group:'إجراءات سريعة',filter:'new'});
    return [...quick,...entries];
  }
  function selectCommand(index,scroll=false) {
    commandIndex = Math.max(0,Math.min(index,commandItems.length-1));
    commandList.querySelectorAll('[data-command-index]').forEach((button,i)=>{
      const selected = i === commandIndex;
      button.classList.toggle('selected',selected);
      button.setAttribute('aria-selected',String(selected));
    });
    const selected = commandList.querySelector('[data-command-index="'+commandIndex+'"]');
    if (selected) {
      commandSearch.setAttribute('aria-activedescendant',selected.id);
      if (scroll) selected.scrollIntoView({block:'nearest'});
    } else commandSearch.removeAttribute('aria-activedescendant');
  }
  function drawCommands() {
    const terms = normalizeSearch(commandSearch.value).split(/\s+/).filter(Boolean);
    commandItems = commands().filter(item=>terms.every(term=>normalizeSearch(item.label+' '+item.hint+' '+(aliases[item.page]||'')).includes(term)));
    let group = '';
    commandList.innerHTML = commandItems.length ? commandItems.map((item,index)=>{
      const label = group !== item.group ? '<p class="studio-command-group" role="presentation">'+item.group+'</p>' : '';
      group = item.group;
      return label+'<button type="button" role="option" tabindex="-1" id="studio-command-'+index+'" data-command-index="'+index+'" aria-selected="false"><span class="studio-command-icon">'+svg(item.icon)+'</span><span><b>'+escapeText(item.label)+'</b><small>'+escapeText(item.hint)+'</small></span><span class="studio-command-enter" aria-hidden="true">↵</span></button>';
    }).join('') : '<p class="studio-command-empty" role="status">لا توجد نتائج. جرّب «خدمات»، «طلبات» أو اسم القسم.</p>';
    selectCommand(0);
  }
  function openCommands() {
    if (!isVisible() || document.querySelector('dialog[open]:not(#studioCommandDialog)')) return;
    returnFocus = document.activeElement;
    commandSearch.value = '';
    drawCommands();
    if (!dialog.open) dialog.showModal();
    commandSearch.focus();
  }
  function closeCommands() { if (dialog.open) dialog.close(); }
  function activateCommand(index) {
    const item = commandItems[index];
    if (!item || !allowed(item.page)) return;
    closeCommands();
    navigate(item.page,!!item.add,item.filter);
  }
  trigger.addEventListener('click',openCommands);
  dialog.querySelector('.studio-command-close').addEventListener('click',closeCommands);
  dialog.addEventListener('close',()=>{ if (isVisible() && returnFocus?.isConnected) returnFocus.focus(); });
  commandSearch.addEventListener('input',drawCommands);
  commandSearch.addEventListener('keydown',event=>{
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); selectCommand(commandIndex+(event.key === 'ArrowDown'?1:-1),true); }
    if (event.key === 'Enter') { event.preventDefault(); activateCommand(commandIndex); }
  });
  commandList.addEventListener('click',event=>{
    const button = event.target.closest('[data-command-index]');
    if (button) activateCommand(Number(button.dataset.commandIndex));
  });
  dialog.addEventListener('click',event=>{ if (event.target === dialog) {const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeCommands();} });

  function syncDock() {
    dock.hidden = !isVisible();
    if (!isVisible()) { closeCommands(); return; }
    const preferred = ['overview','requests','customers','services','portfolio','blog'].filter(target=>allowed(target)).slice(0,4);
    const key = preferred.join('|');
    if (key !== mobileKey) {
      mobileKey = key;
      dock.innerHTML = preferred.map(target=>'<button type="button" data-studio-page="'+target+'">'+svg(target)+'<span>'+escapeText(({overview:'الرئيسية',requests:'الطلبات',customers:'العملاء',services:'الخدمات',portfolio:'الأعمال',blog:'المدونة'})[target])+'</span></button>').join('')+'<button type="button" data-studio-menu>'+svg('more')+'<span>المزيد</span></button>';
    }
    dock.querySelectorAll('button').forEach(button=>{
      const active = button.dataset.studioPage === page || button.hasAttribute('data-studio-menu') && !preferred.includes(page);
      button.classList.toggle('active',active);
      if (active) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
    });
  }
  function closeMobileMenu() {
    nav.classList.remove('open');
    document.querySelector('#mobileNav').setAttribute('aria-expanded','false');
  }
  function updateStatus() {
    const loading = busy || !!content.querySelector('.loading');
    const failure = !!content.querySelector('.studio-page-error') || document.querySelector('#notice')?.dataset.error === 'true' && !!document.querySelector('#notice')?.textContent;
    const offline = navigator.onLine === false;
    const label = offline ? 'اتصالك منقطع. أعد المحاولة عند الاتصال.' : loading ? 'جارٍ تحميل البيانات…' : failure ? 'تعذّر إكمال العملية. راجع الرسالة أدناه.' : lastView ? 'آخر تحديث للعرض '+new Intl.DateTimeFormat('ar',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(lastView) : 'مساحة عملك جاهزة';
    status.dataset.state = offline || failure ? 'error' : loading ? 'loading' : 'ready';
    if (status.lastElementChild.textContent !== label) status.lastElementChild.textContent = label;
    refresh.disabled = loading;
    refresh.classList.toggle('studio-refreshing',loading);
    content.setAttribute('aria-busy',String(loading));
    date.textContent = new Intl.DateTimeFormat('ar',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}).format(new Date());
  }
  function updateChrome() {
    syncDock();
    if (!isVisible()) return;
    document.title = (titles[page] || 'لوحة الإدارة')+' | مساحة الصفا';
    const breadcrumb = top.querySelector('.eyebrow');
    if (!breadcrumb.classList.contains('studio-breadcrumb')) {
      breadcrumb.classList.add('studio-breadcrumb');
      breadcrumb.innerHTML = '<button type="button" data-studio-page="overview">مساحة الصفا</button><span aria-hidden="true">/</span><strong></strong>';
    }
    breadcrumb.querySelector('strong').textContent = titles[page] || 'الرئيسية';
    nav.querySelectorAll('[data-page]').forEach(button=>{
      button.title = titles[button.dataset.page] || button.textContent.trim();
      button.setAttribute('aria-label',titles[button.dataset.page] || button.textContent.trim());
    });
    navEmpty.hidden = !document.querySelector('#navSearch').value.trim() || [...nav.querySelectorAll('[data-page]')].some(button=>!button.hidden);
    updateStatus();
  }
  function decorateOverview() {
    if (page !== 'overview') return;
    const hero = content.querySelector('.workspace-hello');
    if (!hero || hero.dataset.studioReady) return;
    hero.dataset.studioReady = 'true';
    hero.classList.add('studio-hero');
    hero.querySelector('.eyebrow').textContent = 'من الفكرة إلى الإنجاز';
    hero.querySelector('h2').textContent = 'مساحتك. أعمالك. خطوتك القادمة.';
    hero.querySelector('p:not(.eyebrow)').textContent = 'رتّب يومك، تابع عملاءك، وخلّي كل تفاصيل الصفا بين إيديك.';
    const art = hero.querySelector('.workspace-art');
    art.className = 'studio-hero-brand';
    art.setAttribute('aria-hidden','true');
    art.innerHTML = '<div class="studio-hero-logo"><img src="'+LOGO+'" alt="" width="240" height="240"></div><span dir="ltr">YOUR STUDIO. YOUR SPACE.</span>';
    if (allowed('requests')) {
      const stat = [...content.querySelectorAll('.stat[data-go="requests"]')].find(card=>card.querySelector('.stat-top>span')?.textContent.includes('جديدة'));
      const count = stat?.querySelector('b')?.textContent.trim();
      if (count && /^\d+$/.test(count) && Number(count)>0) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'studio-priority-action';
        button.dataset.studioNewRequests = 'true';
        button.innerHTML = '<span class="studio-priority-dot" aria-hidden="true"></span><span>'+escapeText(count)+' طلب جديد بانتظار المراجعة</span>'+svg('arrow');
        hero.querySelector('.hello-actions').before(button);
      }
    }
    const shortcuts = content.querySelector('.workspace-shortcuts');
    if (shortcuts) {
      shortcuts.querySelector('.eyebrow').textContent = 'اختصاراتك';
      shortcuts.querySelector('h2').textContent = 'ابدأ من هنا.';
      shortcuts.querySelector('.muted').textContent = 'وصول سريع إلى أعمالك اليومية.';
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'studio-shortcut-search';
      button.innerHTML = svg('search')+'<span>كل الأقسام والإجراءات</span><kbd dir="ltr">Ctrl K</kbd>';
      button.addEventListener('click',openCommands);
      shortcuts.append(button);
    }
  }
  function decorateErrors() {
    const error = content.querySelector(':scope > .panel.error:not([data-studio-ready])');
    if (!error) return;
    const message = error.textContent;
    error.dataset.studioReady = 'true';
    error.classList.add('studio-page-error');
    error.setAttribute('role','alert');
    error.innerHTML = '<span class="studio-error-icon">'+svg('alert')+'</span><h2>تعذّر فتح هذا القسم</h2><p></p><div class="actions"><button type="button" class="primary" data-studio-retry>'+svg('refresh')+'إعادة المحاولة</button><button type="button" class="secondary" data-studio-page="overview">العودة للرئيسية</button></div>';
    error.querySelector('p').textContent = message;
  }
  function decorateForms() {
    content.querySelectorAll('#itemForm,#settingsForm,#proSettingsForm').forEach(form=>{
      if (form.dataset.studioReady) return;
      form.dataset.studioReady = 'true';
      const actions = form.querySelector('.editor-actions,.actions');
      if (!actions) return;
      const saved = document.createElement('span');
      saved.className = 'studio-save-state';
      saved.setAttribute('role','status');
      saved.textContent = 'احفظ التغييرات عند الانتهاء';
      actions.append(saved);
      const dirty = ()=>{saved.dataset.state='dirty';saved.textContent='تعديلات غير محفوظة';};
      form.addEventListener('input',dirty);
      form.addEventListener('change',dirty);
      form.addEventListener('submit',()=>{saved.dataset.state='saving';saved.textContent='جارٍ الحفظ…';});
      const submit = form.querySelector('button[type="submit"]');
      if (submit) {
        const observer = new MutationObserver(()=>{if(!submit.disabled && saved.dataset.state==='saving')dirty();});
        observer.observe(submit,{attributes:true,attributeFilter:['disabled']});
      }
    });
  }
  function decorate() {
    if (!isVisible()) { syncDock(); return; }
    exactLogos(content);
    decorateOverview();
    decorateErrors();
    decorateForms();
    content.querySelectorAll('.loading').forEach(node=>{node.setAttribute('role','status');});
    content.querySelectorAll('.table-wrap,.customer-table').forEach(table=>{
      if (table.hasAttribute('tabindex')) return;
      table.tabIndex=0;
      table.setAttribute('role','region');
      table.setAttribute('aria-label','جدول '+(titles[page]||'البيانات')+'، يمكن التمرير أفقياً');
    });
    updateChrome();
  }
  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(()=>{queued=false;decorate();});
  }

  const previousRender = render;
  render = async function() {
    const sequence = ++renderId;
    busy = true;
    updateChrome();
    try { return await previousRender.apply(this,arguments); }
    finally {
      if (sequence === renderId) {
        busy = false;
        if (isVisible() && !content.querySelector(':scope > .panel.error')) lastView = new Date();
        decorate();
      }
    }
  };
  const previousSyncNav = syncNav;
  syncNav = function() {const value=previousSyncNav.apply(this,arguments);updateChrome();return value;};
  new MutationObserver(schedule).observe(content,{childList:true,subtree:true});
  new MutationObserver(()=>{if(app.hidden){lastView=null;busy=false;closeMobileMenu();}updateChrome();}).observe(app,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(updateStatus).observe(document.querySelector('#notice'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-error']});
  document.addEventListener('click',event=>{
    const route = event.target.closest('[data-studio-page]');
    if (route) { navigate(route.dataset.studioPage); return; }
    if (event.target.closest('[data-studio-new-requests]')) { navigate('requests',false,'new'); return; }
    if (event.target.closest('[data-studio-retry]')) { if(isVisible())render(); return; }
    if (event.target.closest('[data-studio-menu]')) {
      const open = nav.classList.toggle('open');
      document.querySelector('#mobileNav').setAttribute('aria-expanded',String(open));
      if (open) {document.querySelector('.sidebar').scrollIntoView({block:'start',behavior:'auto'});document.querySelector('#navSearch').focus();}
    }
  });
  document.addEventListener('keydown',event=>{
    if (!isVisible()) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') {event.preventDefault();openCommands();return;}
    if (event.key==='Escape') {if(dialog.open)closeCommands();else if(nav.classList.contains('open')){closeMobileMenu();document.querySelector('#mobileNav').focus();}}
    if (event.key==='/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest('input,textarea,select,[contenteditable="true"]')) {event.preventDefault();openCommands();}
  });
  window.addEventListener('online',updateStatus);
  window.addEventListener('offline',updateStatus);
  window.SafaStudioUI = Object.freeze({refresh:decorate,openCommands});
  updateChrome();
})();
