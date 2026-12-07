/* Published-content UI regressions with mocked read-only requests. */
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
let JSDOM;
try { ({JSDOM} = require(process.env.JSDOM_PATH || "jsdom")); } catch {}
const source = fs.readFileSync(path.join(__dirname,"../cms-public.js"),"utf8");
const domTest = (name,fn) => test(name,{skip:!JSDOM && "Install jsdom or set JSDOM_PATH"},fn);
async function waitFor(predicate) { for(let i=0;i<80;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail("CMS state did not settle"); }
const project = (id,changes={}) => ({id,title:"مشروع "+id,title_en:"Project "+id,description:"وصف المشروع",description_en:"Project description",category:"graphic",media_url:"https://example.test/image.webp",media_type:"image",is_published:true,is_featured:false,sort_order:0,...changes});
async function setup({page="home",markup='<div id="portfolioFilters"></div><div id="portfolioList"></div>',rows=[],handler,url="https://preview.example.test/"}={}) {
 const dom=new JSDOM('<!doctype html><html lang="ar" dir="rtl" data-page="'+page+'"><head><meta name="description"></head><body>'+markup+'</body></html>',{url,runScripts:"outside-only",pretendToBeVisual:true});
 const w=dom.window,requests=[];
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};
 w.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open");this.dispatchEvent(new w.Event("close"));};
 const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 w.fetch=async(url,options)=>{assert.ok(!options.method||options.method==="GET","CMS may not mutate data");requests.push(url);return handler?handler(url,response):response(rows);};
 w.eval(source);
 await waitFor(()=>!w.document.querySelector('[aria-busy="true"]'));
 return {w,requests,close:()=>w.close()};
}

domTest("Home renders at most three published projects and never queries or mixes offers",async t=>{
 const rows=Array.from({length:7},(_,i)=>project("p"+i,{is_featured:i===5,sort_order:i}));rows.push(project("draft",{is_published:false}));
 const h=await setup({rows});t.after(h.close);
 assert.equal(h.requests.length,1);assert.match(h.requests[0],/portfolio_projects\?/);assert.match(h.requests[0],/is_published=eq.true/);
 assert.equal(h.w.document.querySelectorAll('.cms-card').length,3);
 assert.equal(h.w.document.querySelector('.cms-card').dataset.projectId,'p5');
 assert.equal(h.w.document.querySelector('.cms-more').getAttribute('href'),'/work/');
 assert.equal(h.w.document.querySelector('[data-project-id="draft"]'),null);
});

domTest("The showcase links to published image projects and refreshes with the language",async t=>{
 const markup = '<section id="workShowcase" hidden><div id="showcaseTrack"></div></section>';
 const h=await setup({markup,rows:[project('photo'),project('draft',{is_published:false}),project('film',{media_type:'video'}),project('bad-cover',{media_url:'http://example.test/cover.webp'})]});t.after(h.close);
 await waitFor(()=>!h.w.document.querySelector('#workShowcase').hidden);
 const cards=h.w.document.querySelectorAll('#showcaseTrack a');
 assert.equal(cards.length,1);
 assert.equal(cards[0].getAttribute('href'),'/project/?id=photo');
 assert.equal(cards[0].querySelector('img').alt,'');
 assert.equal(cards[0].querySelector('img').getAttribute('loading'),'eager');
 h.w.document.documentElement.lang='en';
 await waitFor(()=>h.w.document.querySelector('.showcase-title').textContent==='Project photo');
});

domTest("Work pagination and category filters remain available",async t=>{
 const rows=Array.from({length:15},(_,i)=>project("p"+i,{category:i<10?'graphic':'web',sort_order:i}));
 const h=await setup({page:'work',rows});t.after(h.close);
 assert.equal(h.w.document.querySelectorAll('.cms-card').length,12);h.w.document.querySelector('.cms-more').click();
 assert.equal(h.w.document.querySelectorAll('.cms-card').length,15);
 h.w.document.querySelector('[data-category="web"]').click();assert.equal(h.w.document.querySelectorAll('.cms-card').length,5);
 assert.equal(h.w.document.querySelector('[data-category="web"]').getAttribute('aria-pressed'),'true');
});

domTest("The gallery stays blank until projects are published",async t=>{
 const markup = '<a data-portfolio-link href="/work/">Work</a><a data-portfolio-alternative href="/#about">About</a><div id="portfolioFilters"></div><div id="portfolioList"></div>';
 const empty=await setup({markup});t.after(empty.close);
 assert.equal(empty.w.document.querySelector('#portfolioList').childElementCount,0);
 assert.equal(empty.w.document.querySelector('#portfolioFilters').hidden,true);
 assert.equal(empty.w.document.querySelector('[data-portfolio-link]').hidden,true);
 assert.equal(empty.w.document.querySelector('[data-portfolio-alternative]').hidden,false);
 const published=await setup({markup,rows:[project("new-work")]});t.after(published.close);
 assert.equal(published.w.document.querySelectorAll('.cms-card').length,1);
 assert.equal(published.w.document.querySelector('[data-portfolio-link]').hidden,false);
 assert.equal(published.w.document.querySelector('[data-portfolio-alternative]').hidden,true);
});

domTest("Load errors have a working retry and never become a false empty state",async t=>{
 let count=0;
 const h=await setup({handler:(_url,response)=>++count===1?response({},503):response([project('retry')])});t.after(h.close);
 assert.ok(h.w.document.querySelector('[role="alert"]'));assert.equal(h.w.document.querySelectorAll('.cms-card').length,0);
 h.w.document.querySelector('.cms-status button').click();await waitFor(()=>h.w.document.querySelector('.cms-card'));
 assert.equal(h.requests.length,2);assert.equal(h.w.document.querySelector('.cms-card').dataset.projectId,'retry');
});

domTest("Blog fetches published articles only and full article text stays inert",async t=>{
 const body='<script>window.bad=1</script>\n'+('محتوى المقال '.repeat(30));
 const row={id:'blog1',title:'عنوان المقال',title_en:'Article title',body,body_en:'English body',is_published:true,created_at:'2026-12-06T12:00:00Z'};
 const h=await setup({page:'blog',markup:'<div id="blogList"></div>',rows:[row,{...row,id:'draft',is_published:false}]});t.after(h.close);
 assert.equal(h.requests.length,1);assert.match(h.requests[0],/blog_posts\?/);assert.equal(h.w.document.querySelectorAll('.journal-card').length,1);
 const read=h.w.document.querySelector('.journal-read');read.focus();read.click();
 assert.equal(h.w.document.querySelector('.journal-full-text').textContent,body);assert.equal(h.w.document.querySelector('.journal-full-text script'),null);assert.equal(h.w.bad,undefined);
 h.w.document.querySelector('.dialog-close').click();assert.equal(h.w.document.querySelector('dialog'),null);assert.equal(h.w.document.activeElement,read);
 h.w.document.documentElement.lang='en';await waitFor(()=>h.w.document.querySelector('.journal-card h2').textContent==='Article title');
});

domTest("Videos load into an accessible controlled dialog without autoplay and restore focus",async t=>{
 const h=await setup({page:'videos',markup:'<div id="videoList"></div>',rows:[project('image'),project('video',{media_type:'video',media_url:'https://example.test/video.mp4'})]});t.after(h.close);
 assert.equal(h.w.document.querySelectorAll('.cms-card').length,1);assert.equal(h.w.document.querySelector('video'),null);
 const trigger=h.w.document.querySelector('.studio-media-button');trigger.focus();trigger.click();
 const video=h.w.document.querySelector('dialog video');assert.ok(video);assert.equal(video.autoplay,false);assert.equal(video.controls,true);assert.equal(video.preload,'none');
 assert.equal(h.w.document.body.classList.contains('dialog-open'),true);h.w.document.querySelector('dialog').close();
 assert.equal(h.w.document.activeElement,trigger);assert.equal(h.w.document.body.classList.contains('dialog-open'),false);
});

domTest("Project details support safe website URLs and do not inject CMS strings",async t=>{
 const h=await setup({page:'project',markup:'<div id="projectDetail"></div>',url:'https://preview.example.test/project/?id=p1',rows:[project('p1',{title:'<img onerror=bad()>',project_url:'https://client.example.test/',challenge:'The challenge',approach:'The process',outcome:'The result',services_provided:'Design'})]});t.after(h.close);
 assert.equal(h.w.document.querySelector('#projectDetail h1').textContent,'<img onerror=bad()>');assert.equal(h.w.document.querySelector('#projectDetail h1 img'),null);
 assert.equal(h.w.document.querySelectorAll('.case-study-section').length,3);assert.equal(h.w.document.querySelector('.project-external-link').href,'https://client.example.test/');
 const unsafe=await setup({page:'project',markup:'<div id="projectDetail"></div>',url:'https://preview.example.test/project/?id=p2',rows:[project('p2',{project_url:'javascript:alert(1)'})]});t.after(unsafe.close);
 assert.equal(unsafe.w.document.querySelector('.project-external-link'),null);
});

domTest("Pages without CMS targets make no database requests",async t=>{
 const h=await setup({page:'services',markup:'<div id="serviceGrid"></div>'});t.after(h.close);assert.equal(h.requests.length,0);
});
