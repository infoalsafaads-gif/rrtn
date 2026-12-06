/* Customer-facing account workspace; all reads and writes are scoped by server RLS. */
(() => {
  'use strict';
  const auth = window.SafaAuth;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const en = () => document.documentElement.lang === 'en';
  const tx = (ar, english) => en() ? english : ar;
  const el = (tag, className, value) => { const node=document.createElement(tag); if(className)node.className=className; if(value!==undefined)node.textContent=value; return node; };
  const screen = $('#accountGuest');
  let mode='login', busy=false, memberTab='requests', currentUser=null, profileUser=null, profileDirty=false, requests=[], page=0, requestsBusy=false, hasMore=false, requestEpoch=0, sentPhone=null;
  const size=10;
  const requestFields='id,name,services,order_items,details,status,created_at,estimated_total,currency,estimated_totals';
  const statuses={new:['جديد','New'],reviewing:['قيد المراجعة','Under review'],quoted:['تم إعداد العرض','Quote prepared'],in_progress:['قيد التنفيذ','In progress'],completed:['مكتمل','Completed'],cancelled:['ملغى','Cancelled']};
  function header() {
    const signed=!!auth?.getState().user;
    $$('[data-account-label]').forEach(n=>{n.textContent=signed?tx('حسابي','My account'):tx('تسجيل الدخول','Sign in');});
    $$('[data-account-link]').forEach(n=>n.setAttribute('aria-label',signed?tx('حسابي وطلباتي','My account and requests'):tx('تسجيل الدخول أو إنشاء حساب','Sign in or create an account')));
  }
  function feedback(message,kind='info') {
    const box=$('#accountFeedback'); if(!box)return;
    box.textContent=message; box.dataset.kind=kind; box.hidden=!message; box.setAttribute('role',kind==='error'?'alert':'status');
    if(message)box.scrollIntoView?.({block:'nearest',behavior:'smooth'});
  }
  function errorText(error) {
    const code=error?.code || '';
    const mapped={
      invalid_credentials:['البريد أو كلمة المرور غير صحيحة.','The email or password is incorrect.'],
      email_not_confirmed:['افتح رابط تأكيد البريد أولًا، ثم سجّل الدخول.','Confirm your email using its link before signing in.'],
      email_address_not_authorized:['إرسال بريد التأكيد لهذا العنوان غير متاح بعد. تواصل مع الصفا لإكمال التسجيل.','Confirmation email delivery is not available for this address yet. Contact AL SAFA to complete registration.'],
      email_address_invalid:['أدخل بريدًا إلكترونيًا صحيحًا.','Enter a valid email address.'],
      invalid_email:['أدخل بريدًا إلكترونيًا صحيحًا.','Enter a valid email address.'],
      weak_password:['اختر كلمة مرور أقوى من 8 أحرف على الأقل.','Choose a stronger password of at least 8 characters.'],
      same_password:['اختر كلمة مرور مختلفة عن الحالية.','Choose a password different from your current one.'],
      signup_disabled:['إنشاء الحسابات غير متاح حاليًا. جرّب لاحقًا أو تواصل معي.','Account creation is not available at the moment. Try later or contact me.'],
      user_already_exists:['هذا الحساب موجود. جرّب تسجيل الدخول أو استعادة كلمة المرور.','This account already exists. Sign in or reset your password.'],
      over_email_send_rate_limit:['تم طلب رسائل كثيرة. انتظر قليلًا ثم أعد المحاولة.','Too many emails were requested. Wait a little before retrying.'],
      over_request_rate_limit:['طلبات كثيرة خلال وقت قصير. انتظر قليلًا.','Too many requests in a short time. Please wait a little.'],
      facebook_disabled:['الدخول بفيسبوك يحتاج تفعيل المزوّد من إدارة الموقع. يمكنك استخدام البريد.','Facebook sign-in needs activation by the site administrator. You can use email.'],
      whatsapp_disabled:['الدخول برمز واتساب يحتاج تفعيل المزوّد. يمكنك استخدام البريد.','WhatsApp verification needs provider activation. You can use email.'],
      provider_settings_unavailable:['تعذر التحقق من طريقة الدخول. تحقق من الاتصال وحاول مجددًا.','The sign-in method could not be checked. Check your connection and try again.'],
      manual_linking_disabled:['ربط فيسبوك يحتاج تفعيل ربط الحسابات من إدارة الموقع.','Facebook account linking needs activation by the site administrator.'],
      identity_already_exists:['حساب فيسبوك مرتبط بحساب آخر. تواصل مع الصفا للمساعدة.','This Facebook identity is linked to another account. Contact AL SAFA for help.'],
      invalid_phone:['أدخل رقمك مع رمز الدولة، مثل +972 ثم الرقم.','Enter your number with its country code, such as +972 followed by the number.'],
      invalid_otp:['أدخل رمز التحقق المكوّن من 6 أرقام.','Enter the six-digit verification code.'],
      otp_expired:['انتهت صلاحية الرمز أو أنه غير صحيح. اطلب رمزًا جديدًا.','The code is expired or incorrect. Request a new code.'],
      invalid_website:['رابط الموقع يجب أن يبدأ بـ https:// ويكون صحيحًا.','Enter a valid website URL beginning with https://.'],
      not_authenticated:['انتهت جلسة الدخول. سجّل دخولك مجددًا.','Your session ended. Sign in again.'],
      sdk_unavailable:['تعذر تحميل تسجيل الدخول. حدّث الصفحة وتحقق من الاتصال.','Sign-in could not load. Refresh and check your connection.'],
      reauthentication_needed:['لتغيير كلمة المرور، سجّل خروجك ثم ادخل مجددًا أو استخدم استعادة كلمة المرور.','To change your password, sign out and back in, or use password recovery.']
    };
    if(mapped[code])return tx(...mapped[code]);
    if(error?.status===429)return tx('انتظر قليلًا قبل إعادة المحاولة.','Please wait a little before trying again.');
    return tx('تعذر إكمال العملية الآن. تحقق من الاتصال وحاول مجددًا.','This action could not be completed. Check your connection and try again.');
  }
  function updateMode() {
    if(!screen)return;
    const signup=mode==='signup';
    $$('[data-auth-mode]').forEach(button=>{button.setAttribute('aria-selected',String(button.dataset.authMode===mode));button.tabIndex=button.dataset.authMode===mode?0:-1;});
    $('#signupNameField').hidden=!signup;
    $('#signupNameField input').required=signup;
    $('#signupPasswordHint').hidden=!signup;
    $('#forgotPassword').hidden=signup;
    $('#accountPassword').autocomplete=signup?'new-password':'current-password';
    $('#accountPassword').minLength=signup?8:1;
    $('#authTitle').textContent=signup?tx('خلّينا نبدأ بفكرتك.','Let’s start with your idea.'):tx('أهلًا برجعتك.','Welcome back.');
    $('#authIntro').textContent=signup?tx('أنشئ حسابك، واجمع خدمات مشروعك بمكان واحد.','Create your account and bring your project services together.'):tx('سجّل دخولك وتابع أفكارك وطلباتك.','Sign in and follow your ideas and requests.');
    $('#emailAuthSubmit').textContent=signup?tx('أنشئ حسابي','Create my account'):tx('تسجيل الدخول','Sign in');
  }
  function providers() {
    if(!screen||!auth)return;
    const state=auth.getState(),p=state.providers;
    const unavailable=tx('غير مفعّل حاليًا','Not active yet'),checking=tx('جارٍ التحقق','Checking');
    $('#facebookSignIn').disabled=busy||!p.known||!p.facebook;
    $('#whatsappSignIn').disabled=busy||!p.known||!p.whatsapp;
    $('#facebookStatus').textContent=!p.known?checking:p.facebook?'':unavailable;
    $('#whatsappStatus').textContent=!p.known?checking:p.whatsapp?'':unavailable;
    const linked=(state.profile?.auth_providers||[]).includes('facebook');
    $('#linkFacebook').disabled=busy||linked||!p.facebook||!p.known;
    $('#linkFacebookNote').textContent=linked?tx('حسابك مرتبط بفيسبوك بالفعل.','Your account is already linked to Facebook.'):!p.facebook?tx('يتاح الربط بعد تفعيل فيسبوك من إدارة الموقع.','Linking becomes available when the site administrator activates Facebook.'):tx('سيفتح فيسبوك لتأكيد ربطه بحسابك الحالي.','Facebook will open to confirm linking to this account.');
  }
  async function action(fn) {
    if(busy)return;
    busy=true; feedback('');
    const controls=$$('.account-workspace button,.account-workspace input');
    const disabled=controls.map(n=>n.disabled);
    controls.forEach(n=>n.disabled=true); $('#accountGuest')?.setAttribute('aria-busy','true');
    try{return await fn();}catch(error){feedback(errorText(error),'error');}
    finally{busy=false;controls.forEach((n,i)=>{if(n.isConnected)n.disabled=disabled[i];});$('#accountGuest')?.removeAttribute('aria-busy');providers();}
  }
  function goNext() {
    const raw=new URLSearchParams(location.search).get('next');
    const next=raw?auth.sanitizeNext(raw):auth.consumeNext();
    if(next!=='/account/'&& !next.startsWith('/account/?')&&next!=='/account')location.assign(next);
  }
  function tab(value) {
    memberTab=['requests','profile','security'].includes(value)?value:'requests';
    $$('[data-member-tab]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.memberTab===memberTab)));
    $('#memberRequests').hidden=memberTab!=='requests'; $('#memberProfile').hidden=memberTab!=='profile'; $('#memberSecurity').hidden=memberTab!=='security';
  }
  function money(value,currency) {
    return new Intl.NumberFormat(en()?'en':'ar',{style:'currency',currency:['ILS','USD','SAR'].includes(currency)?currency:'ILS',maximumFractionDigits:2}).format(Number(value)||0);
  }
  function renderRequests() {
    const box=$('#customerRequests');if(!box)return;
    box.replaceChildren();
    if(!requests.length){const empty=el('div','account-empty');empty.append(el('h3','',tx('مشروعك القادم يبدأ من هنا.','Your next project starts here.')),el('p','',tx('عندما ترسل طلبًا وأنت مسجّل الدخول، تظهر خدماته وحالته هنا.','Requests you send while signed in appear here with their services and status.')));box.append(empty);}
    for(const row of requests){
      const card=el('details','request-card'),summary=el('summary',''),heading=el('div','request-title');
      const lines=Array.isArray(row.order_items)?row.order_items:[];
      const first=lines[0]; const title=first?(en()?first.title_en||first.title:first.title):tx('طلب عرض سعر','Quote request');
      heading.append(el('strong','',title+(lines.length>1?tx(` + ${lines.length-1} خدمات`,` + ${lines.length-1} services`):'')));
      const date=el('time','');const stamp=new Date(row.created_at);if(!Number.isNaN(stamp.getTime())){date.dateTime=row.created_at;date.textContent=new Intl.DateTimeFormat(en()?'en-GB':'ar',{dateStyle:'medium'}).format(stamp);}heading.append(date);
      const status=el('span','request-status',tx(...(statuses[row.status]||statuses.new)));status.dataset.status=row.status;summary.append(heading,status);
      const body=el('div','request-body'),list=el('ul','request-lines');
      if(lines.length){for(const line of lines){const li=el('li',''),name=en()?line.title_en||line.title:line.title;const suffix=line.billing_period==='monthly'?tx(' / شهر',' / month'):'';li.append(el('span','',String(name||'')+' × '+line.quantity),el('bdi','',line.line_total==null?tx('يحتاج تسعيرًا','Needs a quote'):(line.pricing_mode==='from'?tx('من ','From '):'')+money(line.line_total,line.currency)+suffix));list.append(li);}}
      else if(Array.isArray(row.services)){row.services.forEach(name=>list.append(el('li','',typeof name==='string'?name:'')));}
      body.append(list);
      const totals=Array.isArray(row.estimated_totals)?row.estimated_totals:[];
      for(const total of totals){const group=el('div','request-total');group.append(el('span','',total.billing_period==='monthly'?tx('مجموع شهري تقديري','Estimated monthly total'):tx('مجموع تقديري لمرة واحدة','Estimated one-time total')));group.append(el('bdi','',(total.is_from?tx('من ','From '):'')+money(total.total,total.currency)+(Number(total.quote_count)?tx(' + خدمات تحتاج تسعيرًا',' + services to be quoted'):'')));body.append(group);}
      if(!totals.length&&row.estimated_total!=null)body.append(el('p','request-total',tx('تقدير الطلب: ','Request estimate: ')+money(row.estimated_total,row.currency)));
      const brief=el('p','request-brief',row.details||'');body.append(brief,el('p','request-reference','SAFA-'+row.id.slice(0,8).toUpperCase()));
      const contact=el('a','account-text-button',tx('تواصل بخصوص هذا الطلب','Ask about this request'));contact.href='https://wa.me/972594753699?text='+encodeURIComponent(tx('مرحبًا، أتابع الطلب ','Hello, following up on request ')+'SAFA-'+row.id.slice(0,8).toUpperCase());contact.target='_blank';contact.rel='noopener noreferrer';body.append(contact);
      card.append(summary,body);box.append(card);
    }
    $('#moreRequests').hidden=!hasMore;
  }
  async function loadRequests(append=false) {
    const id=auth?.getState().user?.id;if(!id||requestsBusy)return;
    requestsBusy=true;const version=++requestEpoch;const box=$('#customerRequests');box.setAttribute('aria-busy','true');$('#refreshRequests').disabled=true;$('#moreRequests').disabled=true;
    if(!append){page=0;box.replaceChildren(el('p','account-status',tx('جارٍ تحميل طلباتك…','Loading your requests…')));}
    try{
      const from=append?(page+1)*size:0;
      const {data,error}=await auth.client.from('service_requests').select(requestFields).eq('customer_id',id).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,from+size);
      if(error)throw error;
      if(version!==requestEpoch||auth.getState().user?.id!==id)return;
      const rows=Array.isArray(data)?data:[];hasMore=rows.length>size;
      requests=append?requests.concat(rows.slice(0,size)):rows.slice(0,size);if(append)page++;renderRequests();
    }catch(error){if(version===requestEpoch){if(!append)box.replaceChildren(el('p','account-status',tx('تعذر تحميل الطلبات. اضغط «تحديث» للمحاولة مجددًا.','Requests could not load. Choose Refresh to retry.')));else feedback(errorText(error),'error');}}
    finally{if(version===requestEpoch){requestsBusy=false;box.removeAttribute('aria-busy');$('#refreshRequests').disabled=false;$('#moreRequests').disabled=false;}}
  }
  function render(state=auth?.getState()) {
    header();if(!screen||!state)return;
    if(currentUser&&currentUser!==state.user?.id){
      requestEpoch++;requestsBusy=false;requests=[];page=0;hasMore=false;currentUser=null;profileUser=null;profileDirty=false;
      $('#customerRequests').replaceChildren();$('#customerRequests').removeAttribute('aria-busy');$('#customerProfileForm').reset();$('#memberPasswordForm').reset();$('#moreRequests').hidden=true;
    }
    $('#accountLoading').hidden=!state.loading;
    screen.hidden=state.loading||!!state.user||state.recovery;
    $('#passwordRecoveryForm').hidden=!state.recovery;
    $('#accountMember').hidden=state.loading||!state.user||state.recovery;
    providers();
    if(!state.user)return;
    const profile=state.profile;
    $('#memberGreeting').textContent=tx('أهلًا، ','Hello, ')+(profile?.full_name||state.user.user_metadata?.full_name||tx('صديق الصفا','AL SAFA friend'));
    $('#memberEmail').textContent=profile?.email||state.user.email||profile?.phone||'';
    $('#ownerDashboard').hidden=!['owner','admin','support','editor'].includes(state.role);
    const methods=profile?.auth_providers||[];$('#connectedProviders').textContent=methods.length?tx('المرتبط بحسابك: ','Connected to your account: ')+methods.map(x=>({email:tx('البريد الإلكتروني','Email'),facebook:'Facebook',phone:tx('رقم الهاتف','Phone')})[x]||x).join(' · '):tx('يمكنك تحديث معلومات الحساب وطرق الدخول هنا.','Manage your account information and sign-in methods here.');
    if(profile&&(!profileDirty||profileUser!==state.user.id)){
      for(const name of ['full_name','contact_phone','company','city','website'])$('#customerProfileForm').elements[name].value=profile[name]||'';
      profileUser=state.user.id;
    }
    if(currentUser!==state.user.id){currentUser=state.user.id;tab(location.hash==='#profile'?'profile':location.hash==='#security'?'security':'requests');loadRequests();}
  }
  document.addEventListener('safa:auth',event=>render(event.detail));
  document.addEventListener('safa:language',()=>{header();if(screen){updateMode();providers();render();if(requests.length)renderRequests();}});
  header();
  if(!screen)return;
  if(!auth){$('#accountLoading').hidden=true;feedback(tx('تعذر تحميل تسجيل الدخول. حدّث الصفحة.','Sign-in could not load. Refresh the page.'),'error');return;}
  $$('[data-auth-mode]').forEach(button=>{
    button.addEventListener('click',()=>{mode=button.dataset.authMode;updateMode();feedback('');});
    button.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();mode=mode==='login'?'signup':'login';updateMode();$('[data-auth-mode="'+mode+'"]').focus();}});
  });
  $$('[data-password-toggle]').forEach(button=>button.addEventListener('click',()=>{const input=document.getElementById(button.dataset.passwordToggle);const showing=input.type==='password';input.type=showing?'text':'password';button.setAttribute('aria-label',showing?tx('إخفاء كلمة المرور','Hide password'):tx('إظهار كلمة المرور','Show password'));button.setAttribute('aria-pressed',String(showing));}));
  $('#emailAuthForm').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget;if(!form.reportValidity())return;const fields=Object.fromEntries(new FormData(form));fields.next=auth.sanitizeNext(new URLSearchParams(location.search).get('next')||'/account/');action(async()=>{
    const result=mode==='signup'?await auth.signUp(fields):await auth.signIn(fields);form.elements.password.value='';
    if(result.session){render();goNext();feedback(tx('تم تسجيل الدخول. أهلًا بك!','You are signed in. Welcome!'),'success');}
    else feedback(tx('راجع بريدك الإلكتروني لتأكيد الحساب. إذا سبق لك التسجيل، جرّب تسجيل الدخول.','Check your email to confirm your account. If you already registered, try signing in.'),'success');
  });});
  $('#forgotPassword').addEventListener('click',()=>{const email=$('#emailAuthForm').elements.email;if(!email.reportValidity()||!email.value){email.focus();return;}action(async()=>{await auth.resetPassword(email.value);feedback(tx('إذا كان هناك حساب بهذا البريد، فستصلك رسالة لاستعادة كلمة المرور. راجع البريد غير الهام أيضًا.','If an account uses this email, you will receive a recovery link. Check your spam folder too.'),'success');});});
  $('#facebookSignIn').addEventListener('click',()=>action(()=>auth.signInWithFacebook({next:new URLSearchParams(location.search).get('next')||'/account/'})));
  $('#linkFacebook').addEventListener('click',()=>action(()=>auth.linkFacebook({next:'/account/#security'})));
  $('#whatsappSignIn').addEventListener('click',()=>{$('#whatsappAuthForm').hidden=!$('#whatsappAuthForm').hidden;if(!$('#whatsappAuthForm').hidden)$('#whatsappAuthForm').elements.phone.focus();});
  $('#sendWhatsAppCode').addEventListener('click',()=>action(async()=>{const form=$('#whatsappAuthForm');const result=await auth.sendWhatsAppOtp(form.elements.phone.value);sentPhone=result.phone;form.elements.phone.value=sentPhone;$('#whatsappVerifyFields').hidden=false;form.elements.token.required=true;feedback(tx('أُرسل رمز التحقق على واتساب. أدخله لإكمال الدخول.','The verification code was sent on WhatsApp. Enter it to sign in.'),'success');}));
  $('#whatsappAuthForm').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget;const token=form.elements.token.value;if(!sentPhone)return;action(async()=>{await auth.verifyWhatsAppOtp({phone:sentPhone,token});form.reset();sentPhone=null;$('#whatsappVerifyFields').hidden=true;render();goNext();feedback(tx('تم تسجيل الدخول.','You are signed in.'),'success');});});
  for(const selector of ['#passwordRecoveryForm','#memberPasswordForm'])$(selector).addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget;if(!form.reportValidity())return;const password=form.elements.password.value;action(async()=>{await auth.updatePassword(password);form.reset();render();feedback(tx('تم تحديث كلمة المرور بنجاح.','Your password has been updated.'),'success');});});
  $('#accountSignOut').addEventListener('click',()=>action(async()=>{await auth.signOut();render();feedback(tx('تم تسجيل الخروج.','You are signed out.'),'success');}));
  $$('[data-member-tab]').forEach(button=>button.addEventListener('click',()=>tab(button.dataset.memberTab)));
  $('#refreshRequests').addEventListener('click',()=>loadRequests());$('#moreRequests').addEventListener('click',()=>loadRequests(true));
  $('#customerProfileForm').addEventListener('input',()=>{profileDirty=true;});
  $('#customerProfileForm').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget;if(!form.reportValidity())return;const fields=Object.fromEntries(new FormData(form));action(async()=>{await auth.updateProfile(fields);profileDirty=false;render();feedback(tx('حُفظت بياناتك. ستظهر لإدارة الصفا لمتابعة مشروعك.','Your details were saved and are available to AL SAFA administration for project follow-up.'),'success');});});
  updateMode();
  auth.ready.then(state=>{render(state);if(state.error)feedback(errorText(state.error),'error');if(state.user&&!state.recovery)goNext();});
})();
