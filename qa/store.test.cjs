/* Isolated quotation/cart regressions. All network calls are mocked; no live writes. */
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../store.js");
const script = fs.readFileSync(path.join(__dirname, "../store.js"), "utf8");
let JSDOM;
try { ({JSDOM} = require(process.env.JSDOM_PATH || "jsdom")); } catch { /* Pure tests still run when optional jsdom is unavailable. */ }
const requestId = "55fc24f8-7be1-4d13-a41d-b992cc341d33";
const sampleRows = () => [
  {id:"graphic", title:"تصميم جرافيكي", title_en:"Graphic design", description:"هوية بصرية وتصميم", category:"design", is_active:true, personal_visible:true, pricing_mode:"quote", price:null, currency:"ILS"},
  {id:"web", title:"موقع إلكتروني", title_en:"Website", description:"تطوير موقع متجاوب", category:"web", is_active:true, personal_visible:true, pricing_mode:"fixed", price:125, currency:"USD"},
  {id:"video", title:"فيديو ومونتاج", title_en:"Video editing", description:"إنتاج وتحرير الفيديو", category:"video", is_active:true, personal_visible:true, pricing_mode:"from", price:75.50, currency:"ILS"}
];
const catalog = () => sampleRows().map(core.normalizeService);

test("Absent prices stay quotes; zero is a valid configured price; unsafe art URLs are rejected", () => {
  assert.equal(core.normalizeService({id:"x", title:"X", pricing_mode:"fixed"}).pricing_mode, "quote");
  assert.equal(core.normalizeService({id:"x", title:"X", price:0, pricing_mode:"fixed"}).price, 0);
  assert.equal(core.normalizeService({id:"x", title:"X", price:-1, pricing_mode:"fixed"}).pricing_mode, "quote");
  assert.equal(core.normalizeService({id:"x", title:"X", image_url:"javascript:alert(1)"}).image_url, null);
  assert.equal(core.normalizeService({id:"x", title:"X", is_active:false}), null);
  assert.equal(core.normalizeService({id:"x", title:"X", personal_visible:false}), null);
});

test("Saved carts contain only bounded IDs and quantities, merging duplicate entries", () => {
  const values = [{id:"graphic", quantity:2, name:"Private name", price:1}, {id:"graphic", quantity:3}, {id:"bad", quantity:-5}, {id:"fraction", quantity:1.5}, {id:"video", quantity:1000}];
  assert.deepEqual(core.normalizeCart(values), [{id:"graphic", quantity:5}, {id:"video", quantity:99}]);
  assert.equal(core.normalizeCart(Array.from({length:25}, (_, i) => ({id:"service" + i, quantity:1}))).length, 10);
  assert.deepEqual(core.normalizeCart({items:[{id:"web", quantity:1}], email:"private@example.com"}), [{id:"web", quantity:1}]);
});

test("Totals preserve separate currencies, quote exclusions and decimal precision", () => {
  const rows = catalog();
  const summary = core.totalsFor(core.cartItems([{id:"graphic",quantity:2},{id:"web",quantity:3},{id:"video",quantity:2}], rows));
  assert.deepEqual(summary, {groups:[{currency:"USD",amount:375,hasFrom:false},{currency:"ILS",amount:151,hasFrom:true}],quoteCount:2,fromCount:2,quantity:7});
  const fractional = [core.normalizeService({id:"a", title:"A", price:0.1, pricing_mode:"fixed", currency:"USD"}), core.normalizeService({id:"b",title:"B",price:0.2,pricing_mode:"fixed",currency:"USD"})];
  assert.equal(core.totalsFor(core.cartItems([{id:"a",quantity:3},{id:"b",quantity:1}],fractional)).groups[0].amount, 0.5);
});

test("Quotation payload accepts optional contact fields and records quantities with Arabic phone digits", () => {
  const payload = core.buildRequest({name:"صفا",phone:"+٩٧٢ ٥٩٤ ٧٥٣ ٦٩٩"}, core.cartItems([{id:"graphic",quantity:2},{id:"web",quantity:1}],catalog()), requestId);
  assert.equal(payload.phone,"+972594753699");
  assert.equal(payload.email,null); assert.equal(payload.company,null); assert.equal(payload.status,"new");
  assert.deepEqual(payload.services,["تصميم جرافيكي × 2","موقع إلكتروني × 1"]);
  assert.match(payload.details,/graphic × 2 \| quote/);
  assert.match(payload.details,/web × 1 \| fixed: 125.00 USD/);
  assert.ok(payload.details.length <= 2000);
  assert.equal(payload.id,requestId);
});

test("Validation prevents invalid contacts, overlong combined details and invalid references", () => {
  const items = core.cartItems([{id:"web",quantity:1}],catalog());
  const valid = {name:"Name",phone:"0594753699"};
  assert.throws(()=>core.buildRequest({...valid,phone:"123"},items,requestId),/^Error: phone$/);
  assert.throws(()=>core.buildRequest({...valid,email:"broken"},items,requestId),/^Error: email$/);
  assert.throws(()=>core.buildRequest({...valid,name:"a".repeat(101)},items,requestId),/^Error: name$/);
  assert.throws(()=>core.buildRequest({...valid,details:"a".repeat(2000)},items,requestId),/^Error: details$/);
  assert.throws(()=>core.buildRequest(valid,items,"not-a-reference"),/^Error: reference$/);
  assert.throws(()=>core.buildRequest(valid,[],requestId),/^Error: cart$/);
});

async function waitFor(predicate, message="condition") {
  for (let i=0;i<80;i++) { if (predicate()) return; await new Promise(resolve=>setTimeout(resolve,2)); }
  assert.fail("Timed out waiting for " + message);
}

async function harness(options={}) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><button data-cart-open><span data-cart-count>0</span></button><section id="services"><input id="serviceSearch" type="search"><div id="serviceFilters"></div><p id="serviceCount"></p><div id="serviceGrid"></div></section></body></html>', {url:"https://preview.example.test/",runScripts:"outside-only",pretendToBeVisual:true});
  const w = dom.window;
  w.matchMedia = () => ({matches:true});
  w.HTMLElement.prototype.scrollIntoView = function() {};
  w.HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open",""); };
  w.HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); this.dispatchEvent(new w.Event("close")); };
  const state = {rows:options.rows || sampleRows(), posts:[], reads:[], postHandler:options.postHandler, readHandler:options.readHandler};
  const response = (value,status=200) => ({ok:status>=200&&status<300,status,json:async()=>value});
  if (options.cart) w.localStorage.setItem(core.STORAGE_KEY,JSON.stringify(options.cart));
  w.fetch = async (url,config={}) => {
    if (url.includes("/service_requests") && config.method === "POST") {
      const payload = JSON.parse(config.body); state.posts.push(payload);
      return state.postHandler ? state.postHandler(payload,response) : response(null,201);
    }
    if (url.includes("/services?") && !config.method) {
      state.reads.push(url);
      return state.readHandler ? state.readHandler(url,response) : response(state.rows);
    }
    throw Error("Unexpected network call: " + url);
  };
  w.eval(script);
  await waitFor(()=>w.document.querySelector('#serviceGrid').getAttribute('aria-busy') === 'false', "catalog load");
  const click = selector => { const element=w.document.querySelector(selector); assert.ok(element,"Missing " + selector); element.click(); };
  const fill = (name,value) => { const input=w.document.querySelector('#storeCheckoutForm [name="'+name+'"]'); assert.ok(input); input.value=value; input.dispatchEvent(new w.Event("input",{bubbles:true})); };
  const submit = () => w.document.querySelector('#storeCheckoutForm').dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));
  const checkout = async () => { click("[data-cart-open]"); click("[data-checkout]"); await waitFor(()=>w.document.querySelector('#checkoutDialog').open,"checkout dialog"); };
  return {dom,w,state,click,fill,submit,checkout,close:()=>w.close()};
}

const domTest = (name,fn) => test(name,{skip:!JSDOM && "Install jsdom or set JSDOM_PATH to run isolated DOM regressions"},fn);

domTest("Catalog filters and Arabic search use actual published services and persist quantities only", async t => {
  const h=await harness(); t.after(h.close);
  assert.equal(h.w.document.querySelectorAll('.service-card').length,3);
  h.click('#serviceFilters [data-category="web"]'); assert.equal(h.w.document.querySelectorAll('.service-card').length,1);
  h.click('#serviceFilters [data-category="all"]');
  const search=h.w.document.querySelector('#serviceSearch'); search.value="إلِكتْروني"; search.dispatchEvent(new h.w.Event('input',{bubbles:true}));
  assert.equal(h.w.document.querySelectorAll('.service-card').length,1);
  assert.equal(h.w.document.querySelector('.service-card').dataset.serviceId,'web');
  h.click('[data-add-service="web"]'); h.click('[data-add-service="web"]');
  assert.equal(h.w.document.querySelector('[data-cart-count]').textContent,'2');
  assert.deepEqual(JSON.parse(h.w.localStorage.getItem(core.STORAGE_KEY)),{version:1,items:[{id:'web',quantity:2}]});
  h.click('[data-cart-open]'); assert.equal(h.w.document.querySelector('.quantity-input').value,'2');
  h.click('.cart-remove'); assert.equal(h.w.document.querySelector('[data-cart-count]').textContent,'0');
  assert.ok(h.w.document.querySelector('.cart-empty'));
});

domTest("Successful quote submission clears only after server confirmation and shows the confirmed reference", async t => {
  const h=await harness(); t.after(h.close);
  h.click('[data-add-service="graphic"]'); h.click('[data-add-service="web"]'); await h.checkout();
  h.fill('name','عميل اختبار'); h.fill('phone','٠٥٩٤٧٥٣٦٩٩'); h.fill('details','اختبار معزول دون كتابة حقيقية.');
  h.submit();
  await waitFor(()=>h.w.document.querySelector('.order-reference'),"confirmed receipt");
  assert.equal(h.state.posts.length,1); assert.equal(h.state.posts[0].phone,'0594753699'); assert.equal(h.state.posts[0].email,null);
  assert.match(h.w.document.querySelector('.order-reference').textContent,/^SAFA-[A-F0-9]{8}$/);
  assert.equal(h.w.SafaStore.getCart().length,0);
  assert.deepEqual(JSON.parse(h.w.localStorage.getItem(core.STORAGE_KEY)).items,[]);
  assert.ok(!h.w.localStorage.getItem(core.STORAGE_KEY).includes('عميل'));
  assert.match(h.w.document.querySelector('[data-store-whatsapp]').href,/^https:\/\/wa.me\/972594753699\?text=/);
});

domTest("In-flight duplicate submits produce one request and preserve cart before confirmation", async t => {
  let finish;
  const h=await harness({postHandler:(_payload,response)=>new Promise(resolve=>{finish=()=>resolve(response(null,201));})}); t.after(h.close);
  h.click('[data-add-service="graphic"]'); await h.checkout(); h.fill('name','Test'); h.fill('phone','0594753699'); h.submit();
  await waitFor(()=>h.state.posts.length===1,"pending request"); h.submit();
  assert.equal(h.state.posts.length,1); assert.equal(h.w.SafaStore.getCart().length,1); assert.equal(h.w.document.querySelector('.order-reference'),null);
  finish(); await waitFor(()=>h.w.document.querySelector('.order-reference'),"single confirmed receipt");
});

domTest("Network failures retain form and cart, retry the same ID, and never imply success", async t => {
  let attempts=0;
  const h=await harness({postHandler:(_payload,response)=>{attempts++; if(attempts===1) throw Error('connection lost'); return response(null,201);}}); t.after(h.close);
  h.click('[data-add-service="graphic"]'); await h.checkout(); h.fill('name','Saved locally in memory'); h.fill('phone','0594753699'); h.fill('details','Keep this brief'); h.submit();
  await waitFor(()=>!h.w.document.querySelector('#storeCheckoutError').hidden,"failed request message");
  assert.equal(h.w.SafaStore.getCart().length,1); assert.equal(h.w.document.querySelector('[name="details"]').value,'Keep this brief');
  assert.equal(h.w.document.querySelector('.order-reference'),null); assert.ok(!h.w.localStorage.getItem(core.STORAGE_KEY).includes('Saved locally'));
  h.submit(); await waitFor(()=>h.w.document.querySelector('.order-reference'),"retry confirmation");
  assert.equal(h.state.posts.length,2); assert.equal(h.state.posts[0].id,h.state.posts[1].id);
});

domTest("Ambiguous network response followed by a duplicate conflict remains unconfirmed", async t => {
  let attempts=0;
  const h=await harness({postHandler:(_payload,response)=>{attempts++; if(attempts===1) throw Error('connection lost'); return response({},409);}}); t.after(h.close);
  h.click('[data-add-service="graphic"]'); await h.checkout(); h.fill('name','Test'); h.fill('phone','0594753699'); h.submit();
  await waitFor(()=>!h.w.document.querySelector('#storeCheckoutError').hidden,"network warning"); h.submit();
  await waitFor(()=>h.w.document.querySelector('#storeCheckoutError').textContent.includes('قد يكون'),"unconfirmed duplicate warning");
  assert.equal(h.w.document.querySelector('.order-reference'),null); assert.equal(h.w.SafaStore.getCart().length,1); assert.equal(h.state.posts[0].id,h.state.posts[1].id);
});

domTest("Services removed before checkout are explicitly reported and cannot be submitted", async t => {
  const h=await harness(); t.after(h.close);
  h.click('[data-add-service="graphic"]'); h.state.rows=h.state.rows.filter(row=>row.id!=='graphic');
  h.click('[data-cart-open]'); h.click('[data-checkout]');
  await waitFor(()=>h.w.document.querySelector('.store-warning'),"stale item warning");
  assert.match(h.w.document.querySelector('.store-warning').textContent,/لم تعد متاحة/);
  assert.equal(h.w.document.querySelector('#checkoutDialog').open,false); assert.equal(h.w.SafaStore.getCart().length,0); assert.equal(h.state.posts.length,0);
});

domTest("Changed prices require review, including a change after checkout was opened", async t => {
  const h=await harness(); t.after(h.close);
  h.click('[data-add-service="web"]'); h.state.rows=h.state.rows.map(row=>row.id==='web'?{...row,price:150}:row);
  h.click('[data-cart-open]'); h.click('[data-checkout]');
  await waitFor(()=>h.w.document.querySelector('.store-warning'),"price change warning");
  assert.equal(h.w.document.querySelector('#checkoutDialog').open,false);
  h.click('[data-checkout]'); await waitFor(()=>h.w.document.querySelector('#checkoutDialog').open,"reviewed checkout");
  h.fill('name','Test'); h.fill('phone','0594753699'); h.fill('details','Keep this project brief');
  h.state.rows=h.state.rows.map(row=>row.id==='web'?{...row,price:175}:row); h.submit();
  await waitFor(()=>h.w.document.querySelector('#cartDialog').open && !h.w.document.querySelector('#checkoutDialog').open,"fresh cart review");
  assert.match(h.w.document.querySelector('#cartDialog .store-warning').textContent,/راجع التفاصيل الحالية/);
  assert.equal(h.w.document.querySelector('#storeCheckoutForm'),null,'stale form cannot be submitted a second time');
  assert.match(h.w.document.querySelector('#cartDialog .cart-total-line').textContent,/[١1][٧7][٥5]/);
  assert.equal(h.state.posts.length,0); assert.equal(h.w.SafaStore.getCart().length,1);
  h.click('[data-checkout]'); await waitFor(()=>h.w.document.querySelector('#checkoutDialog').open,"explicit continuation with refreshed summary");
  assert.match(h.w.document.querySelector('#checkoutDialog .cart-total-line').textContent,/[١1][٧7][٥5]/);
  assert.equal(h.w.document.querySelector('#checkout-name').value,'Test');
  assert.equal(h.w.document.querySelector('#checkout-phone').value,'0594753699');
  assert.equal(h.w.document.querySelector('#checkout-details').value,'Keep this project brief');
  h.submit(); await waitFor(()=>h.w.document.querySelector('.order-reference'),"reviewed price submission");
  assert.equal(h.state.posts.length,1); assert.match(h.state.posts[0].details,/175\.00 USD/);
});

domTest("Keyboard focus survives catalog filters, cart quantities, removal and service-dialog return", async t => {
  const h=await harness(); t.after(h.close);
  const focusClick=selector=>{h.w.document.querySelector(selector).focus();h.click(selector);};
  focusClick('#serviceFilters [data-category="web"]');
  assert.equal(h.w.document.activeElement.dataset.category,'web','selected category keeps focus after filtering');
  focusClick('[data-add-service="web"]');
  assert.equal(h.w.document.activeElement.dataset.addService,'web','adding an item preserves its button focus');
  focusClick('[data-service-id="web"] [data-service-control="details"]');
  h.click('#serviceDialog .btn-primary');
  h.click('#serviceDialog .dialog-close');
  assert.equal(h.w.document.activeElement.dataset.serviceControl,'details','closing a service restores the replaced trigger');
  h.click('[data-cart-open]');
  focusClick('[data-cart-control="increase"]');
  assert.equal(h.w.document.activeElement.dataset.cartControl,'increase');
  assert.equal(h.w.document.querySelector('.quantity-input').value,'3');
  focusClick('[data-cart-control="decrease"]');
  focusClick('[data-cart-control="decrease"]');
  assert.equal(h.w.document.activeElement.dataset.cartControl,'quantity','focus moves to quantity when decrease becomes disabled');
  focusClick('[data-cart-control="remove"]');
  assert.equal(h.w.document.activeElement.closest('dialog').id,'cartDialog','removing final item keeps focus in the open dialog');
});

domTest("Closing the cart during a catalog check cancels the checkout transition", async t => {
  const h=await harness(); t.after(h.close);
  h.click('[data-add-service="web"]'); h.click('[data-cart-open]');
  let finish;
  h.state.readHandler=(_url,response)=>new Promise(resolve=>{finish=()=>resolve(response(h.state.rows));});
  h.click('[data-checkout]'); await waitFor(()=>finish,"pending catalog check");
  h.click('#cartDialog .dialog-close'); finish();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(h.w.document.querySelector('#cartDialog').open,false);
  assert.equal(h.w.document.querySelector('#checkoutDialog').open,false,'checkout does not reopen after dismissal');
  assert.equal(h.state.posts.length,0);
});

domTest("Catalog column fallback applies only to a missing column, never hiding authorization/network failures", async t => {
  let reads=0;
  const h=await harness({readHandler:(url,response)=>{reads++; return reads===1?response({code:'42703'},400):response(sampleRows().map(({category,price,pricing_mode,currency,...row})=>row));}}); t.after(h.close);
  assert.equal(h.state.reads.length,2); assert.equal(h.w.document.querySelectorAll('.service-card').length,3);
  assert.ok([...h.w.document.querySelectorAll('.service-price')].every(node=>node.textContent.includes('حسب تفاصيل')));
  const denied=await harness({cart:[{id:'web',quantity:1}],readHandler:(_url,response)=>response({code:'42501'},403)}); t.after(denied.close);
  assert.equal(denied.state.reads.length,1); assert.equal(denied.w.document.querySelectorAll('.service-card').length,0);
  assert.equal(denied.w.SafaStore.getCart().length,1); assert.equal(denied.state.posts.length,0);
});

domTest("Catalog strings are rendered as text and English switching preserves the selected cart", async t => {
  const rows=sampleRows(); rows[0].title='<img src=x onerror=alert(1)>'; rows[0].description='<script>alert(1)</script>';
  const h=await harness({rows}); t.after(h.close);
  assert.equal(h.w.document.querySelector('.service-body h3').textContent,'<img src=x onerror=alert(1)>');
  assert.equal(h.w.document.querySelector('.service-body h3 img'),null); assert.equal(h.w.document.querySelector('.service-body script'),null);
  h.click('[data-add-service="web"]'); h.w.document.documentElement.lang='en';
  await waitFor(()=>h.w.document.querySelector('[data-service-id="web"] h3').textContent==='Website',"English catalog");
  assert.equal(h.w.SafaStore.getCart()[0].id,'web'); assert.equal(h.w.document.querySelector('[data-cart-count]').textContent,'1');
});
