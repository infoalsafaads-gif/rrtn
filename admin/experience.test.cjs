/* Isolated DOM regression tests. No network requests or real accounts are used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.JSDOM_PATH || 'jsdom');
const dir=__dirname;
const service={id:'4c0fc60b-1f5f-4f4c-b992-34844df0decb',title:'هوية بصرية',title_en:'Visual identity',description:'هوية تليق بمشروعك',description_en:'Brand identity',category:'design',pricing_mode:'quote',price:null,currency:'ILS',delivery_days:null,image_url:null,is_active:true,personal_visible:true,sort_order:1};
const request={id:'b61d427c-1f75-491f-86df-e64ecb88406f',name:'عميل اختبار',phone:'0590000000',email:'test@example.invalid',services:['هوية بصرية × 2','موقع إلكتروني × 1'],details:'تفاصيل سلة اختبار معزولة',status:'new',created_at:'2026-12-06T18:00:00Z'};
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));

function create(role='owner') {
  const calls=[];
  const html=fs.readFileSync(path.join(dir,'index.html'),'utf8').replace(/<script src="([^"?]+)(?:\?[^\"]*)?"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(path.join(dir,file),'utf8')+'</script>');
  const dom=new JSDOM(html,{url:'https://preview.example.invalid/admin/',runScripts:'dangerously',beforeParse(w){
    w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    w.fetch=async(url,opts={})=>{
      const u=new URL(url);calls.push({url:u.pathname,method:opts.method||'GET',body:opts.body?JSON.parse(opts.body):null});
      let data=[];const p=u.pathname;
      if(p==='/auth/v1/token')data={access_token:'isolated-test-token',refresh_token:'isolated-refresh',expires_in:3600};
      else if(p==='/auth/v1/user')data={id:'68d395aa-1e4f-4f2d-88e1-d471791705df',email:'owner@example.invalid'};
      else if(p.endsWith('/user_roles'))data=role?[{role}]:[];
      else if(p.endsWith('/services'))data=opts.method==='POST'?[{id:'service-test',...JSON.parse(opts.body)}]:[service];
      else if(p.endsWith('/service_requests'))data=opts.method==='PATCH'?[{...request,...JSON.parse(opts.body)}]:[request];
      else if(p.endsWith('/site_settings'))data=[];
      return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data),headers:{get:key=>key.toLowerCase()==='content-range'?'0-0/1':null}};
    };
  }});
  return {dom,w:dom.window,d:dom.window.document,calls};
}
async function login(ctx){ctx.d.querySelector('#email').value='owner@example.invalid';ctx.d.querySelector('#password').value='isolated-not-real-password';ctx.d.querySelector('#loginForm').dispatchEvent(new ctx.w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();}
function assertRequestCleanup(ctx) {
  assert.equal(ctx.d.querySelector('dialog[open]'),null,'logout leaves no modal open');
  assert.equal(ctx.d.querySelector('dialog.pro-dialog'),null,'transient request dialogs are removed, not merely hidden');
  const command=ctx.d.querySelector('#studioCommandDialog');
  assert.ok(command,'the non-sensitive command shell remains available for the next sign-in');
  assert.equal(command.open,false,'the persistent command shell is closed');
  assert.equal(ctx.d.querySelector('#content').textContent,'','logout clears the request page');
  assert.equal(ctx.d.querySelector('[data-view-request]'),null,'no request actions or identifiers remain in hidden UI');
  const surface=ctx.d.body.textContent+'\n'+ctx.d.body.innerHTML+'\n'+[...ctx.d.querySelectorAll('input,textarea,select')].map(control=>control.value).join('\n');
  for(const value of [request.id,request.name,request.phone,request.email,request.details,'SAFA-B61D427C']) {
    assert.equal(surface.includes(value),false,'logout removes private request value: '+value);
  }
  assert.equal(ctx.w.eval('adminRequestRecords.size'),0,'logout clears the in-memory request cache');
  assert.equal(ctx.w.eval('token'),'', 'logout clears the access token');
  assert.equal(ctx.w.eval('refreshToken'),'', 'logout clears the refresh token');
}

(async()=>{
  const owner=create();
  assert.equal(owner.d.querySelector('#appView').hidden,true,'dashboard initially hidden');
  assert.equal(owner.calls.length,0,'no data read before sign-in');
  await login(owner);
  assert.equal(owner.d.querySelector('#loginView').hidden,true);
  assert.match(owner.d.querySelector('#content').textContent,/طلبات جديدة/);
  assert.equal(owner.d.querySelectorAll('.stat').length,4);
  assert.match(owner.d.querySelector('#content').textContent,/عميل اختبار/);
  owner.d.querySelector('[data-page="services"]').click();await tick();
  owner.d.querySelector('#addItem').click();
  const form=owner.d.querySelector('#itemForm');
  assert.ok(form.elements.pricing_mode,'service product fields created');
  assert.ok(form.elements.category,'category control created');
  assert.ok(form.elements.title_en.closest('details'),'English content is grouped');
  assert.equal(form.elements.price.disabled,true,'quote does not imply a price');
  let fields=await owner.w.adminServiceFields(form);
  assert.equal(fields.price,null);assert.equal(fields.pricing_mode,'quote');
  form.elements.title.value='خدمة اختبار';form.elements.description.value='وصف اختبار';
  form.elements.pricing_mode.value='fixed';form.elements.price.value='250';form.elements.currency.value='ILS';form.elements.delivery_days.value='3';
  form.dispatchEvent(new owner.w.Event('input',{bubbles:true}));
  fields=await owner.w.adminServiceFields(form);
  assert.equal(fields.price,250);assert.equal(fields.delivery_days,3);assert.equal(form.elements.price.disabled,false);
  form.elements.price.value='0';assert.equal((await owner.w.adminServiceFields(form)).price,0,'explicit zero price allowed');
  form.elements.price.value='';await assert.rejects(()=>owner.w.adminServiceFields(form),/سعراً/);
  form.elements.price.value='-1';await assert.rejects(()=>owner.w.adminServiceFields(form),/سعراً/);
  form.elements.price.value='10000000';await assert.rejects(()=>owner.w.adminServiceFields(form),/سعراً/);
  form.elements.price.value='250';form.elements.delivery_days.value='366';await assert.rejects(()=>owner.w.adminServiceFields(form),/مدة التنفيذ/);
  form.elements.delivery_days.value='3';form.elements.image_url.value='http://example.invalid/image.png';await assert.rejects(()=>owner.w.adminServiceFields(form),/HTTPS/);
  form.elements.image_url.value='';
  form.dispatchEvent(new owner.w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  const save=owner.calls.find(x=>x.url==='/rest/v1/services'&&x.method==='POST');
  assert.ok(save,'existing API save used');assert.equal(save.body.price,250);assert.equal(save.body.category,'design');assert.equal(save.body.currency,'ILS');assert.equal(save.body.is_active,true);assert.equal(save.body.personal_visible,true);
  owner.d.querySelector('[data-page="portfolio"]').click();await tick();owner.d.querySelector('#addItem').click();
  const projectForm=owner.d.querySelector('#itemForm');assert.ok(projectForm.elements.project_url,'portfolio URL input present');assert.ok(projectForm.elements.challenge,'case-study fields retained');
  assert.equal(owner.w.adminProjectURL(''),null);assert.equal(owner.w.adminProjectURL('https://example.invalid/project'),'https://example.invalid/project');
  assert.throws(()=>owner.w.adminProjectURL('http://example.invalid/'),/HTTPS/);assert.throws(()=>owner.w.adminProjectURL('https://example.invalid/'+ 'a'.repeat(2048)),/2048/);
  owner.d.querySelector('[data-page="requests"]').click();await tick();
  for(const query of ['SAFA-B61D427C','b61d427c',request.id]){owner.d.querySelector('#requestSearch').value=query;owner.d.querySelector('#requestSearch').dispatchEvent(new owner.w.Event('input',{bubbles:true}));assert.equal(owner.d.querySelectorAll('[data-view-request]').length,1,'request reference searches match');}
  owner.d.querySelector('[data-view-request]').click();
  const requestDialog=owner.d.querySelector('dialog.pro-dialog[open]');
  assert.ok(requestDialog,'the request action opens its transient detail dialog');
  assert.equal(owner.d.querySelectorAll('dialog.pro-dialog[open]').length,1,'exactly one request dialog is active');
  assert.match(requestDialog.textContent,/تفاصيل سلة اختبار معزولة/);
  assert.match(requestDialog.textContent,/SAFA-B61D427C/);
  assert.ok(owner.d.getElementById(requestDialog.getAttribute('aria-labelledby')),'request dialog has accessible heading');
  owner.d.querySelector('#detailStatus').value='in_progress';owner.d.querySelector('#saveRequestStatus').click();await tick();await tick();
  assert.ok(owner.calls.some(x=>x.url==='/rest/v1/service_requests'&&x.method==='PATCH'&&x.body.status==='in_progress'));
  owner.d.querySelector('#logout').click();await tick();assert.equal(owner.d.querySelector('#appView').hidden,true);
  assertRequestCleanup(owner);
  owner.dom.window.close();

  const editor=create('editor');await login(editor);
  assert.equal(editor.d.querySelector('[data-page="requests"]').hidden,true,'editor cannot access requests');
  assert.equal(editor.calls.some(x=>x.url==='/rest/v1/service_requests'),false,'editor overview does not fetch requests');
  assert.equal(editor.d.querySelector('[data-page="users"]').hidden,true,'editor cannot manage roles');
  editor.dom.window.close();

  const denied=create(null);await login(denied);
  assert.equal(denied.d.querySelector('#appView').hidden,true,'account without admin role rejected');
  assert.match(denied.d.querySelector('#loginError').textContent,/غير مخوّل/);
  denied.dom.window.close();
  console.log('PASS: admin role gates, real-count overview, service editor/validation/save, request details/status, and logout (isolated fixtures; no live writes).');
})().catch(error=>{console.error(error);process.exitCode=1;});
