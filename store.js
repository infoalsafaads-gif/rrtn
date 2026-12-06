/* AL SAFA services, persistent selection and quotation requests. No payment is taken. */
(() => {
  "use strict";

  const MAX_ITEMS = 50, MAX_QUANTITY = 99, STORAGE_KEY = "safa.service-cart.v1";
  const CATEGORIES = ["design", "web", "video", "marketing", "print", "other"];
  const CURRENCIES = ["ILS", "USD", "SAR"];
  const normalizeDigits = value => String(value || "").replace(/[٠-٩۰-۹]/g, ch => String("٠١٢٣٤٥٦٧٨٩".includes(ch) ? "٠١٢٣٤٥٦٧٨٩".indexOf(ch) : "۰۱۲۳۴۵۶۷۸۹".indexOf(ch)));
  const normalizePhone = value => normalizeDigits(value).replace(/[\s().-]/g, "");
  const normalizeSearch = value => String(value || "").toLowerCase().normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي");
  const validHTTPS = value => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; } };

  function normalizeService(row) {
    if (!row || typeof row.id !== "string" || !row.id.trim() || row.id.length > 100 || row.is_active === false || row.personal_visible === false) return null;
    const inferred = ({graphic:"design", identity:"design", uiux:"web", web:"web", video:"video", marketing:"marketing", print:"print"})[row.id] || "other";
    const candidatePrice = row.price === null || row.price === undefined || row.price === "" ? null : Number(row.price);
    const price = Number.isFinite(candidatePrice) && candidatePrice >= 0 && candidatePrice <= 1e9 ? Math.round(candidatePrice * 100) / 100 : null;
    const mode = ["fixed", "from"].includes(row.pricing_mode) && price !== null ? row.pricing_mode : "quote";
    return {
      id: row.id, title: String(row.title || row.title_en || row.id).slice(0, 180), title_en: String(row.title_en || "").slice(0, 180),
      description: String(row.description || ""), description_en: String(row.description_en || ""),
      category: CATEGORIES.includes(row.category) ? row.category : inferred,
      price: mode === "quote" ? null : price, pricing_mode: mode,
      currency: CURRENCIES.includes(row.currency) ? row.currency : "ILS",
      billing_period: row.billing_period === "monthly" ? "monthly" : "one_time",
      delivery_days: Number.isInteger(Number(row.delivery_days)) && Number(row.delivery_days) >= 1 && Number(row.delivery_days) <= 365 ? Number(row.delivery_days) : null,
      image_url: validHTTPS(row.image_url), sort_order: Number(row.sort_order) || 0
    };
  }

  function normalizeCart(value) {
    const items = Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
    const result = [];
    for (const item of items) {
      if (!item || typeof item.id !== "string" || !item.id.trim() || item.id.length > 100) continue;
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) continue;
      const found = result.find(x => x.id === item.id);
      if (found) found.quantity = Math.min(MAX_QUANTITY, found.quantity + quantity);
      else if (result.length < MAX_ITEMS) result.push({id:item.id, quantity:Math.min(MAX_QUANTITY, quantity)});
    }
    return result;
  }

  function cartItems(cart, catalog) {
    const map = new Map(catalog.map(row => [row.id, row]));
    return normalizeCart(cart).map(item => ({...item, service:map.get(item.id)})).filter(item => item.service);
  }

  function totalsFor(items) {
    const groups = new Map();
    let quoteCount = 0, fromCount = 0, quantity = 0;
    for (const item of items) {
      quantity += item.quantity;
      const service = item.service;
      if (service.pricing_mode === "quote" || service.price === null) { quoteCount += item.quantity; continue; }
      if (service.pricing_mode === "from") fromCount += item.quantity;
      const period = service.billing_period === "monthly" ? "monthly" : "one_time";
      const groupKey = service.currency + ":" + period;
      const group = groups.get(groupKey) || {currency:service.currency, billing_period:period, minor:0, hasFrom:false};
      group.minor += Math.round(service.price * 100) * item.quantity;
      group.hasFrom ||= service.pricing_mode === "from";
      groups.set(groupKey, group);
    }
    return {groups:[...groups.values()].map(x => ({currency:x.currency, billing_period:x.billing_period, amount:x.minor / 100, hasFrom:x.hasFrom})), quoteCount, fromCount, quantity};
  }

  function orderMetadata(items) {
    return "\n\nService cart — quotation request\n" + items.map(({id, quantity, service}) => {
      const pricing = service.pricing_mode === "quote" ? "quote" : `${service.pricing_mode}: ${service.price.toFixed(2)} ${service.currency} / unit`;
      return `${id} × ${quantity} | ${pricing}`;
    }).join("\n") + "\nFinal scope and price require confirmation. No payment taken.";
  }

  function buildRequest(fields, items, id) {
    const name = String(fields.name || "").trim(), phone = normalizePhone(fields.phone);
    const email = String(fields.email || "").trim(), company = String(fields.company || "").trim(), notes = String(fields.details || "").trim();
    if (!name || name.length > 100) throw Error("name");
    if (!/^\+?\d{7,15}$/.test(phone)) throw Error("phone");
    if (email && (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw Error("email");
    if (company.length > 120) throw Error("company");
    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS || new Set(items.map(x => x.id)).size !== items.length || items.some(x => !x.service || !Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > MAX_QUANTITY)) throw Error("cart");
    const details = notes || "طلب خدمات من المتجر / Service store request.";
    if (details.length > 2000) throw Error("details");
    const order_items = items.map(({id:service_id,quantity,service}) => ({service_id,quantity,unit_price:service.price,currency:service.currency,pricing_mode:service.pricing_mode,billing_period:service.billing_period || "one_time"}));
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw Error("reference");
    // The server binds the customer and status and reconstructs names and totals.
    return {id, name, phone, email:email || null, company:company || null, details, services:[], order_items};
  }

  const core = {normalizeDigits, normalizePhone, normalizeSearch, validHTTPS, normalizeService, normalizeCart, cartItems, totalsFor, orderMetadata, buildRequest, MAX_ITEMS, MAX_QUANTITY, STORAGE_KEY};
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (typeof document === "undefined") return;

  const API = "https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/";
  const PUBLIC_KEY = "sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw";
  const documentRoot = document.documentElement;
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const english = () => documentRoot.lang === "en";
  const text = (ar, en) => english() ? en : ar;
  const label = row => english() ? row.title_en || row.title : row.title;
  const description = row => english() ? row.description_en || row.description : row.description;
  const categoryNames = {design:["التصميم والهوية", "Design & identity"], web:["المواقع والواجهات", "Web & interfaces"], video:["الفيديو والمونتاج", "Video & editing"], marketing:["التسويق والإعلانات", "Marketing & ads"], print:["الطباعة والتوزيع", "Print & distribution"], other:["خدمات أخرى", "Other services"]};
  const categoryLabel = category => text(...(categoryNames[category] || categoryNames.other));
  const money = (amount, currency) => new Intl.NumberFormat(english() ? "en" : "ar", {style:"currency", currency, maximumFractionDigits:2}).format(amount);
  const node = (tag, className, value) => { const item = document.createElement(tag); if (className) item.className = className; if (value !== undefined) item.textContent = value; return item; };
  const button = (title, className, action) => { const item = node("button", className, title); item.type = "button"; if (action) item.addEventListener("click", action); return item; };
  const priceLabel = row => (row.pricing_mode === "quote" ? text("حسب تفاصيل مشروعك", "Quoted for your project") : (row.pricing_mode === "from" ? text("يبدأ من ", "From ") : "") + money(row.price, row.currency)) + (row.billing_period === "monthly" ? text(" / شهر", " / month") : "");
  const currentItems = () => cartItems(state.cart, state.catalog);
  const priceSignature = row => JSON.stringify([row.price, row.pricing_mode, row.currency, row.billing_period]);
  const state = {catalog:[], cart:[], category:"all", query:"", loaded:false, loading:true, loadError:false, cartNotice:"", refreshing:false, sending:false, draft:{}, attempt:null, selectedService:null};
  try { state.cart = normalizeCart(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")); } catch { state.cart = []; }

  let toastTimeout;
  const toast = node("div", "store-toast");
  toast.setAttribute("role", "status"); toast.setAttribute("aria-live", "polite"); toast.hidden = true; document.body.append(toast);
  function announce(message) {
    clearTimeout(toastTimeout); toast.textContent = message; toast.hidden = false;
    toastTimeout = setTimeout(() => { toast.hidden = true; }, 4800);
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({version:1, items:state.cart})); } catch { /* The selection remains available in this tab if storage is unavailable. */ }
    updateBadges();
    document.dispatchEvent(new CustomEvent("safa:cartchange", {detail:{quantity:state.cart.reduce((sum, item) => sum + item.quantity, 0), distinct:state.cart.length}}));
  }
  function updateBadges() {
    const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    all("[data-cart-count]").forEach(item => { item.textContent = String(count); item.dataset.empty = String(count === 0); });
    all("[data-cart-open]").forEach(item => item.setAttribute("aria-label", text(`افتح سلة الخدمات، ${count} عنصر`, `Open service cart, ${count} items`)));
  }

  function restoreFocus(prior, container = document) {
    if (!prior) return;
    let next = prior.isConnected && !prior.closest("dialog:not([open])") ? prior : null;
    if (!next) {
      const cartRow = prior.closest("[data-cart-item]"), serviceCard = prior.closest("[data-service-id]");
      if (cartRow) {
        const rows = [...container.querySelectorAll("[data-cart-item]")];
        const index = [...(cartRow.parentElement?.children || [])].indexOf(cartRow);
        const row = rows.find(item => item.dataset.cartItem === cartRow.dataset.cartItem) || rows[Math.min(Math.max(index, 0), rows.length - 1)];
        next = row && [...row.querySelectorAll("[data-cart-control]")].find(item => item.dataset.cartControl === prior.dataset.cartControl);
        if (next?.disabled) next = row.querySelector(".quantity-input");
        next ||= container.querySelector(".cart-empty button, .dialog-close");
      } else if (serviceCard) {
        const card = [...container.querySelectorAll("[data-service-id]")].find(item => item.dataset.serviceId === serviceCard.dataset.serviceId);
        next = card && [...card.querySelectorAll("[data-service-control]")].find(item => item.dataset.serviceControl === prior.dataset.serviceControl);
        next ||= $("#serviceSearch") || $("[data-cart-open]");
      } else if (prior.matches(".service-filter")) {
        next = [...container.querySelectorAll(".service-filter")].find(item => item.dataset.category === prior.dataset.category) || container.querySelector(".service-filter");
      } else if (prior.matches(".dialog-close, [data-checkout]")) {
        next = prior.matches(".dialog-close") ? container.querySelector(".dialog-close") : container.querySelector("[data-checkout]:not([disabled])") || container.querySelector(".dialog-close");
      }
    }
    if (next && !next.disabled && !next.closest("dialog:not([open])")) next.focus({preventScroll:true});
  }

  function makeDialog(id, className) {
    const dialog = node("dialog", className); dialog.id = id;
    dialog.addEventListener("close", () => {
      if (!all("dialog[open]").length) document.body.classList.remove("dialog-open");
      if (!all("dialog[open]").length) restoreFocus(dialog.returnFocus);
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog || state.sending && dialog.id === "checkoutDialog") return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener("cancel", event => { if (state.sending && dialog.id === "checkoutDialog") event.preventDefault(); });
    document.body.append(dialog); return dialog;
  }
  const serviceDialog = makeDialog("serviceDialog", "service-dialog");
  const cartDialog = makeDialog("cartDialog", "cart-dialog");
  const checkoutDialog = makeDialog("checkoutDialog", "checkout-dialog");
  function showDialog(dialog) {
    const open = all("dialog[open]");
    dialog.returnFocus = open.find(item => item.contains(document.activeElement))?.returnFocus || document.activeElement;
    for (const other of open) if (other !== dialog) other.close();
    document.body.classList.add("dialog-open");
    if (!dialog.open) dialog.showModal();
    dialog.querySelector("[autofocus], .dialog-close, input, button")?.focus({preventScroll:true});
  }
  function dialogHead(dialog, title, subtitle) {
    const header = node("header", "dialog-head"), copy = node("div", "dialog-heading");
    const heading = node("h2", "", title); heading.id = dialog.id + "Title";
    dialog.setAttribute("aria-labelledby", heading.id); copy.append(heading);
    if (subtitle) copy.append(node("p", "", subtitle));
    const close = button("×", "dialog-close", () => { if (!state.sending || dialog !== checkoutDialog) dialog.close(); });
    close.setAttribute("aria-label", text("إغلاق", "Close"));
    header.append(copy, close); return header;
  }

  // Original, lightweight service-specific editorial illustrations; custom CMS uploads take precedence.
  const serviceArtwork = Object.freeze({"5a07857f-f894-4953-9cd5-888b3c6fb8ee":[0,"POST DESIGN"],"a94ce5c7-7e4f-4eb8-b884-03df30ab52b4":[1,"12 POST PACK"],"67937f96-631c-4860-9c73-8491ce8fe216":[2,"CAROUSEL"],"9aada094-4b0f-4351-bca0-ad5f4f342ab9":[3,"LOGO DESIGN"],"701c226b-1480-4f8e-be6a-11d1299bd2e9":[4,"BRAND IDENTITY"],"02ccb20d-dac4-4656-9ec1-b5a4cee0f5e2":[5,"BRAND REFRESH"],"0609539d-c6a6-413b-864c-b4783a71eaa4":[6,"EDITABLE TEMPLATES"],"21a875e8-fca2-408c-a137-88dd956ae5c2":[7,"THUMBNAIL"],"d1764e5f-be9c-407c-8422-d133d8f8d524":[8,"BUSINESS CARD"],"422ef23e-cdda-45c2-88f1-262a58c8ccb3":[9,"BROCHURE"],"96c83564-e4f2-4e1a-8acb-23541b9551bc":[10,"PACKAGING"],"be4c9d54-acd4-4dc4-8f58-82a4d1b5480f":[11,"COMPANY PROFILE"],"2294ed67-002c-428a-a4da-8f71bf5450d8":[12,"REELS EDITING"],"113254b0-2bd2-41c2-b226-d54ca706455b":[13,"PROMO VIDEO"],"ffc3480e-66d7-4b06-af5d-019caf4d5ee6":[14,"MOTION GRAPHICS"],"957a46bd-6500-4457-8eaa-19304be9c0f5":[15,"LOGO ANIMATION"],"671dcf6b-f68a-4b32-bb98-cc00cdf7b6a7":[16,"AI VIDEO"],"58ef8db7-c995-47d3-91ef-5a356c3e78cf":[17,"4 REELS PACK"],"c418fbe5-9505-4bd2-806d-64d492d6b8f5":[18,"SOCIAL MANAGEMENT"],"89a5a3bb-f1ba-4de4-92a9-135ceeef064a":[19,"CONTENT PLAN"],"7185605c-dd88-4d73-aa84-a1cc38c9c2d9":[20,"SOCIAL COPY"],"3aa2f864-d5db-483a-9b29-dbc03d22144e":[21,"CAMPAIGN SETUP"],"437e03dd-842b-4699-8bfc-b97a83b75788":[22,"CAMPAIGN MANAGEMENT"],"06481350-463e-4de1-bc96-c8bc0882001e":[23,"SEO AUDIT"],"f0c08e0e-69bc-41cd-bc5f-d0e7003d2ec1":[24,"ON-PAGE SEO"],"fa5fb2a1-93ed-4cb4-b4fc-415a841d9f58":[25,"WEBSITE COPY"],"afc54de0-cf67-41ea-897f-6470ee6f337e":[26,"UI / UX"],"9cc67c34-70a2-4ef7-b5b7-3e0a0c597ce4":[27,"LANDING UI"],"bdd2b004-a7c4-435a-979e-a55629b515cd":[28,"UX REVIEW"],"48b15f9e-f580-414b-afa3-465eae21a812":[29,"MOBILE APP"],"7761629d-f5f2-4bcf-8186-6720ef06407b":[30,"DASHBOARD"],"440aece4-84f8-4a0d-b950-c7f191bb7480":[31,"LANDING BUILD"],"bad30f19-9699-42c8-8a34-55df9a0d78b0":[32,"WEB DEVELOPMENT"],"dbbac730-fc5d-4d51-8f89-c76bbe648a59":[33,"WEBSITE REDESIGN"],"9627c779-9b34-4ce9-98be-ff8dbb43264b":[34,"E-COMMERCE"],"9443bb2f-94f6-4832-92ee-8832284e1f8c":[35,"BOOKING SYSTEM"],"3ee84ff6-3504-4f72-befc-a3853f9c09f6":[36,"RESPONSIVE DESIGN"],"d14acc48-d0a4-4920-863e-7545568f822a":[37,"WEB MAINTENANCE"],"e4546d1b-d558-401a-8238-e4d19b0cd9ee":[38,"AUTOMATION"],"79a08b6c-9344-4da6-86e0-9143c6bb6c4e":[39,"AI ASSISTANT"]});
  function uniqueServiceArt(row) {
    const entry = serviceArtwork[row.id]; if (!entry) return "";
    const [i, name] = entry;
    const palettes = [["#F9B6A6","#261C38","#fff7ea"],["#DDD0FC","#30225A","#FDFBFF"],["#D9E7B7","#23392F","#FDFCF1"],["#F3CF75","#282B3D","#FFF8E3"],["#9BD9E7","#19384E","#F2FCFF"],["#EBC1DB","#472440","#FFF6FB"],["#B9C6FA","#242B64","#F5F7FF"],["#F4A182","#442B26","#FFF5E8"]];
    const [bg, ink, paper] = palettes[i % palettes.length];
    const r = (x,y,w,h,fill=paper,rx=12,stroke="none") => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="2"/>';
    const circle = (x,y,r,fill=ink) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
    const line = (x,y,w,fill=ink) => r(x,y,w,8,fill,4);
    const play = (x,y) => '<path d="M'+(x-13)+' '+(y-20)+'l35 20-35 20z" fill="'+paper+'"/>';
    const card = (x,y,w,h,k=0) => r(x,y,w,h,paper,14,ink)+r(x+13,y+13,w-26,h*.52,k%2?bg:ink,8)+circle(x+w*.68,y+h*.34,h*.12,k%2?ink:bg)+line(x+14,y+h*.72,w*.53)+line(x+14,y+h*.83,w*.33,bg);
    const phone = (x,y,w=126,h=232,k=0) => r(x,y,w,h,ink,20)+r(x+8,y+11,w-16,h-22,paper,14)+r(x+16,y+32,w-32,h*.49,k%2?bg:ink,8)+circle(x+w*.6,y+h*.35,w*.18,k%2?ink:bg)+line(x+17,y+h*.72,w*.53)+line(x+17,y+h*.81,w*.38,bg);
    const windowUI = (x,y,w=350,h=225,k=0) => r(x,y,w,h,paper,16,ink)+r(x,y,w,34,ink,12)+[0,1,2].map(j=>circle(x+18+j*14,y+17,4,bg)).join("")+r(x+16,y+50,w*.29,h-66,bg,8)+line(x+w*.36,y+61,w*.52)+line(x+w*.36,y+80,w*.38,bg)+r(x+w*.36,y+105,w*.58,h-122,k%2?bg:ink,8);
    const bars = (x,y,w=270,h=150) => Array.from({length:6},(_,j)=>r(x+j*(w/6),y+h-(34+((j*37+i*19)%110)),w/8,34+((j*37+i*19)%110),j%2?bg:ink,5)).join("");
    const grid = (x,y,cols,rows,w,h) => Array.from({length:cols*rows},(_,j)=>r(x+(j%cols)*(w+7),y+Math.floor(j/cols)*(h+7),w,h,j%3===0?ink:j%3===1?paper:bg,5,ink)).join("");
    const symbol = (x,y,s=1) => '<g transform="translate('+x+' '+y+') scale('+s+')"><path d="M0-74 64-37 64 37 0 74-64 37-64-37Z" fill="'+ink+'"/><path d="M0-44 38 22-38 22Z" fill="'+paper+'"/><circle cx="0" cy="8" r="10" fill="'+bg+'"/></g>';
    const timeline = (x,y) => r(x,y,392,84,paper,10,ink)+[0,1,2].map((j)=>r(x+12+j*38,y+12,29,9,ink,3)).join("")+Array.from({length:7},(_,j)=>r(x+12+j*52,y+31,45,16,j%2?bg:ink,3)).join("")+Array.from({length:5},(_,j)=>r(x+12+j*73,y+53,65,15,j%2?ink:bg,3)).join("");
    let scene="";
    switch(i){
      case 0: scene=card(166,71,210,237)+card(400,116,164,180,1);break;
      case 1: scene=grid(184,74,4,3,108,77);break;
      case 2: scene=[0,1,2].map(j=>card(145+j*153,95+j*13,146,183,j)).join("");break;
      case 3: scene=symbol(400,190,1.65)+circle(200,270,22)+circle(600,110,22,paper);break;
      case 4: scene=r(147,86,260,232,ink)+symbol(277,202,.85)+card(432,86,204,133,1)+r(432,234,98,84,paper)+r(538,234,98,84,bg,8,ink);break;
      case 5: scene=symbol(236,192,1.05)+'<path d="M330 192h120l-25-25m25 25-25 25" fill="none" stroke="'+ink+'" stroke-width="9"/>'+symbol(550,192,1.3);break;
      case 6: scene=windowUI(156,87,488,245,1)+grid(357,195,3,2,73,52);break;
      case 7: scene=r(142,84,516,258,ink,18)+circle(300,202,81,bg)+r(410,144,174,33,paper,5)+r(410,191,125,28,paper,5)+play(608,294);break;
      case 8: scene='<g transform="rotate(-10 400 220)">'+r(188,104,292,166,ink,9)+symbol(334,185,.52)+r(327,197,292,166,paper,9,ink)+line(350,232,157)+line(350,260,105,bg)+line(350,292,190)+'</g>';break;
      case 9: scene=r(170,72,230,270,paper,5,ink)+r(400,72,230,270,ink,5)+r(190,94,188,98,bg,3)+[0,1,2,3].map(j=>line(190,210+j*24,160-j*18)).join("")+symbol(515,204,1);break;
      case 10: scene=r(238,130,130,213,ink,8)+r(250,148,105,117,paper,3)+symbol(302,205,.45)+r(415,80,146,263,paper,17,ink)+r(429,155,118,101,bg,6)+symbol(488,205,.48);break;
      case 11: scene=r(180,82,214,250,ink,5)+symbol(286,189,.75)+r(406,82,214,250,paper,5,ink)+line(430,110,160)+bars(430,150,168,130);break;
      case 12: scene=phone(226,65,148,274)+timeline(395,221)+r(399,77,227,127,ink)+play(512,140);break;
      case 13: scene=r(168,70,464,207,ink)+circle(400,170,50,bg)+play(400,170)+timeline(205,285);break;
      case 14: scene=[0,1,2,3].map(j=>circle(215+j*122,190+(j%2)*30,55+j*4,j%2?paper:ink)).join("")+'<path d="M155 286Q350 52 650 270" fill="none" stroke="'+ink+'" stroke-width="5" stroke-dasharray="10 13"/>';break;
      case 15: scene=[0,1,2].map(j=>symbol(210+j*190,200,.56+j*.3)).join("")+line(180,315,440);break;
      case 16: scene=r(178,80,444,242,ink,18)+circle(330,202,85,bg)+circle(450,184,60,paper)+symbol(536,230,.62)+play(400,205);break;
      case 17: scene=[0,1,2,3].map(j=>phone(124+j*145,89+(j%2)*15,128,236,j)).join("");break;
      case 18: scene=windowUI(160,75,480,254,1)+bars(355,168,246,124);break;
      case 19: scene=r(180,72,440,268,paper,15,ink)+r(180,72,440,49,ink,12)+grid(207,145,7,4,47,36);break;
      case 20: scene=r(176,80,448,253,paper,16,ink)+[0,1,2,3,4].map(j=>line(210,123+j*36,310-(j%3)*43)).join("")+circle(580,284,29,bg);break;
      case 21: scene=[104,73,39].map((v,j)=>'<circle cx="400" cy="200" r="'+v+'" fill="'+(j%2?paper:ink)+'"/>').join("")+'<path d="M400 200l126-116" stroke="'+bg+'" stroke-width="12"/>'+circle(400,200,12,bg);break;
      case 22: scene=r(160,75,480,260,paper,14,ink)+line(188,105,180)+bars(201,165,370,140);break;
      case 23: scene=windowUI(150,90,345,222,1)+'<circle cx="535" cy="205" r="83" fill="none" stroke="'+ink+'" stroke-width="17"/><path d="M595 270l64 64" stroke="'+ink+'" stroke-width="22" stroke-linecap="round"/>';break;
      case 24: scene=windowUI(154,83,492,251)+[0,1,2].map(j=>circle(580,151+j*56,15,bg)).join("");break;
      case 25: scene=r(180,82,440,250,paper,8,ink)+r(205,105,140,90,bg,5)+[0,1,2,3,4].map(j=>line(j<3?368:205,120+j*35,j<3?180-j*15:340)).join("");break;
      case 26: scene=windowUI(150,75,351,245)+phone(505,107,125,225,1);break;
      case 27: scene=windowUI(178,74,444,267,1)+r(365,132,213,70,ink,8)+line(378,230,165);break;
      case 28: scene=windowUI(150,84,365,244,1)+[0,1,2].map(j=>circle(560,130+j*72,26,ink)).join("")+circle(560,130,10,bg);break;
      case 29: scene=phone(208,76,138,252)+phone(365,55,150,275,1)+phone(526,103,113,216);break;
      case 30: scene=windowUI(152,69,496,267,1)+bars(352,178,249,123);break;
      case 31: scene=windowUI(163,73,474,253)+r(385,156,200,133,ink,7)+'<path d="M455 192l-26 24 26 24m65-48 26 24-26 24m-28-53-18 58" fill="none" stroke="'+paper+'" stroke-width="8"/>';break;
      case 32: scene=windowUI(120,80,416,250,1)+phone(550,122,120,216);break;
      case 33: scene=windowUI(118,94,244,196)+windowUI(439,74,244,246,1)+'<path d="M375 190h48l-14-14m14 14-14 14" fill="none" stroke="'+ink+'" stroke-width="6"/>';break;
      case 34: scene=windowUI(141,71,518,265,1)+grid(348,180,3,2,88,55);break;
      case 35: scene=r(170,79,460,255,paper,14,ink)+r(170,79,460,43,ink,10)+grid(199,149,7,4,49,33)+circle(427,209,13,bg);break;
      case 36: scene=windowUI(125,79,402,244)+phone(549,112,117,220,1);break;
      case 37: scene=windowUI(161,78,478,253,1)+circle(517,222,69,ink)+'<path d="M490 222l20 20 38-48" stroke="'+paper+'" stroke-width="12" stroke-linecap="round" fill="none"/>';break;
      case 38: scene=[0,1,2,3].map(j=>r(135+j*139,150+(j%2)*34,102,80,j%2?paper:ink,14,ink)).join("")+'<path d="M237 190H274m102 34h37m102-34h37" stroke="'+ink+'" stroke-width="8" stroke-dasharray="8 6"/>';break;
      case 39: scene=r(174,84,452,249,paper,20,ink)+r(203,112,261,60,ink,24)+r(329,194,266,60,bg,24)+r(203,274,195,33,ink,14)+[0,1,2].map(j=>circle(224+j*15,290,4,paper)).join("");break;
    }
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520"><rect width="800" height="520" fill="'+bg+'"/><circle cx="730" cy="30" r="155" fill="'+paper+'" opacity=".28"/><circle cx="50" cy="402" r="138" fill="'+paper+'" opacity=".22"/><path d="M42 43h716M42 402h716" stroke="'+ink+'" stroke-opacity=".35"/><text x="43" y="31" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="'+ink+'" letter-spacing="2">AL SAFA / STUDIO</text><text x="756" y="31" text-anchor="end" font-family="Arial,sans-serif" font-size="13" fill="'+ink+'">'+String(i+1).padStart(2,"0")+' / 40</text>'+scene+'<text x="43" y="463" font-family="Arial,sans-serif" font-size="34" font-weight="900" letter-spacing="-1" fill="'+ink+'">'+name+'</text><text x="45" y="490" font-family="Arial,sans-serif" font-size="12" letter-spacing="2" fill="'+ink+'">ILLUSTRATIVE SERVICE CONCEPT</text></svg>';
    return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  }
  function serviceImage(row) {
    const title = [row.title, row.title_en].join(" ");
    const art = /social|سوشيال|كاروسيل|Canva|مصغرة/i.test(title) ? "social" : /identity|هويات|هوية|شعار/i.test(title) ? "branding" : ({design:"branding",web:"web",video:"video",marketing:"marketing",print:"print",other:"web"})[row.category];
    const fallback = "/assets/catalog-" + art + ".webp";
    const custom = row.image_url && !/^https:\/\/alsafa\.online\/assets\/catalog-(?:social|branding|web|video|marketing|print)\.webp(?:\?.*)?$/i.test(row.image_url);
    const concept = uniqueServiceArt(row);
    // Pexels stock photography, for service illustration rather than claims of completed work.
    const photoIds = [15525898,8367791,38840595,9617887,7598073,33206540,8546658,11748185,6620968,4968672,9594430,6592356,8100060,33899322,40813002,36786131,37893943,6802994,7634159,5417639,4968504,6016365,5466250,12969403,34804005,38840587,196645,29509500,20251480,5926389,34069,36496927,37880101,34804016,4464482,17668838,34804019,34803966,3888149,30530419];
    const photoId = photoIds[serviceArtwork[row.id]?.[0]];
    const photo = photoId ? "https://images.pexels.com/photos/"+photoId+"/pexels-photo-"+photoId+".jpeg?auto=compress&cs=tinysrgb&w=960" : "";
    const image = node("img", ""); image.referrerPolicy = "no-referrer";
    image.src = custom ? row.image_url : (photo || concept || row.image_url || fallback);
    image.alt = text("صورة توضيحية لخدمة ", "Illustrative image for ") + label(row); image.loading = "lazy"; image.decoding = "async"; image.width = 1536; image.height = 1024;
    image.addEventListener("error", () => { image.src = concept || fallback; }, {once:true});
    return image;
  }
  function addService(id) {
    if (state.sending || state.refreshing) return;
    if (!state.catalog.some(row => row.id === id)) return;
    const item = state.cart.find(row => row.id === id);
    if (!item && state.cart.length >= MAX_ITEMS) { announce(text("يمكن جمع 50 خدمة مختلفة في الطلب الواحد.", "You can select up to 50 different services per request.")); return; }
    if (item?.quantity >= MAX_QUANTITY) { announce(text("الحد الأقصى 99 وحدة من كل خدمة.", "The maximum is 99 units per service.")); return; }
    if (item) item.quantity++; else state.cart.push({id, quantity:1});
    state.cartNotice = ""; persist(); renderCatalog();
    if (cartDialog.open) renderCart();
    announce(text("أُضيفت الخدمة إلى سلّتك.", "Service added to your cart."));
  }
  function serviceCard(row) {
    const card = node("article", "service-card"); card.dataset.category = row.category; card.dataset.serviceId = row.id;
    const cover = button("", "service-cover", () => openService(row.id)); cover.dataset.serviceControl = "cover"; cover.setAttribute("aria-label", text("تفاصيل ", "Details for ") + label(row)); cover.append(serviceImage(row));
    cover.append(node("span", "concept-badge", text("نموذج توضيحي", "Illustrative concept")));
    const body = node("div", "service-body");
    body.append(node("span", "service-category", categoryLabel(row.category)), node("h3", "", label(row)), node("p", "service-description", description(row)));
    const price = node("div", "service-price", priceLabel(row));
    if (row.delivery_days) price.append(node("small", "service-delivery", text(`مدة تقديرية: ${row.delivery_days} أيام`, `Estimated delivery: ${row.delivery_days} days`)));
    body.append(price);
    const actions = node("div", "service-actions");
    const details = button(text("التفاصيل", "Details"), "btn btn-secondary", () => openService(row.id));
    const add = button(text("أضف للسلة", "Add to cart"), "btn btn-primary", () => addService(row.id));
    details.dataset.serviceControl = "details"; add.dataset.serviceControl = "add";
    add.dataset.addService = row.id; add.setAttribute("aria-label", text("أضف إلى السلة: ", "Add to cart: ") + label(row));
    const qty = state.cart.find(item => item.id === row.id)?.quantity;
    if (qty) { add.classList.add("is-in-cart"); add.append(node("span", "service-in-cart", " (" + qty + ")")); }
    actions.append(details, add); body.append(actions); card.append(cover, body); return card;
  }
  function renderCatalog() {
    const grid = $("#serviceGrid"), filters = $("#serviceFilters"), count = $("#serviceCount"), featured = $("#storeFeatured");
    const prior = [grid, filters, featured].some(container => container?.contains(document.activeElement)) ? document.activeElement : null;
    updateBadges();
    if (filters) {
      filters.replaceChildren();
      const categories = ["all", ...CATEGORIES.filter(category => state.catalog.some(row => row.category === category))];
      if (!categories.includes(state.category)) state.category = "all";
      for (const category of categories) {
        const total = category === "all" ? state.catalog.length : state.catalog.filter(row => row.category === category).length;
        const control = button((category === "all" ? text("كل الخدمات", "All services") : categoryLabel(category)) + " · " + total, "service-filter", () => { state.category = category; renderCatalog(); });
        control.dataset.category = category; control.setAttribute("aria-pressed", String(state.category === category)); filters.append(control);
      }
    }
    const matching = state.catalog.filter(row => (state.category === "all" || row.category === state.category) && normalizeSearch([row.title, row.title_en, row.description, row.description_en, ...categoryNames[row.category]].join(" ")).includes(normalizeSearch(state.query)));
    if (count) count.textContent = state.loading && !state.loaded ? text("جارٍ تحميل الخدمات…", "Loading services…") : state.loadError && !state.loaded ? text("تعذر تحميل الخدمات.", "Services could not be loaded.") : text(`${matching.length} خدمة تناسب مشروعك`, `${matching.length} services for your project`);
    if (grid) {
      grid.replaceChildren(); grid.setAttribute("aria-busy", String(state.loading));
      if (state.loading && !state.loaded) grid.append(node("p", "store-status", text("جارٍ تحميل الخدمات…", "Loading the service catalog…")));
      else if (state.loadError && !state.loaded) {
        const empty = node("div", "store-empty"); empty.append(node("h3", "", text("الخدمات غير متاحة مؤقتاً", "The catalog is temporarily unavailable")), node("p", "", text("حاول مرة أخرى أو تواصل معي لترتيب طلبك.", "Try again or contact me to discuss your project.")), button(text("حاول مجدداً", "Try again"), "btn btn-secondary", () => loadInitial())); grid.append(empty);
      } else if (!matching.length) {
        const empty = node("div", "store-empty"); empty.append(node("h3", "", state.catalog.length ? text("لا توجد خدمات مطابقة للبحث", "No matching services") : text("الخدمات قيد التحديث", "The catalog is being updated")), node("p", "", state.catalog.length ? text("جرّب كلمة ثانية أو استعرض كل الخدمات.", "Try another search or view all services.") : text("تواصل معي وخلّينا نحكي عن مشروعك.", "Contact me to discuss your project.")));
        if (state.catalog.length) empty.append(button(text("عرض كل الخدمات", "Show all services"), "btn btn-secondary", () => { state.query = ""; state.category = "all"; if ($("#serviceSearch")) $("#serviceSearch").value = ""; renderCatalog(); })); grid.append(empty);
      } else matching.forEach(row => grid.append(serviceCard(row)));
    }
    if (featured) { featured.replaceChildren(); state.catalog.slice(0, 3).forEach(row => featured.append(serviceCard(row))); }
    restoreFocus(prior);
  }
  function openService(id) {
    const row = state.catalog.find(item => item.id === id); if (!row) return; state.selectedService = id;
    serviceDialog.replaceChildren(dialogHead(serviceDialog, label(row), categoryLabel(row.category)));
    const body = node("div", "dialog-body service-detail"), cover = node("div", "service-detail-cover"); cover.append(serviceImage(row));
    body.append(cover, node("p", "service-detail-description", description(row)), node("p", "service-price", priceLabel(row)));
    if (row.delivery_days) body.append(node("p", "service-delivery", text(`مدة التنفيذ التقديرية ${row.delivery_days} أيام بعد تأكيد التفاصيل.`, `Estimated delivery is ${row.delivery_days} days after confirming the brief.`)));
    body.append(node("p", "service-note", text("اختر الكمية وأضف الخدمة إلى سلتك. أراجع تفاصيل مشروعك وأؤكد معك السعر ونطاق العمل قبل البدء.", "Add the service to your cart. I review your brief and confirm the scope and price with you before work begins.")));
    const actions = node("div", "service-actions"); actions.append(button(text("أضف للسلة", "Add to cart"), "btn btn-primary", () => addService(row.id)), button(text("عرض السلة", "View cart"), "btn btn-secondary", openCart)); body.append(actions); serviceDialog.append(body); showDialog(serviceDialog);
  }

  function drawTotals(items) {
    const box = node("div", "cart-totals"), totals = totalsFor(items);
    const title = totals.quoteCount ? text("مجموع الأسعار المحددة", "Subtotal of priced services") : totals.fromCount ? text("المجموع التقديري، يبدأ من", "Estimated subtotal, from") : text("مجموع أسعار الخدمات", "Service subtotal");
    if (totals.groups.length) {
      box.append(node("h3", "", title));
      for (const group of totals.groups) {
        const line = node("div", "cart-total-line"); line.append(node("span", "", group.billing_period === "monthly" ? text("خدمات شهرية", "Monthly services") : text("خدمات لمرة واحدة", "One-time services")), node("bdi", "", (group.hasFrom ? text("من ", "From ") : "") + money(group.amount, group.currency) + (group.billing_period === "monthly" ? text(" / شهر", " / month") : ""))); box.append(line);
      }
    }
    if (totals.quoteCount) box.append(node("p", "cart-quote-note", totals.groups.length ? text("تُضاف تكلفة الخدمات التي تحتاج تسعيراً بعد مراجعة التفاصيل.", "Services requiring a quote are priced after reviewing your brief.") : text("السعر يتحدد حسب تفاصيل مشروعك.", "Your quote depends on the project details.")));
    if (new Set(totals.groups.map(group => group.currency)).size > 1) box.append(node("p", "cart-currency-note", text("كل عملة معروضة منفصلة؛ لا يتم تحويل العملات.", "Each currency is shown separately; no currency conversion is applied.")));
    for (const currency of new Set(totals.groups.map(group => group.currency))) {
      const priced = totals.groups.filter(group => group.currency === currency);
      if (priced.some(group => group.billing_period === "monthly") && priced.some(group => group.billing_period === "one_time")) {
        const initial = priced.reduce((sum, group) => sum + Math.round(group.amount * 100), 0) / 100;
        const line = node("div", "cart-total-line cart-initial-total");
        line.append(node("span", "", text("إجمالي البداية (يشمل شهرًا واحدًا)", "Initial total (includes one month)")), node("bdi", "", (priced.some(group => group.hasFrom) ? text("من ", "From ") : "") + money(initial, currency)));
        box.append(line);
      }
    }
    if (totals.groups.some(group => group.billing_period === "monthly")) box.append(node("p", "cart-currency-note", text("المبلغ الشهري منفصل عن تكلفة الخدمات لمرة واحدة. لا يبدأ اشتراك أو تجديد تلقائي من هذا الطلب.", "Monthly fees are separate from one-time services. This request starts no subscription or automatic renewal.")));
    box.append(node("p", "cart-note", text("هذا طلب عرض سعر. أؤكد معك التفاصيل والسعر النهائي قبل التنفيذ، ولا يتم الدفع هنا.", "This is a quote request. I confirm the scope and final price with you before work starts. No payment is taken here.")));
    return box;
  }
  function setQuantity(id, quantity) {
    if (state.sending || state.refreshing) return;
    const item = state.cart.find(row => row.id === id); if (!item) return;
    const value = Number(normalizeDigits(quantity));
    if (!Number.isInteger(value) || value < 1 || value > MAX_QUANTITY) { announce(text("اختر كمية من 1 إلى 99.", "Choose a quantity from 1 to 99.")); renderCart(); return; }
    item.quantity = value; persist(); renderCart(); renderCatalog();
  }
  function renderCart() {
    const items = currentItems();
    const prior = cartDialog.open && cartDialog.contains(document.activeElement) ? document.activeElement : null;
    cartDialog.replaceChildren(dialogHead(cartDialog, text("سلة خدماتك", "Your service cart"), text("كل اللي يحتاجه مشروعك، في مكان واحد.", "Everything your project needs, in one place.")));
    const body = node("div", "dialog-body");
    if (state.cartNotice) { const notice = node("p", "store-status store-warning", state.cartNotice); notice.setAttribute("role", "status"); body.append(notice); }
    if (state.loading && !state.loaded) body.append(node("p", "store-status", text("جارٍ التحقق من خدمات السلة…", "Checking the services in your cart…")));
    else if (state.loadError && !state.loaded) { body.append(node("p", "store-status store-error", text("تعذر التحقق من خدمات السلة. اختياراتك محفوظة؛ حاول مجدداً.", "Your services could not be verified. Your selection is saved; please try again.")), button(text("حاول مجدداً", "Try again"), "btn btn-secondary", loadInitial)); }
    else if (!items.length) {
      const empty = node("div", "cart-empty"); empty.append(node("span", "cart-empty-icon", "+"), node("h3", "", text("خلّينا نبدأ بفكرة", "Start with an idea")), node("p", "", text("اختَر الخدمات المناسبة لمشروعك، وراح تلاقيها هون.", "Choose the services for your project and find them here.")), button(text("استكشف الخدمات", "Explore services"), "btn btn-primary", () => { cartDialog.close(); if ($("#services")) $("#services").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}); else location.href = "/services.html"; })); body.append(empty);
    } else {
      const list = node("div", "cart-items");
      for (const item of items) {
        const row = node("article", "cart-item"); row.dataset.cartItem = item.id;
        const image = serviceImage(item.service); image.className = "cart-item-image";
        const copy = node("div", "cart-item-copy"); copy.append(node("span", "service-category", categoryLabel(item.service.category)), node("h3", "", label(item.service)), node("p", "cart-item-price", priceLabel(item.service)));
        const controls = node("div", "cart-item-controls"), quantity = node("div", "quantity-control");
        const minus = button("−", "quantity-button", () => setQuantity(item.id, item.quantity - 1)); minus.disabled = item.quantity === 1; minus.setAttribute("aria-label", text("تقليل كمية ", "Decrease quantity of ") + label(item.service));
        const value = node("input", "quantity-input"); value.type = "number"; value.min = "1"; value.max = "99"; value.step = "1"; value.inputMode = "numeric"; value.value = item.quantity; value.setAttribute("aria-label", text("كمية ", "Quantity of ") + label(item.service)); value.addEventListener("change", () => setQuantity(item.id, value.value));
        const plus = button("+", "quantity-button", () => setQuantity(item.id, item.quantity + 1)); plus.disabled = item.quantity === MAX_QUANTITY; plus.setAttribute("aria-label", text("زيادة كمية ", "Increase quantity of ") + label(item.service));
        minus.dataset.cartControl = "decrease"; value.dataset.cartControl = "quantity"; plus.dataset.cartControl = "increase";
        quantity.append(minus, value, plus);
        const remove = button(text("إزالة", "Remove"), "cart-remove", () => { if (state.sending || state.refreshing) return; state.cart = state.cart.filter(x => x.id !== item.id); persist(); renderCart(); renderCatalog(); announce(text("أُزيلت الخدمة من السلة.", "Service removed from your cart.")); }); remove.setAttribute("aria-label", text("إزالة ", "Remove ") + label(item.service));
        remove.dataset.cartControl = "remove";
        controls.append(quantity, remove); copy.append(controls); row.append(image, copy); list.append(row);
      }
      body.append(list, drawTotals(items));
      const actions = node("div", "cart-footer");
      const checkout = button(state.refreshing ? text("جارٍ التحقق…", "Checking…") : text("اطلب عرض سعر", "Request a quote"), "btn btn-primary cart-checkout", openCheckout); checkout.disabled = state.refreshing; checkout.dataset.checkout = "";
      actions.append(checkout, button(text("أكمل اختيار خدماتك", "Continue exploring"), "btn btn-secondary", () => cartDialog.close())); body.append(actions);
    }
    cartDialog.append(body);
    restoreFocus(prior, cartDialog);
  }
  function openCart() { renderCart(); showDialog(cartDialog); }

  async function fetchCatalog() {
    const basic = "id,title,title_en,description,description_en,is_active,personal_visible,sort_order";
    const extended = basic + ",category,price,pricing_mode,currency,billing_period,delivery_days,image_url";
    const request = async fields => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(API + "services?select=" + fields + "&is_active=eq.true&personal_visible=eq.true&order=sort_order.asc&limit=100", {headers:{apikey:PUBLIC_KEY}, signal:controller.signal, cache:"no-store"});
        let data; try { data = await response.json(); } catch { throw Error("catalog"); }
        if (!response.ok) { const error = Error("catalog"); error.missingColumn = response.status === 400 && ["42703", "PGRST204"].includes(data?.code); throw error; }
        if (!Array.isArray(data)) throw Error("catalog");
        return data;
      } finally { clearTimeout(timer); }
    };
    let rows;
    try { rows = await request(extended); } catch (error) { if (!error.missingColumn) throw error; rows = await request(basic); }
    const ids = new Set();
    return rows.map(normalizeService).filter(row => { if (!row || ids.has(row.id)) return false; ids.add(row.id); return true; });
  }
  function applyCatalog(rows) {
    const previous = new Map(state.catalog.map(row => [row.id, row])), next = new Map(rows.map(row => [row.id, row]));
    const removed = state.cart.filter(item => !next.has(item.id));
    const changed = state.cart.filter(item => previous.has(item.id) && next.has(item.id) && priceSignature(previous.get(item.id)) !== priceSignature(next.get(item.id)));
    state.catalog = rows; state.cart = state.cart.filter(item => next.has(item.id)); state.loaded = true; state.loadError = false;
    document.dispatchEvent(new CustomEvent("safa:catalog", {detail:{count:rows.length}}));
    if (removed.length) state.cartNotice = text("بعض الخدمات لم تعد متاحة وأُزيلت من السلة. راجع اختياراتك قبل المتابعة.", "Some services are no longer available and were removed. Review your selection before continuing.");
    else if (changed.length) state.cartNotice = text("تغيّرت أسعار بعض الخدمات. الأسعار الحالية ظاهرة في السلة؛ راجعها قبل المتابعة.", "Some service prices have changed. Review the current prices before continuing.");
    persist(); renderCatalog(); if (cartDialog.open) renderCart();
    return {removed, changed};
  }
  async function loadInitial() {
    state.loading = true; state.loadError = false; renderCatalog(); if (cartDialog.open) renderCart();
    try { const changes = applyCatalog(await fetchCatalog()); if (changes.removed.length) announce(state.cartNotice); }
    catch { state.loadError = true; }
    finally { state.loading = false; renderCatalog(); if (cartDialog.open) renderCart(); }
  }

  function fieldsFromForm(form) { return Object.fromEntries(new FormData(form)); }
  function rememberDraft() { const form = $("#storeCheckoutForm"); if (form) state.draft = fieldsFromForm(form); }
  function formField(form, name, title, kind, maximum, required = false) {
    const wrap = node("label", "form-field" + (kind === "textarea" ? " form-field-wide" : ""));
    wrap.append(node("span", "", title));
    const input = node(kind === "textarea" ? "textarea" : "input", ""); input.name = name; input.id = "checkout-" + name;
    if (kind !== "textarea") input.type = kind;
    else input.rows = 4;
    input.maxLength = maximum; input.required = required; input.value = state.draft[name] || "";
    if (name === "name") input.autocomplete = "name";
    if (name === "phone") { input.autocomplete = "tel"; input.inputMode = "tel"; input.dir = "ltr"; }
    if (name === "email") { input.autocomplete = "email"; input.dir = "ltr"; }
    if (name === "company") input.autocomplete = "organization";
    wrap.append(input); form.append(wrap); return input;
  }
  function checkoutForm() {
    const items = currentItems();
    const profile = window.SafaAuth?.getState().profile;
    if (profile) for (const [field,value] of Object.entries({name:profile.full_name,phone:profile.contact_phone || profile.phone,email:profile.email,company:profile.company})) if (!state.draft[field] && value) state.draft[field] = value;
    checkoutDialog.replaceChildren(dialogHead(checkoutDialog, text("احكِ لي عن مشروعك", "Tell me about your project"), text("خطوة أخيرة لطلب عرض سعر يناسبك.", "One last step to request your project quote.")));
    const body = node("div", "dialog-body checkout-body"), summary = node("aside", "checkout-summary");
    summary.append(node("h3", "", text("خدماتك المختارة", "Your selected services")));
    const accountNotice = node("div", "checkout-account-note");
    if (window.SafaAuth?.getState().user) accountNotice.textContent = text("سيظهر هذا الطلب في حسابك لمتابعة حالته.", "This request will appear in your account so you can follow its status.");
    else { const link = node("a", "text-link", text("سجّل دخولك لتتابع طلباتك", "Sign in to track your requests")); link.href = "/account/?next=" + encodeURIComponent(location.pathname + "?cart=1"); accountNotice.append(link,node("p","",text("أو أكمل كزائر. اختيارات السلة محفوظة أثناء تسجيل الدخول.","Or continue as a guest. Your cart stays saved while you sign in."))); }
    summary.append(accountNotice);
    const list = node("ul", "checkout-services"); items.forEach(item => list.append(node("li", "", label(item.service) + " × " + item.quantity))); summary.append(list, drawTotals(items));
    const form = node("form", "checkout-form"); form.id = "storeCheckoutForm"; form.noValidate = true;
    formField(form, "name", text("اسمك *", "Your name *"), "text", 100, true);
    formField(form, "phone", text("رقم الهاتف / واتساب *", "Phone / WhatsApp *"), "tel", 25, true);
    formField(form, "email", text("البريد الإلكتروني (اختياري)", "Email (optional)"), "email", 150);
    formField(form, "company", text("اسم المشروع / الشركة (اختياري)", "Project / company (optional)"), "text", 120);
    const remaining = 2000;
    const notes = formField(form, "details", text("احكِ لي عن فكرتك (اختياري)", "Tell me about your idea (optional)"), "textarea", remaining);
    notes.placeholder = text("ما الفكرة؟ لمن موجّهة؟ وإذا كان لديك موعد مفضّل، أخبرني عنه.", "What are you creating, who is it for, and do you have a preferred deadline?");
    const privacy = node("p", "checkout-privacy form-field-wide", text("تظهر بيانات التواصل والخدمات والتفاصيل لإدارة الصفا لمتابعة طلبك. عند تسجيل الدخول يرتبط الطلب بحسابك.", "Your contact details, selected services and brief are shared with AL SAFA administration to follow up. Signed-in requests are linked to your account."));
    const error = node("p", "store-status store-error form-field-wide"); error.id = "storeCheckoutError"; error.setAttribute("role", "alert"); error.hidden = true;
    const action = node("div", "checkout-actions form-field-wide");
    const submit = node("button", "btn btn-primary", text("أرسل طلب عرض السعر", "Send quote request")); submit.type = "submit";
    const edit = button(text("تعديل السلة", "Edit cart"), "btn btn-secondary", () => { rememberDraft(); openCart(); });
    action.append(submit, edit); form.append(privacy, error, action);
    form.addEventListener("input", () => { state.draft = fieldsFromForm(form); });
    form.addEventListener("submit", submitRequest);
    body.append(summary, form); checkoutDialog.append(body);
  }
  async function openCheckout() {
    if (state.refreshing || state.sending || !state.cart.length) return;
    state.refreshing = true; renderCart();
    try {
      const changes = applyCatalog(await fetchCatalog());
      if (!cartDialog.open) return;
      if (changes.removed.length || changes.changed.length || !state.cart.length) { announce(state.cartNotice); return; }
      state.cartNotice = ""; checkoutForm(); showDialog(checkoutDialog);
    } catch {
      state.cartNotice = text("تعذر التحقق من الخدمات والأسعار الحالية. اختياراتك محفوظة؛ حاول مجدداً.", "Current services and pricing could not be verified. Your selection is saved; try again."); announce(state.cartNotice);
    } finally { state.refreshing = false; if (cartDialog.open) renderCart(); }
  }

  function validationMessage(code) {
    const messages = {
      name:["أدخل اسمك، بحد أقصى 100 حرف.", "Enter your name, up to 100 characters."],
      phone:["أدخل رقم هاتف صحيحاً من 7 إلى 15 رقماً.", "Enter a valid phone number with 7–15 digits."],
      email:["أدخل بريداً إلكترونياً صحيحاً أو اتركه فارغاً.", "Enter a valid email address or leave it blank."],
      company:["اسم المشروع يجب ألا يتجاوز 120 حرفاً.", "The project name must be 120 characters or fewer."],
      details:["التفاصيل طويلة. اختصرها قليلاً حتى تتسع مع ملخص الخدمات.", "Please shorten your notes so they fit with the service summary."],
      cart:["راجع السلة واختر من 1 إلى 50 خدمة مختلفة.", "Review your cart and choose 1–50 different services."],
      reference:["تعذر تجهيز مرجع الطلب. حدّث الصفحة وحاول مجدداً.", "A request reference could not be prepared. Refresh and try again."]
    };
    return text(...(messages[code] || messages.cart));
  }
  function newUUID() {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes); bytes[6] = bytes[6] & 15 | 64; bytes[8] = bytes[8] & 63 | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
  }
  function setFormBusy(form, busy) {
    form.setAttribute("aria-busy", String(busy));
    [...form.elements].forEach(item => { item.disabled = busy; });
    const submit = form.querySelector('button[type="submit"]'); if (submit) submit.textContent = busy ? text("جارٍ إرسال طلبك…", "Sending your request…") : text("أرسل طلب عرض السعر", "Send quote request");
    const close = checkoutDialog.querySelector(".dialog-close"); if (close) close.disabled = busy;
  }
  async function submitRequest(event) {
    event.preventDefault(); if (state.sending) return;
    const formCustomer = window.SafaAuth?.getState().user?.id || null;
    const form = event.currentTarget, error = $("#storeCheckoutError"); error.hidden = true;
    state.draft = fieldsFromForm(form);
    let payload;
    try {
      const fingerprint = JSON.stringify([state.draft, currentItems().map(item => [item.id, item.quantity, priceSignature(item.service)])]);
      if (!state.attempt || state.attempt.fingerprint !== fingerprint) state.attempt = {id:newUUID(), fingerprint, ambiguous:false};
      payload = buildRequest(state.draft, currentItems(), state.attempt.id);
    } catch (failure) {
      error.textContent = validationMessage(failure.message); error.hidden = false;
      form.elements[failure.message]?.focus(); return;
    }
    state.sending = true; setFormBusy(form, true);
    let posted = false;
    try {
      const changes = applyCatalog(await fetchCatalog());
      if (changes.removed.length || changes.changed.length || !state.cart.length) {
        state.cartNotice = text("تغيّرت بعض خدمات السلة أو أسعارها. راجع التفاصيل الحالية، ثم اطلب عرض السعر للمتابعة. تم الاحتفاظ ببياناتك وتفاصيل مشروعك للمتابعة.", "Some services or prices changed. Review the current details, then choose Request a quote to continue. Your contact details and brief are retained.");
        openCart();
        checkoutDialog.replaceChildren();
        announce(state.cartNotice);
        return;
      }
      // Rebuild from the freshly verified catalog, without silently accepting changed prices.
      payload = buildRequest(state.draft, currentItems(), state.attempt.id);
      await window.SafaAuth?.ready;
      const expectedCustomer = window.SafaAuth?.getState().user?.id;
      if ((expectedCustomer || null) !== formCustomer) throw Object.assign(Error("session"),{code:"auth_session"});
      const token = await window.SafaAuth?.getAccessToken();
      if ((window.SafaAuth?.getState().user?.id || null) !== (expectedCustomer || null) || (expectedCustomer && !token) || (!expectedCustomer && token)) throw Object.assign(Error("session"),{code:"auth_session"});
      const headers = {apikey:PUBLIC_KEY, "Content-Type":"application/json", Prefer:"return=minimal"};
      if (token) headers.Authorization = "Bearer " + token;
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
      let response;
      try {
        posted = true;
        response = await fetch(API + "service_requests", {method:"POST", headers, body:JSON.stringify(payload), signal:controller.signal});
      } finally { clearTimeout(timer); }
      if (!response.ok) {
        if (response.status === 409 && state.attempt.ambiguous) {
          error.textContent = text("قد يكون الطلب السابق وصل، لكن تعذر تأكيده. تواصل معي قبل تكراره، واذكر المرجع ", "The previous request may have arrived, but it could not be confirmed. Contact me before repeating it and mention reference ") + state.attempt.id.slice(0, 8).toUpperCase();
          error.hidden = false; return;
        }
        posted = false; throw Error("submit");
      }
      if ((window.SafaAuth?.getState().user?.id || null) !== formCustomer) return;
      state.cart = []; state.draft = {}; state.attempt = null; state.cartNotice = ""; persist(); renderCatalog();
      showReceipt(payload.id);
    } catch (failure) {
      if (posted && state.attempt) state.attempt.ambiguous = true;
      error.textContent = failure?.code === "auth_session" ? text("انتهت جلسة حسابك. سجّل دخولك مجددًا ثم أرسل طلبك؛ السلة محفوظة.","Your account session ended. Sign in again to send this request; your cart is saved.") : posted ? text("تعذر التأكد من وصول الطلب بسبب الاتصال. اختياراتك محفوظة؛ إعادة المحاولة تستخدم المرجع نفسه لتجنّب التكرار.", "The connection ended before receipt could be confirmed. Your selection is saved; retrying uses the same reference to avoid duplicates.") : text("تعذر إرسال الطلب حالياً. السلة والتفاصيل ما زالت محفوظة؛ حاول مجدداً أو تواصل معي.", "The request could not be sent. Your cart and details are retained; please try again or contact me."); error.hidden = false;
    } finally { state.sending = false; if (form.isConnected) setFormBusy(form, false); }
  }
  function showReceipt(id) {
    const reference = "SAFA-" + id.slice(0, 8).toUpperCase();
    checkoutDialog.replaceChildren(dialogHead(checkoutDialog, text("وصل طلبك للصفا", "Your request reached AL SAFA")));
    const body = node("div", "dialog-body checkout-success"); body.setAttribute("role", "status");
    body.append(node("span", "success-mark", "✓"), node("h3", "", text("فكرتك صارت أقرب", "Your idea is one step closer")), node("p", "", text("تم حفظ طلب عرض السعر. سأراجع الخدمات والتفاصيل وأتواصل معك لتأكيد النطاق والسعر.", "Your quote request has been saved. I will review the services and your brief, then contact you to confirm the scope and price.")), node("bdi", "order-reference", reference));
    const contact = node("a", "btn btn-secondary", text("تواصل بخصوص الطلب", "Ask about this request"));
    contact.dataset.storeWhatsapp = ""; contact.target = "_blank"; contact.rel = "noopener noreferrer";
    const contactURL = () => { const number = normalizePhone(window.SafaConfig?.whatsapp_number || "972594753699").replace(/^\+/, ""); return "https://wa.me/" + (/^\d{7,15}$/.test(number) ? number : "972594753699") + "?text=" + encodeURIComponent(text("مرحباً، أتابع طلب عرض السعر ", "Hello, I am following up on quote request ") + reference); };
    contact.href = contactURL(); contact.addEventListener("click", () => { contact.href = contactURL(); });
    body.append(contact, button(text("العودة للموقع", "Back to the site"), "btn btn-primary", () => checkoutDialog.close())); checkoutDialog.append(body);
    if (window.SafaAuth?.getState().user) { const account = node("a", "btn btn-secondary", text("متابعة طلباتي", "View my requests")); account.href = "/account/#requests"; body.append(account); }
    checkoutDialog.querySelector(".dialog-close")?.focus();
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-cart-open]"); if (trigger) { event.preventDefault(); openCart(); }
    const detail = event.target.closest("[data-service-open]"); if (detail) { event.preventDefault(); openService(detail.dataset.serviceOpen); }
  });
  let previousCustomer = window.SafaAuth?.getState().user?.id || null;
  document.addEventListener("safa:auth", event => {
    const id = event.detail?.user?.id || null;
    if (id !== previousCustomer) {
      state.draft = {}; state.attempt = null;
      if (checkoutDialog.open) { checkoutDialog.close(); checkoutDialog.replaceChildren(); }
    }
    previousCustomer = id;
  });
  $("#serviceSearch")?.addEventListener("input", event => { state.query = event.target.value; renderCatalog(); });
  window.addEventListener("storage", event => {
    if (event.key !== STORAGE_KEY || state.sending) return;
    try { state.cart = normalizeCart(JSON.parse(event.newValue || "[]")); } catch { state.cart = []; }
    if (state.loaded) state.cart = state.cart.filter(item => state.catalog.some(row => row.id === item.id));
    updateBadges(); renderCatalog(); if (cartDialog.open) renderCart();
    if (checkoutDialog.open && $("#storeCheckoutForm")) { rememberDraft(); state.cartNotice = text("تغيّرت السلة في نافذة أخرى. راجعها قبل المتابعة.", "Your cart changed in another tab. Review it before continuing."); openCart(); }
  });
  new MutationObserver(() => {
    renderCatalog(); if (cartDialog.open) renderCart();
    if (serviceDialog.open && state.selectedService) openService(state.selectedService);
    if (checkoutDialog.open && $("#storeCheckoutForm") && !state.sending) { rememberDraft(); checkoutForm(); }
  }).observe(documentRoot, {attributes:true, attributeFilter:["lang"]});

  window.SafaStore = Object.freeze({openCart, openService, addService, refresh:loadInitial, getCart:() => state.cart.map(item => ({...item})), getCatalog:() => state.catalog.map(item => ({...item})), getAssistantContext:() => ({catalog_loaded:state.loaded,services:state.catalog.map(({id,title,title_en,description,price,currency,pricing_mode,billing_period})=>({id,title,title_en,description,price,currency,pricing_mode,billing_period})),cart:state.cart.map(item=>({...item})),totals:totalsFor(currentItems()),notice:"Prices are estimates and require scope confirmation. Monthly fees are separate. Never invent discounts, availability or final approval."})});
  updateBadges();
  loadInitial().then(() => { if (new URLSearchParams(location.search).get("cart") === "1") openCart(); });
})();
