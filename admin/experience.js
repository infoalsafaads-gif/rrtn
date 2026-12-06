/* AL SAFA dashboard presentation. All data access uses the existing role-checked API. */
const adminIcons = {
  requests: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M9 5V3h6v2M8 11h8M8 16h5"/>',
  portfolio: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 6-5 4 4 3-3 5 5"/>',
  services: '<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V4h8v3M3 13h18M10 13v3h4v-3"/>',
  drafts: '<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>'
};
const adminIcon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (adminIcons[name] || adminIcons.services) + '</svg>';
const adminCategoryNames = {design:'التصميم والهوية',web:'المواقع والبرمجة',video:'الفيديو والمونتاج',marketing:'التسويق والإعلانات',print:'الطباعة والمطبوعات',other:'خدمات أخرى'};
let adminRequestRecords = new Map();
const adminRequestRef=id=>'SAFA-'+String(id||'').slice(0,8).toUpperCase();
function adminServiceCardMedia(item) {
  const tones={design:'violet',web:'blue',video:'coral',marketing:'mint',print:'violet',other:'blue'};
  const image=mediaURL(item.image_url),mode=item.pricing_mode||'quote';
  const amount=mode==='quote'||item.price===null||item.price===undefined?'حسب تفاصيل المشروع':(mode==='from'?'يبدأ من ':'')+new Intl.NumberFormat('ar',{style:'currency',currency:['ILS','USD','SAR'].includes(item.currency)?item.currency:'ILS',maximumFractionDigits:2}).format(Number(item.price));
  return '<div class="service-item-cover tone-'+(tones[item.category]||'violet')+'">'+(image?'<img src="'+esc(image)+'" alt="'+esc(item.title)+'" loading="lazy">':adminIcon('spark'))+'<span>'+esc(adminCategoryNames[item.category]||'خدمات الصفا')+'</span></div><div class="service-price-row"><strong>'+esc(amount)+'</strong>'+(item.delivery_days?'<small>'+esc(item.delivery_days)+' أيام</small>':'')+'</div>';
}

async function adminOverview(run) {
  const specs = canRequests() ? [
    {label:'طلبات جديدة',table:'service_requests',filter:'&status=eq.new',page:'requests',icon:'requests',tone:'coral',caption:'بانتظار المراجعة'},
    {label:'طلبات قيد التنفيذ',table:'service_requests',filter:'&status=eq.in_progress',page:'requests',icon:'check',tone:'mint',caption:'مشاريع بدأ العمل عليها'}
  ] : [];
  if (canEdit()) specs.push(
    {label:'خدمات في المتجر',table:'services',filter:'&is_active=eq.true&personal_visible=eq.true',page:'services',icon:'services',tone:'violet',caption:'متاحة لزوار موقعك'},
    {label:'أعمال منشورة',table:'portfolio_projects',filter:'&is_published=eq.true',page:'portfolio',icon:'portfolio',tone:'blue',caption:'في معرض أعمال الصفا'}
  );
  if (!canRequests() && canEdit()) specs.push(
    {label:'مسودات الأعمال',table:'portfolio_projects',filter:'&is_published=eq.false',page:'portfolio',icon:'drafts',tone:'coral',caption:'تحتاج مراجعتك قبل النشر'},
    {label:'مقالات منشورة',table:'blog_posts',filter:'&is_published=eq.true',page:'blog',icon:'drafts',tone:'mint',caption:'في مدونة الموقع'}
  );
  const results = await Promise.allSettled(specs.map(x => proCount(x.table,x.filter)));
  const recent = canRequests() ? await api('/rest/v1/service_requests?select=id,name,phone,email,company,services,details,status,created_at,budget,deadline,attachment_path&order=created_at.desc&limit=5') : [];
  if (run !== epoch) return;
  const date = new Intl.DateTimeFormat('ar',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
  $('#content').innerHTML = '<section class="workspace-hello"><div><p class="eyebrow">مساحة الصفا الإبداعية</p><h2>أهلاً بك، خلّينا ننجز.</h2><p>خدماتك، أعمالك وطلباتك. كل شيء يبدأ من هنا.</p><div class="hello-actions">' + (canEdit()?'<button type="button" class="primary" data-quick="services">'+adminIcon('plus')+'إضافة خدمة</button><button type="button" class="secondary" data-quick="portfolio">إضافة عمل</button>':'<button type="button" class="primary" data-go="requests">إدارة الطلبات</button>') + '</div></div><div class="workspace-art" aria-hidden="true"><span class="art-disc"></span><span class="art-flower">✳</span><span class="art-tag">MAKE<br>IT HAPPEN.</span></div></section><div class="dashboard-section-heading"><h2>موقعك بنظرة واحدة</h2><span>'+esc(date)+'</span></div><div class="stats">'+specs.map((x,i)=>'<button type="button" class="stat" data-go="'+x.page+'"><div class="stat-top"><span>'+x.label+'</span><span class="stat-icon tone-'+x.tone+'">'+adminIcon(x.icon)+'</span></div><b>'+(results[i].status==='fulfilled'?results[i].value:'—')+'</b><small>'+esc(results[i].status==='fulfilled'?x.caption:'تعذّر تحميل العدد')+'</small></button>').join('')+'</div><div class="dashboard-columns"><section class="panel dashboard-activity"><div class="section-head"><div><h2>'+(canRequests()?'آخر الطلبات':'جهّز معرض أعمالك')+'</h2><p class="muted">'+(canRequests()?'أحدث الطلبات التي أرسلها زوار موقعك.':'اعرض شغلك بالطريقة التي يستحقها.')+'</p></div><button type="button" class="text-button" data-go="'+(canRequests()?'requests':'portfolio')+'">عرض الكل</button></div>'+(canRequests()?(recent.length?adminRequestTable(recent,true):'<div class="empty"><span class="empty-icon">'+adminIcon('requests')+'</span><h3>مكان طلبك القادم</h3><p>عندما يرسل زائر سلة خدماته، ستجد الطلب وتفاصيله هنا.</p><a class="secondary" href="../services.html" target="_blank" rel="noopener">معاينة متجر الخدمات</a></div>'):'<div class="empty"><span class="empty-icon">'+adminIcon('portfolio')+'</span><h3>كل مشروع يحكي عنك.</h3><p>أضف الصورة، اكتب فكرة المشروع، ثم عاينه قبل النشر.</p><button type="button" class="primary" data-quick="portfolio">إضافة عمل جديد</button></div>')+'</section><aside class="panel workspace-shortcuts"><p class="eyebrow">خطوتك التالية</p><h2>مساحة لأفكارك.</h2><p class="muted">كل إضافة صغيرة تصنع حضوراً أقوى.</p><div class="shortcut-list">'+(canEdit()?'<button type="button" data-quick="services"><span class="shortcut-icon tone-violet">'+adminIcon('services')+'</span><span><b>أضف خدمة جديدة</b><small>التفاصيل، السعر ومدة التنفيذ</small></span></button><button type="button" data-go="media"><span class="shortcut-icon tone-coral">'+adminIcon('portfolio')+'</span><span><b>مكتبة الوسائط</b><small>صورك وفيديوهاتك في مكان واحد</small></span></button>':'')+(canSettings()?'<button type="button" data-go="settings"><span class="shortcut-icon tone-blue">'+adminIcon('drafts')+'</span><span><b>حدّث حكاية الصفا</b><small>النصوص الرئيسية وبيانات التواصل</small></span></button>':'')+'<a href="../" target="_blank" rel="noopener"><span class="shortcut-icon tone-mint">'+adminIcon('spark')+'</span><span><b>شاهد موقعك</b><small>افتح واجهة الزوار</small></span></a></div></aside></div>';
}

function adminRequestTable(records,compact=false) {
  for (const item of records) adminRequestRecords.set(item.id,item);
  return '<div class="table-wrap request-table"><table><thead><tr><th>العميل</th><th>الخدمات المطلوبة</th><th>الحالة</th><th>التاريخ</th><th>التفاصيل</th></tr></thead><tbody>'+records.map(x=>'<tr><td><div class="customer-cell"><span class="customer-avatar" aria-hidden="true">'+esc((x.name||'؟').trim().slice(0,1))+'</span><div><b>'+esc(x.name)+'</b><small><bdi>'+esc(x.phone||x.email||'')+'</bdi></small><small class="request-reference" dir="ltr">'+esc(adminRequestRef(x.id))+'</small></div></div></td><td><div class="service-tags">'+(Array.isArray(x.services)?x.services.slice(0,compact?2:3).map(s=>'<span>'+esc(s)+'</span>').join(''):'')+((x.services?.length||0)>(compact?2:3)?'<small>+'+(x.services.length-(compact?2:3))+'</small>':'')+'</div></td><td><span class="request-badge status-'+esc(Object.hasOwn(statuses,x.status)?x.status:'new')+'">'+esc(statuses[x.status]||x.status)+'</span></td><td class="date-cell">'+when(x.created_at)+'</td><td><button type="button" class="secondary request-open" data-view-request="'+esc(x.id)+'" aria-label="عرض طلب '+esc(x.name)+'">عرض الطلب</button></td></tr>').join('')+'</tbody></table></div>';
}

function adminOpenRequest(id) {
  if (!canRequests()) return;
  const x = adminRequestRecords.get(id);
  if (!x) return;
  const {d,content}=proDialog('تفاصيل الطلب');
  const phone=String(x.phone||'').replace(/[^\d+]/g,'');
  content.innerHTML='<div class="request-detail-head"><div><p class="eyebrow">'+esc(when(x.created_at))+' · <bdi>'+esc(adminRequestRef(x.id))+'</bdi></p><h2>'+esc(x.name)+'</h2><p class="muted">'+esc(x.company||'')+'</p></div><span class="request-badge status-'+esc(Object.hasOwn(statuses,x.status)?x.status:'new')+'">'+esc(statuses[x.status]||x.status)+'</span></div><dl class="request-contact"><div><dt>رقم التواصل</dt><dd><bdi>'+esc(x.phone||'—')+'</bdi></dd></div><div><dt>البريد الإلكتروني</dt><dd><bdi>'+esc(x.email||'—')+'</bdi></dd></div></dl><section class="request-summary"><h3>الخدمات في السلة</h3><ul>'+(Array.isArray(x.services)?x.services.map(s=>'<li>'+esc(s)+'</li>').join(''):'')+'</ul></section><section class="request-summary"><h3>تفاصيل المشروع</h3><p class="request-description">'+esc(x.details||'لم يضف العميل تفاصيل أخرى.')+'</p>'+(x.deadline?'<p><b>الموعد:</b> '+esc(x.deadline)+'</p>':'')+(x.budget?'<p><b>الميزانية:</b> '+esc(x.budget)+'</p>':'')+'</section><div class="request-update"><label class="field">حالة الطلب<select id="detailStatus">'+Object.entries(statuses).map(([v,n])=>'<option value="'+v+'" '+(x.status===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label><button type="button" class="primary" id="saveRequestStatus">حفظ الحالة</button></div><p id="requestDetailMessage" role="status"></p><div class="actions">'+(/^[+]?\d{7,15}$/.test(phone)?'<a class="secondary" href="tel:'+esc(phone)+'">اتصال بالعميل</a>':'')+(x.attachment_path?'<button class="secondary" type="button" data-download-attachment="'+esc(x.attachment_path)+'">تنزيل المرفق</button>':'')+'</div>';
  content.querySelector('#saveRequestStatus').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{const status=content.querySelector('#detailStatus').value;const changed=await api('/rest/v1/service_requests?id=eq.'+encodeURIComponent(x.id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status})});if(!changed?.length)throw Error('لم يتم تحديث الطلب.');d.close();await render();notice('تم تحديث حالة الطلب بنجاح');}catch(err){content.querySelector('#requestDetailMessage').textContent=err.message;b.disabled=false;}};
  const download=content.querySelector('[data-download-attachment]');
  if(download)download.onclick=async()=>{download.disabled=true;try{const path=download.dataset.downloadAttachment;if(!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/.test(path))throw Error('رابط المرفق غير صالح.');if(token&&expiresAt&&Date.now()>expiresAt-60000)await refreshSession();const res=await fetch(SUPABASE_URL+'/storage/v1/object/authenticated/request-attachments/'+encodeURIComponent(path),{headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token},cache:'no-store'});if(!res.ok)throw Error('تعذّر تنزيل المرفق.');const url=URL.createObjectURL(await res.blob()),a=document.createElement('a');a.href=url;a.download='project-attachment.'+path.split('.').pop();a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(err){content.querySelector('#requestDetailMessage').textContent=err.message;}finally{download.disabled=false;}};
}

function adminEnhanceEditor(form,{isService,isPortfolio,item}) {
  const actions=form.querySelector('.actions');
  form.classList.add('content-editor');
  const heading=form.querySelector('h2');
  const intro=document.createElement('p');intro.className='muted wide editor-intro';intro.textContent=isService?'اجعل الخدمة واضحة من أول نظرة. حدّد تفاصيلها وطريقة تسعيرها قبل عرضها في المتجر.':'أضف تفاصيل المحتوى، اختر الوسائط، ثم راجع المعاينة قبل الحفظ.';heading.after(intro);
  if (isService) {
    const section=document.createElement('div');section.className='service-product-options wide';section.innerHTML='<fieldset class="service-product-fields"><legend>تفاصيل الخدمة</legend><div class="form-grid"><label class="field">القسم<select name="category">'+Object.entries(adminCategoryNames).map(([v,n])=>'<option value="'+v+'" '+((item.category||'design')===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label class="field">طريقة التسعير<select name="pricing_mode"><option value="quote">عرض سعر حسب المشروع</option><option value="from">السعر يبدأ من</option><option value="fixed">سعر ثابت</option></select></label><label class="field">السعر<input type="number" name="price" step="0.01" min="0" max="9999999.99" inputmode="decimal" value="'+esc(item.price??'')+'" placeholder="مثال: 250"><small>يُترك فارغاً عند اختيار عرض سعر.</small></label><label class="field">العملة<select name="currency">'+[['ILS','شيكل · ILS'],['USD','دولار أمريكي · USD'],['SAR','ريال سعودي · SAR']].map(([v,n])=>'<option value="'+v+'" '+((item.currency||'ILS')===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label class="field">مدة التنفيذ بالأيام <small>اختياري</small><input type="number" name="delivery_days" min="1" max="365" step="1" inputmode="numeric" value="'+esc(item.delivery_days??'')+'" placeholder="تُحدّد بعد الاتفاق"></label></div></fieldset><fieldset class="service-image-fields wide"><legend>صورة الخدمة</legend><div class="form-grid"><label class="field wide">رفع صورة<input type="file" name="service_image_file" accept="image/jpeg,image/png,image/webp,image/gif"><small>صورة واضحة للخدمة. JPG أو PNG أو WebP أو GIF، حتى 50 MB.</small></label><label class="field wide">أو رابط صورة<input type="url" dir="ltr" name="image_url" value="'+esc(item.image_url||'')+'" placeholder="https://"><button type="button" class="secondary" id="pickServiceImage">اختيار من المكتبة</button></label></div></fieldset><div class="service-preview-wrap wide"><span class="eyebrow">معاينة الخدمة</span><div id="serviceCardPreview" class="service-card-preview"></div></div>';
    actions.before(section);
    form.elements.pricing_mode.value=['quote','from','fixed'].includes(item.pricing_mode)?item.pricing_mode:'quote';
    let previewFile=null;
    const draw=()=>{
      const mode=form.elements.pricing_mode.value,isQuote=mode==='quote';
      form.elements.price.disabled=isQuote;form.elements.price.required=!isQuote;form.elements.currency.disabled=isQuote;
      const name=form.elements.title.value.trim()||'اسم خدمتك هنا',desc=form.elements.description.value.trim()||'وصف قصير يوضّح ما سيحصل عليه عميلك.',amount=Number(form.elements.price.value),currency=form.elements.currency.value;
      const price=isQuote?'حسب تفاصيل المشروع':(mode==='from'?'يبدأ من ':'')+(form.elements.price.value!==''&&Number.isFinite(amount)?new Intl.NumberFormat('ar',{style:'currency',currency,maximumFractionDigits:2}).format(amount):'أضف السعر');
      const preview=form.querySelector('#serviceCardPreview');preview.innerHTML='<div class="preview-art tone-'+({design:'violet',web:'blue',video:'coral',marketing:'mint',print:'violet',other:'blue'}[form.elements.category.value]||'violet')+'">'+adminIcon('spark')+'</div><div><span class="preview-category">'+esc(adminCategoryNames[form.elements.category.value]||'خدمات أخرى')+'</span><h3>'+esc(name)+'</h3><p>'+esc(desc)+'</p><strong>'+esc(price)+'</strong>'+(form.elements.delivery_days.value?'<small>مدة التنفيذ: '+esc(form.elements.delivery_days.value)+' أيام</small>':'')+'</div>';
      const selectedFile=form.elements.service_image_file.files?.[0];if(selectedFile!==previewFile){clearPreview();previewFile=selectedFile||null;if(selectedFile&&selectedFile.type.startsWith('image/'))previewObject=URL.createObjectURL(selectedFile);}const imageURL=selectedFile?previewObject:mediaURL(form.elements.image_url.value);if(imageURL){const image=document.createElement('img');image.src=imageURL;image.alt='معاينة صورة الخدمة';image.onerror=()=>image.remove();preview.querySelector('.preview-art').replaceChildren(image);}
    };
    form.addEventListener('input',draw);form.addEventListener('change',draw);draw();
    form.querySelector('#pickServiceImage').onclick=()=>adminPickServiceImage(form);
  }
  if(isPortfolio){const link=document.createElement('label');link.className='field wide';link.textContent='رابط الموقع أو المشروع';const input=document.createElement('input');input.name='project_url';input.type='url';input.dir='ltr';input.maxLength=2048;input.placeholder='https://';input.value=item.project_url||'';const help=document.createElement('small');help.textContent='اختياري. يتيح للزائر فتح الموقع من صفحة المشروع.';link.append(input,help);actions.before(link);}
  const english=document.createElement('details');english.className='editor-optional wide';const summary=document.createElement('summary');summary.textContent='المحتوى بالإنجليزية';english.append(summary);const inner=document.createElement('div');inner.className='form-grid';for(const control of [...form.elements]){if(['title_en','description_en','body_en','services_provided_en'].includes(control.name)){const label=control.closest('label');if(label)inner.append(label);}}if(inner.children.length){english.append(inner);actions.before(english);}
  const publication=document.createElement('fieldset');publication.className='publication-fields wide';const legend=document.createElement('legend');legend.textContent='الظهور والنشر';publication.append(legend);const pubGrid=document.createElement('div');pubGrid.className='form-grid';for(const name of ['sort_order','is_active','is_published','personal_visible','is_featured']){const control=form.elements[name];if(control){const label=control.closest('label');if(label)pubGrid.append(label);}}publication.append(pubGrid);actions.before(publication);
  actions.classList.add('editor-actions');
}

async function adminPickServiceImage(form) {
  const {d,content}=proDialog('صورة الخدمة من المكتبة');let offset=0;
  content.innerHTML='<p class="muted">اختر صورة من ملفاتك المرفوعة.</p><div class="grid" id="serviceImageGrid"></div><div class="actions media-pager"><button type="button" class="secondary" id="imagePrev">السابق</button><button type="button" class="secondary" id="imageNext">التالي</button></div>';
  const draw=async()=>{const grid=content.querySelector('#serviceImageGrid');grid.innerHTML='<div class="loading">جارٍ تحميل الصور…</div>';try{const {items,hasMore}=await proListMedia(offset);if(!d.open)return;const images=items.filter(x=>!String(x.metadata?.mimetype||'').startsWith('video/')&&!/\.(mp4|webm)$/i.test(x.name));grid.innerHTML=images.length?images.map(x=>proMediaCard(x,true)).join(''):empty('لا توجد صور في هذه الصفحة.');content.querySelector('#imagePrev').disabled=!offset;content.querySelector('#imageNext').disabled=!hasMore;grid.querySelectorAll('[data-media-pick]').forEach(b=>b.onclick=()=>{form.elements.image_url.value=proMediaURL(b.dataset.mediaPick);form.elements.service_image_file.value='';form.elements.image_url.dispatchEvent(new Event('change',{bubbles:true}));d.close();});}catch(err){grid.innerHTML=empty(err.message);}};
  content.querySelector('#imagePrev').onclick=()=>{offset=Math.max(0,offset-48);draw();};content.querySelector('#imageNext').onclick=()=>{offset+=48;draw();};await draw();
}

function adminProjectURL(value){const url=String(value||'').trim();if(!url)return null;if(url.length>2048||!mediaURL(url))throw Error('أدخل رابط HTTPS صالحاً للمشروع لا يتجاوز 2048 حرفاً.');return url;}

async function adminServiceFields(form) {
  const mode=form.elements.pricing_mode.value,rawPrice=form.elements.price.value.trim(),price=mode==='quote'?null:Number(rawPrice),delivery=form.elements.delivery_days.value.trim();
  if(!['quote','from','fixed'].includes(mode))throw Error('اختر طريقة تسعير صالحة.');
  if(mode!=='quote'&&(!rawPrice||!Number.isFinite(price)||price<0||price>9999999.99))throw Error('أدخل سعراً صحيحاً للخدمة.');
  if(delivery&&(!Number.isInteger(Number(delivery))||Number(delivery)<1||Number(delivery)>365))throw Error('مدة التنفيذ بين يوم و365 يوماً.');
  let image_url=form.elements.image_url.value.trim()||null;
  if(image_url&&!mediaURL(image_url))throw Error('استخدم رابط HTTPS صالحاً لصورة الخدمة.');
  const file=form.elements.service_image_file.files?.[0];if(file){if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type))throw Error('صورة الخدمة يجب أن تكون JPG أو PNG أو WebP أو GIF.');notice('جارٍ رفع صورة الخدمة…');image_url=await uploadMedia(file);}
  return {category:form.elements.category.value,pricing_mode:mode,price,currency:form.elements.currency.value,delivery_days:delivery?Number(delivery):null,image_url};
}

document.addEventListener('click',e=>{const b=e.target.closest('[data-view-request]');if(b)adminOpenRequest(b.dataset.viewRequest);});
