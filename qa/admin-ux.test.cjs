/* Workspace UX integration tests. Every API request is mocked; no live writes. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom');
const admin=path.join(__dirname,'../admin');
const scripts=['experience.js','pro-tools.js','app.js','customers.js','studio-ux.js'];
const source=fs.readFileSync(path.join(admin,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace('</body>',scripts.map(file=>'<script>'+fs.readFileSync(path.join(admin,file),'utf8')+'</script>').join('')+'</body>');
const pause=()=>new Promise(resolve=>setTimeout(resolve,5));
async function wait(predicate){for(let i=0;i<100;i++){if(predicate())return;await pause();}assert.fail('The workspace did not settle.');}

function setup(role='owner'){
  const calls=[],errors=[];
  let failServices=false;
  const requests=[{id:'e68b5b9f-3875-4d0e-91d9-0578de054591',name:'عميل تجريبي',phone:'0590000000',email:'test@example.invalid',services:['تصميم'],details:'بيانات اختبار فقط',status:'new',created_at:'2026-12-06T10:00:00Z'}];
  const service={id:'e9c7c9f6-394f-487a-88cf-e9ee575d1dbc',title:'خدمة اختبار',description:'وصف الخدمة',category:'design',pricing_mode:'quote',price:null,currency:'ILS',is_active:true,personal_visible:true,billing_period:'one_time'};
  const dom=new JSDOM(source,{url:'https://alsafa.online/admin/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
    w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    w.addEventListener('error',event=>errors.push(event.error));
    w.fetch=async(url,options={})=>{
      const u=new URL(url),method=options.method||'GET';calls.push({url:u,method});
      let data=[],status=200,count=2;
      if(u.pathname==='/auth/v1/token')data={access_token:'isolated-admin-token',refresh_token:'isolated-refresh',expires_in:3600};
      else if(u.pathname==='/auth/v1/user')data={id:'56dc10a1-a18b-44b1-a246-369cf6b1e823',email:'owner@example.invalid'};
      else if(u.pathname.endsWith('/user_roles'))data=role?[{role}]:[];
      else if(u.pathname.endsWith('/service_requests'))data=requests;
      else if(u.pathname.endsWith('/services')){if(failServices){status=503;data={message:'تعذّر قراءة الخدمات في هذا الاختبار'};}else data=[service];}
      else if(u.pathname.endsWith('/customer_profiles')){count=3;data=[];}
      return {ok:status<400,status,headers:{get:key=>key.toLowerCase()==='content-range'?'0-0/'+count:null},text:async()=>JSON.stringify(data),json:async()=>data};
    };
  }});
  const w=dom.window,d=w.document;
  const login=async()=>{d.querySelector('#email').value='owner@example.invalid';d.querySelector('#password').value='isolated-password';d.querySelector('#loginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!d.querySelector('#appView').hidden&&d.querySelector('.studio-hero')||role===null&&d.querySelector('#loginError').textContent.includes('غير مخوّل'));await pause();};
  return {w,d,calls,errors,login,setFailure:value=>{failServices=value;},close:()=>w.close()};
}

test('Exact logo and workspace chrome load without any pre-login data access',async t=>{
  const h=setup();t.after(h.close);
  assert.equal(h.calls.length,0);
  assert.equal(h.d.querySelectorAll('.brand-mark svg').length,0);
  for(const image of h.d.querySelectorAll('.studio-original-logo'))assert.equal(image.getAttribute('src'),'/assets/alsafa-logo-original.jpg');
  h.w.SafaStudioUI.openCommands();assert.equal(h.d.querySelector('#studioCommandDialog').open,false);
  assert.equal(h.d.querySelector('.studio-mobile-dock').hidden,true);
  await h.login();assert.equal(h.d.querySelectorAll('.stat').length,4);
  assert.equal(h.d.querySelector('[data-customer-total]').textContent,'3');
  assert.match(h.d.querySelector('[data-studio-new-requests]').textContent,/2 طلب جديد/);
  assert.equal(h.d.querySelector('.studio-hero-logo img').getAttribute('src'),'/assets/alsafa-logo-original.jpg');
  assert.equal(h.d.querySelector('#content').getAttribute('aria-busy'),'false');
  assert.equal(h.d.querySelector('#studioViewStatus').dataset.state,'ready');
  assert.equal(h.errors.length,0);
});

test('Command search opens the real editor and preserves its existing controls',async t=>{
  const h=setup();t.after(h.close);await h.login();
  h.d.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));
  assert.equal(h.d.querySelector('#studioCommandDialog').open,true);
  const search=h.d.querySelector('#studioCommandSearch');
  search.value='إضافة خدمة';search.dispatchEvent(new h.w.Event('input',{bubbles:true}));
  assert.equal(h.d.querySelectorAll('[data-command-index]').length,1);
  search.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  await wait(()=>h.d.querySelector('#itemForm .studio-save-state'));
  assert.equal(h.d.querySelector('#studioCommandDialog').open,false);
  assert.equal(h.d.querySelector('[data-page=services]').getAttribute('aria-current'),'page');
  const form=h.d.querySelector('#itemForm');
  assert.ok(form.elements.pricing_mode);assert.ok(form.elements.billing_period);assert.ok(form.elements.personal_visible);
  form.elements.title.value='تعديل محلي';form.elements.title.dispatchEvent(new h.w.Event('input',{bubbles:true}));
  assert.match(form.querySelector('.studio-save-state').textContent,/غير محفوظة/);
  assert.equal(h.calls.some(call=>call.method!=='GET'&&!call.url.pathname.startsWith('/auth/')),false);
});

test('Overview priority action applies the existing new-request filter',async t=>{
  const h=setup();t.after(h.close);await h.login();
  h.d.querySelector('[data-studio-new-requests]').click();
  await wait(()=>h.d.querySelector('#requestStatus')?.value==='new');
  assert.equal(h.d.querySelector('[data-page=requests]').getAttribute('aria-current'),'page');
  assert.equal(h.d.querySelector('.studio-mobile-dock [data-studio-page=requests]').getAttribute('aria-current'),'page');
  assert.equal(h.d.activeElement.id,'pageTitle');
  assert.equal(h.d.querySelector('.request-table').getAttribute('role'),'region');
});

test('Editor shortcuts never expose customers, requests or owner permissions',async t=>{
  const h=setup('editor');t.after(h.close);await h.login();
  h.d.querySelector('#studioCommandTrigger').click();
  const text=h.d.querySelector('#studioCommandList').textContent;
  assert.doesNotMatch(text,/طلبات العملاء|ملفات العملاء|المستخدمون والصلاحيات|مراجعة الطلبات الجديدة/);
  assert.equal(h.d.querySelector('.studio-mobile-dock [data-studio-page=requests]'),null);
  assert.equal(h.d.querySelector('.studio-mobile-dock [data-studio-page=customers]'),null);
  assert.equal(h.calls.some(call=>/\/(service_requests|customer_profiles)$/.test(call.url.pathname)),false);
  h.d.querySelector('#studioCommandSearch').value='customers';h.d.querySelector('#studioCommandSearch').dispatchEvent(new h.w.Event('input'));
  assert.equal(h.d.querySelectorAll('[data-command-index]').length,0);
  assert.ok(h.d.querySelector('.studio-command-empty'));
});

test('A failed data load exposes retry and restores the same section after success',async t=>{
  const h=setup();t.after(h.close);await h.login();h.setFailure(true);
  h.d.querySelector('[data-page=services]').click();await wait(()=>h.d.querySelector('.studio-page-error'));
  assert.equal(h.d.querySelector('#studioViewStatus').dataset.state,'error');
  assert.match(h.d.querySelector('.studio-page-error>p').textContent,/تعذّر قراءة الخدمات/);
  assert.equal(h.d.querySelector('#refreshPage').disabled,false);
  h.setFailure(false);h.d.querySelector('[data-studio-retry]').click();await wait(()=>h.d.querySelector('#items'));
  assert.equal(h.d.querySelector('.studio-page-error'),null);
  assert.equal(h.d.querySelector('#studioViewStatus').dataset.state,'ready');
  assert.equal(h.d.querySelector('[data-page=services]').getAttribute('aria-current'),'page');
});

test('Logout closes command search and hides all quick navigation',async t=>{
  const h=setup();t.after(h.close);await h.login();h.w.SafaStudioUI.openCommands();
  h.d.querySelector('#logout').click();await wait(()=>h.d.querySelector('#appView').hidden);
  assert.equal(h.d.querySelector('#studioCommandDialog').open,false);
  assert.equal(h.d.querySelector('.studio-mobile-dock').hidden,true);
  assert.equal(h.d.querySelector('#content').children.length,0);
  assert.equal(h.errors.length,0);
});
