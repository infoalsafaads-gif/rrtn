/* Portfolio-only admin regression: isolated data; no live authenticated operations. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom');
const root=path.resolve(__dirname,'..'),admin=path.join(root,'admin');
const html=fs.readFileSync(path.join(admin,'index.html'),'utf8');
const source=html.replace(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(path.join(admin,file),'utf8')+'</script>');
const tick=()=>new Promise(r=>setTimeout(r,20));
const project={id:'b61d427c-1f75-491f-86df-e64ecb88406f',title:'مشروع تجريبي',description:'وصف',category:'design',media_type:'image',is_published:true,sort_order:1};
function setup(role){
 const calls=[],errors=[];
 const dom=new JSDOM(source,{url:'https://alsafa.online/admin/',runScripts:'dangerously',beforeParse(w){
 w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.addEventListener('error',e=>errors.push(e.error));
 w.confirm=()=>true;
 w.fetch=async(url,opts={})=>{
 const p=new URL(url).pathname,m=opts.method||'GET';calls.push({p,m,body:opts.body});
 let data=[];
 if(p==='/auth/v1/token')data={access_token:'mock',refresh_token:'mock-refresh',expires_in:3600};
 if(p==='/auth/v1/user')data={id:'mock-owner',email:'owner@example.invalid'};
 if(p.endsWith('/user_roles'))data=role?[{role}]:[];
 if(p.endsWith('/portfolio_projects'))data=m==='GET'?[project]:[{...project,...(opts.body?JSON.parse(opts.body):{})}];
 return {ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data,headers:{get:()=>null}};
 };
 }});
 const w=dom.window,d=w.document;
 const login=async()=>{d.querySelector('#email').value='owner@example.invalid';d.querySelector('#password').value='mock-password';d.querySelector('#loginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();};
 return {w,d,calls,errors,login,close:()=>w.close()};
}
test('All public navigation hides sign-in and administration',()=>{
 for(const file of ['index.html','services.html','blog/index.html','work/index.html','videos/index.html','privacy/index.html','project/index.html']){
 const d=new JSDOM(fs.readFileSync(path.join(root,file),'utf8')).window.document;
 assert.equal(d.querySelector('a[href="/admin/"],a[href="/account/"]'),null,file);
 }
});
test('Owner enters portfolio directly, edits and saves without unrelated data reads',async t=>{
 const h=setup('owner');t.after(h.close);
 assert.equal(h.d.querySelector('#appView').hidden,true);assert.equal(h.calls.length,0);
 await h.login();assert.equal(h.d.querySelector('#appView').hidden,false);
 assert.equal(h.d.querySelector('#pageTitle').textContent,'معرض الأعمال');
 assert.equal(h.d.querySelector('.sidebar'),null);
 assert.equal(h.d.querySelectorAll('[data-edit]').length,1);
 assert.ok(h.d.querySelector('#addItem'));
 h.d.querySelector('[data-edit]').click();const f=h.d.querySelector('#itemForm');assert.ok(f.elements.media_file);assert.ok(f.elements.project_url);f.elements.title.value='عمل معدل';
 f.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.ok(h.calls.some(c=>c.p.endsWith('/portfolio_projects')&&c.m==='PATCH'&&JSON.parse(c.body).title==='عمل معدل'));
 assert.ok(h.calls.filter(c=>c.p.startsWith('/rest/')).every(c=>/\/(portfolio_projects|user_roles)$/.test(c.p)));
 h.d.querySelector('#logout').click();await tick();assert.equal(h.d.querySelector('#appView').hidden,true);assert.equal(h.d.querySelector('#content').textContent,'');assert.equal(h.errors.length,0);
});
test('Only portfolio permission is accepted; support and non-staff cannot read projects',async t=>{
 for(const role of ['support',null]){
 const h=setup(role);t.after(h.close);await h.login();assert.equal(h.d.querySelector('#appView').hidden,true);
 assert.equal(h.calls.some(c=>c.p.endsWith('/portfolio_projects')),false);
 assert.match(h.d.querySelector('#loginError').textContent,/غير مخوّل/);
 }
 const h=setup('editor');t.after(h.close);await h.login();
 assert.equal(h.d.querySelector('#appView').hidden,false);
 assert.equal(h.w.eval('allowed("portfolio")'),true);
 for(const target of ['overview','requests','customers','services','analytics','users','settings','blog','media'])assert.equal(h.w.eval('allowed('+JSON.stringify(target)+')'),false);
});
