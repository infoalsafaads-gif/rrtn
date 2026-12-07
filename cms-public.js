/* Published CMS content and the original AL SAFA portfolio collection. */
(() => {
  "use strict";
  const root = document.documentElement, page = root.dataset.page || "home";
  const API = "https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/";
  const KEY = "sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw";
  const $ = selector => document.querySelector(selector);
  const tx = (ar, en) => root.lang === "en" ? en : ar;
  const tr = (row, key) => String(root.lang === "en" ? row[key + "_en"] || row[key] || "" : row[key] || row[key + "_en"] || "");
  const title = row => tr(row, "title");
  const el = (tag, value, className) => { const node = document.createElement(tag); if (value !== undefined && value !== null) node.textContent = String(value); if (className) node.className = className; return node; };
  const button = (value, className, handler) => { const node = el("button", value, className); node.type = "button"; if (handler) node.addEventListener("click", handler); return node; };
  const link = (value, href, className) => { const node = el("a", value, className); node.href = href; return node; };
  const safeURL = value => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; } };
  const archive = Array.isArray(window.SafaSelectedWork) ? window.SafaSelectedWork : [];
  let archiveReady = location.origin !== "https://alsafa.online";
  if (archive.length && !archiveReady) {
    window.SafaConfigReady?.then(loaded => { if (loaded) { archiveReady = true; draw(); } });
  }
  const portfolioRows = () => {
    if (!archiveReady || !archive.length || window.SafaConfig?.selected_work_source === "cms") return state.portfolio;
    const published = state.portfolio || [];
    const ids = new Set(published.map(row => row.id));
    const byTitle = new Set(published.flatMap(row => [row.title, row.title_en]).filter(Boolean).map(value => String(value).trim().toLowerCase()));
    return [...published, ...archive.filter(row => !ids.has(row.id) &&
      ![row.title, row.title_en].some(value => byTitle.has(value.trim().toLowerCase())))];
  };
  const mediaURL = row => archive.includes(row) ? "/assets/selected-work/" + row.cover + ".webp" : safeURL(row.media_url);
  const projectURL = row => "/project/?id=" + encodeURIComponent(row.id);
  const state = {portfolio:undefined, blog:undefined, offers:undefined, category:"", visible:page === "home" ? 4 : 12, blogVisible:12, videoVisible:12};
  const busy = new Set(), definitions = {}, versions = {};
  const labels = {general:["إبداع الصفا", "AL SAFA creative"], graphic:["تصميم جرافيكي", "Graphic design"], design:["تصميم", "Design"], web:["مواقع إلكترونية", "Websites"], website:["مواقع إلكترونية", "Websites"], identity:["هوية بصرية", "Visual identity"], video:["فيديو ومونتاج", "Video & editing"], marketing:["تسويق وإعلانات", "Marketing & advertising"], uiux:["واجهات وتجربة مستخدم", "UI / UX"], print:["طباعة", "Print"]};
  const categoryName = value => { const key = String(value || "general").toLowerCase(); return Object.hasOwn(labels, key) ? tx(...labels[key]) : String(value); };

  function whatsapp() {
    const raw = String(window.SafaConfig?.whatsapp_number || "972594753699").replace(/[^0-9]/g, "");
    return "https://wa.me/" + (/^\d{7,15}$/.test(raw) ? raw : "972594753699");
  }
  function emptyState(kind, message) {
    const box = el("div", null, "cms-empty");
    const symbol = el("span", kind === "blog" ? "✦" : "✳", "empty-symbol"); symbol.setAttribute("aria-hidden", "true"); box.append(symbol);
    const titles = {
      portfolio:["أعمال مختارة قيد الإضافة", "Selected work is being prepared"],
      video:["مساحة للأفكار المتحركة", "A place for ideas in motion"],
      blog:["أفكار جديدة، قريباً", "Fresh ideas, coming soon"],
      offers:["كل مشروع إله فرصته", "Every project has its moment"],
      project:["المشروع غير متاح", "Project unavailable"]
    };
    const descriptions = {
      portfolio:["لا توجد أعمال منشورة حالياً. احكِ لي عن فكرتك، وخلّينا نحدّد ما يناسب مشروعك.", "There are no published projects yet. Tell me your idea, and let's find the right direction for your project."],
      video:["لا توجد فيديوهات منشورة حالياً. تواصل معي لنحكي عن الفيديو الذي تفكّر فيه.", "There are no published videos yet. Contact me to discuss the video you have in mind."],
      blog:["لا توجد مقالات منشورة حالياً. تواصل معي إذا كان لديك سؤال عن التصميم أو مشروعك.", "There are no published articles yet. Contact me with a question about design or your project."],
      offers:["لا توجد عروض منشورة حالياً. تواصل معي لطلب عرض سعر لمشروعك.", "There are no current offers. Contact me for a quote for your project."],
      project:["قد يكون الرابط غير صحيح أو المشروع غير منشور.", "The link may be incorrect or this project may be unpublished."]
    };
    box.append(el("h3", tx(...titles[kind])), el("p", message || tx(...descriptions[kind])));
    if (kind === "project") box.append(link(tx("كل الأعمال", "All projects"), "/work/", "btn btn-secondary"));
    else { const contact = link(tx("خلّينا نحكي عن مشروعك", "Let's talk about your project"), whatsapp(), "btn btn-secondary"); contact.target = "_blank"; contact.rel = "noopener noreferrer"; box.append(contact); }
    return box;
  }
  function statusBox(key) {
    const box = el("div", null, "cms-empty cms-status");
    if (busy.has(key) || state[key] === undefined) { box.setAttribute("role", "status"); box.append(el("p", tx("جارٍ تحميل المحتوى…", "Loading content…"))); }
    else { box.setAttribute("role", "alert"); box.append(el("h3", tx("تعذر تحميل المحتوى", "Content could not be loaded")), el("p", tx("حاول مجدداً. اختياراتك في السلة تبقى محفوظة.", "Please try again. Your service selection remains saved.")), button(tx("حاول مجدداً", "Try again"), "btn btn-secondary", () => loadDataset(key))); }
    return box;
  }

  function image(row, className) {
    const url = mediaURL(row); if (!url) return null;
    const node = el("img", null, className); node.src = url; node.alt = title(row); node.loading = "lazy"; node.decoding = "async";
    node.addEventListener("error", () => { node.hidden = true; }, {once:true}); return node;
  }
  function fullMedia(row, className) {
    const url = mediaURL(row); if (!url) return null;
    if (row.media_type !== "video") return image(row, className);
    const video = el("video", null, className); video.src = url; video.controls = true; video.preload = "none"; video.playsInline = true; video.autoplay = false;
    video.setAttribute("aria-label", title(row));
    video.append(el("p", tx("متصفحك لا يدعم تشغيل هذا الفيديو.", "Your browser cannot play this video."))); return video;
  }
  function mediaButton(row) {
    if (!mediaURL(row)) return null;
    const trigger = button(null, "studio-media-button", () => openMedia(row));
    trigger.setAttribute("aria-label", (row.media_type === "video" ? tx("شاهد الفيديو: ", "Watch video: ") : tx("تكبير الصورة: ", "Enlarge image: ")) + title(row));
    if (row.media_type === "video") {
      const preview = el("span", null, "video-preview"), play = el("span", "▶", "video-play"); play.setAttribute("aria-hidden", "true");
      preview.append(play, el("span", tx("شاهد الفيديو", "Watch video"))); trigger.append(preview);
    } else trigger.append(image(row));
    return trigger;
  }

  let activeDialog = null, dialogContent = null;
  function openDialog(row, kind) {
    const old = activeDialog, prior = old?.returnFocus || document.activeElement;
    if (old) old.close();
    const dialog = el("dialog", null, "studio-lightbox" + (kind === "article" ? " journal-dialog" : ""));
    dialog.returnFocus = prior; activeDialog = dialog; dialogContent = {row, kind};
    const head = el("header", null, "dialog-head"), heading = el("h2", title(row)); heading.id = "cmsDialogTitle";
    dialog.setAttribute("aria-labelledby", heading.id);
    const close = button("×", "dialog-close", () => dialog.close()); close.setAttribute("aria-label", tx("إغلاق", "Close")); head.append(heading, close); dialog.append(head);
    const body = el("div", null, "dialog-body"), media = fullMedia(row);
    if (media) body.append(media);
    const content = el("p", kind === "article" ? tr(row, "body") : tr(row, "description"), kind === "article" ? "journal-full-text" : "media-description"); content.style.whiteSpace = "pre-wrap"; body.append(content); dialog.append(body);
    dialog.addEventListener("click", event => { if (event.target !== dialog) return; const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); });
    dialog.addEventListener("close", () => {
      dialog.querySelectorAll("video").forEach(video => { if (!video.paused) video.pause(); video.removeAttribute("src"); });
      dialog.remove(); if (activeDialog === dialog) { activeDialog = null; dialogContent = null; }
      if (!$("dialog[open]")) document.body.classList.remove("dialog-open");
      if (prior?.isConnected && !prior.closest("dialog:not([open])")) prior.focus({preventScroll:true});
    }, {once:true});
    document.body.append(dialog); document.body.classList.add("dialog-open"); dialog.showModal(); close.focus();
  }
  const openMedia = row => openDialog(row, "media");

  function projectCard(row) {
    const card = el("article", null, "cms-card"), media = mediaButton(row); card.dataset.projectId = row.id;
    if (media) card.append(media);
    const body = el("div", null, "cms-card-body"), category = el("span", categoryName(row.category), "cms-category");
    if (row.is_featured) category.append(el("span", tx("عمل مميز", "Featured project"), "project-featured"));
    body.append(category, el("h3", title(row)));
    const copy = tr(row, "description"); if (copy) body.append(el("p", copy.length > 180 ? copy.slice(0, 180) + "…" : copy));
    body.append(link(tx("اكتشف المشروع", "Explore project"), projectURL(row), "project-link")); card.append(body); return card;
  }
  function renderFilters(rows) {
    const container = $("#portfolioFilters"); if (!container) return;
    container.replaceChildren(); container.hidden = !rows.length;
    const categories = [...new Set(rows.map(row => String(row.category || "general")))];
    if (state.category && !categories.includes(state.category)) state.category = "";
    for (const category of ["", ...categories]) {
      const control = button(category ? categoryName(category) : tx("كل الأعمال", "All projects"), "service-filter", () => { state.category = category; state.visible = page === "home" ? 4 : 12; draw(); });
      control.setAttribute("aria-pressed", String(state.category === category)); control.dataset.category = category; container.append(control);
    }
  }
  function renderPortfolio() {
    const container = $("#portfolioList"); if (!container) return;
    container.replaceChildren(); container.setAttribute("aria-busy", String(busy.has("portfolio")));
    const projects = portfolioRows();
    if (!Array.isArray(projects)) { if ($("#portfolioFilters")) $("#portfolioFilters").replaceChildren(); container.append(statusBox("portfolio")); return; }
    renderFilters(projects);
    const rows = state.category ? projects.filter(row => String(row.category || "general") === state.category) : projects;
    if (!rows.length) { container.append(emptyState("portfolio")); return; }
    rows.slice(0, state.visible).forEach(row => container.append(projectCard(row)));
    if (rows.length > state.visible) {
      if (page === "home") container.append(link(tx("استكشف كل الأعمال", "Explore all projects"), "/work/", "btn btn-secondary cms-more"));
      else container.append(button(tx("عرض المزيد من الأعمال", "Load more projects"), "btn btn-secondary cms-more", () => { state.visible += 12; renderPortfolio(); }));
    }
  }
  function renderVideos() {
    const container = $("#videoList"); if (!container) return;
    container.replaceChildren(); container.setAttribute("aria-busy", String(busy.has("portfolio")));
    if (!Array.isArray(state.portfolio)) { container.append(statusBox("portfolio")); return; }
    const rows = state.portfolio.filter(row => row.media_type === "video");
    if (!rows.length) { container.append(emptyState("video")); return; }
    rows.slice(0, state.videoVisible).forEach(row => container.append(projectCard(row)));
    if (rows.length > state.videoVisible) container.append(button(tx("عرض المزيد", "Load more"), "btn btn-secondary cms-more", () => { state.videoVisible += 12; renderVideos(); }));
  }
  function renderProject() {
    const container = $("#projectDetail"); if (!container) return;
    container.replaceChildren(); container.setAttribute("aria-busy", String(busy.has("portfolio")));
    const projects = portfolioRows();
    if (!Array.isArray(projects)) { container.append(statusBox("portfolio")); return; }
    const id = new URLSearchParams(location.search).get("id"), index = projects.findIndex(row => row.id === id);
    if (index < 0) { container.append(Array.isArray(state.portfolio) ? emptyState("project") : statusBox("portfolio")); return; }
    const row = projects[index], copy = tr(row, "description");
    document.title = title(row) + " | AL SAFA"; $('meta[name="description"]')?.setAttribute("content", copy.slice(0, 160));
    container.append(el("span", categoryName(row.category), "cms-category"), el("h1", title(row)), el("p", copy, "project-description"));
    const media = row.media_type === "video" ? fullMedia(row, "project-media") : mediaButton(row); if (media) { media.classList.add("project-media"); container.append(media); }
    for (const [key, ar, en] of [["challenge", "التحدي", "The challenge"], ["approach", "الفكرة والتنفيذ", "The approach"], ["outcome", "النتيجة", "The outcome"]]) {
      const value = tr(row, key); if (!value) continue; const section = el("section", null, "case-study-section"); const paragraph = el("p", value); paragraph.style.whiteSpace = "pre-wrap"; section.append(el("h2", tx(ar, en)), paragraph); container.append(section);
    }
    const services = tr(row, "services_provided");
    if (services) { const section = el("section", null, "project-services"); section.append(el("h2", tx("الخدمات المقدّمة", "Services provided")), el("p", services)); container.append(section); }
    const external = safeURL(row.project_url);
    if (external) { const visit = link(tx("زيارة الموقع", "Visit website"), external, "btn btn-primary project-external-link"); visit.target = "_blank"; visit.rel = "noopener noreferrer"; container.append(visit); }
    const nav = el("nav", null, "project-nav"); nav.setAttribute("aria-label", tx("تصفّح المشاريع", "Browse projects"));
    if (index > 0) nav.append(link(tx("المشروع السابق", "Previous project"), projectURL(projects[index - 1])));
    nav.append(link(tx("كل الأعمال", "All projects"), "/work/"));
    if (index + 1 < projects.length) nav.append(link(tx("المشروع التالي", "Next project"), projectURL(projects[index + 1])));
    container.append(nav);
  }
  function articleCard(row) {
    const card = el("article", null, "journal-card"), media = mediaButton(row); if (media) card.append(media);
    const body = el("div", null, "journal-body"), date = row.created_at ? new Date(row.created_at) : new Date(NaN);
    if (!Number.isNaN(date.valueOf())) { const time = el("time", new Intl.DateTimeFormat(root.lang === "en" ? "en" : "ar", {year:"numeric", month:"long", day:"numeric"}).format(date), "journal-date"); time.dateTime = date.toISOString(); body.append(time); }
    const full = tr(row, "body"), excerpt = full.length > 220 ? full.slice(0, 220) + "…" : full;
    body.append(el("h2", title(row)), el("p", excerpt), button(tx("اقرأ المقال", "Read article"), "project-link journal-read", () => openDialog(row, "article"))); card.append(body); return card;
  }
  function renderBlog() {
    const container = $("#blogList"); if (!container) return;
    container.replaceChildren(); container.setAttribute("aria-busy", String(busy.has("blog")));
    if (!Array.isArray(state.blog)) { container.append(statusBox("blog")); return; }
    if (!state.blog.length) { container.append(emptyState("blog")); return; }
    state.blog.slice(0, state.blogVisible).forEach(row => container.append(articleCard(row)));
    if (state.blog.length > state.blogVisible) container.append(button(tx("مقالات أكثر", "More articles"), "btn btn-secondary cms-more", () => { state.blogVisible += 12; renderBlog(); }));
  }
  function renderOffers() {
    const container = $("#offersList"); if (!container) return;
    container.replaceChildren(); container.setAttribute("aria-busy", String(busy.has("offers")));
    if (!Array.isArray(state.offers)) { container.append(statusBox("offers")); return; }
    if (!state.offers.length) { container.append(emptyState("offers")); return; }
    state.offers.forEach(row => { const card = el("article", null, "cms-card offer-card"), media = mediaButton(row), body = el("div", null, "cms-card-body"); if (media) card.append(media); body.append(el("span", tx("عرض من الصفا", "An offer from AL SAFA"), "cms-category"), el("h3", title(row)), el("p", tr(row, "body"))); card.append(body); container.append(card); });
  }
  function draw() { renderPortfolio(); renderVideos(); renderProject(); renderBlog(); renderOffers(); }
  async function loadDataset(key) {
    const definition = definitions[key]; if (!definition || busy.has(key)) return;
    const run = (versions[key] || 0) + 1; versions[key] = run; busy.add(key); state[key] = undefined; draw();
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(API + definition.table + "?" + definition.query, {headers:{apikey:KEY}, signal:controller.signal, cache:"no-store"});
      if (!response.ok) throw Error("Content unavailable"); const rows = await response.json(); if (!Array.isArray(rows)) throw Error("Invalid content");
      if (versions[key] !== run) return;
      const ids = new Set(); state[key] = rows.filter(row => row && typeof row.id === "string" && row.is_published === true && !ids.has(row.id) && (ids.add(row.id), true));
      if (key === "portfolio") state[key].sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) || Number(a.sort_order || 0) - Number(b.sort_order || 0));
    } catch { if (versions[key] === run) state[key] = null; }
    finally { clearTimeout(timer); if (versions[key] === run) { busy.delete(key); draw(); } }
  }

  if ($("#portfolioList") || $("#videoList") || $("#projectDetail")) definitions.portfolio = {table:"portfolio_projects", query:"select=id,title,title_en,description,description_en,category,services_provided,services_provided_en,challenge,challenge_en,approach,approach_en,outcome,outcome_en,media_url,media_type,project_url,is_featured,is_published,sort_order,created_at&is_published=eq.true&order=is_featured.desc,sort_order.asc,created_at.desc&limit=1000"};
  if ($("#blogList")) definitions.blog = {table:"blog_posts", query:"select=id,title,title_en,body,body_en,media_url,media_type,is_published,sort_order,created_at&is_published=eq.true&order=sort_order.asc,created_at.desc&limit=1000"};
  if ($("#offersList")) { const now = encodeURIComponent(new Date().toISOString()); definitions.offers = {table:"announcements", query:"select=id,title,title_en,body,body_en,media_url,media_type,is_published,sort_order,created_at&is_published=eq.true&and=(or(starts_at.is.null,starts_at.lte." + now + "),or(ends_at.is.null,ends_at.gte." + now + "))&order=sort_order.asc,created_at.desc&limit=100"}; }
  new MutationObserver(() => { draw(); if (activeDialog && dialogContent) { const current = dialogContent; openDialog(current.row, current.kind); } }).observe(root, {attributes:true, attributeFilter:["lang"]});
  let portfolioSource = window.SafaConfig?.selected_work_source;
  document.addEventListener("safa:config", () => {
    const changed = portfolioSource !== window.SafaConfig?.selected_work_source;
    portfolioSource = window.SafaConfig?.selected_work_source;
    if (changed || [state.portfolio, state.blog, state.offers].some(rows => Array.isArray(rows) && !rows.length)) draw();
  });
  draw(); Object.keys(definitions).forEach(loadDataset);
})();
