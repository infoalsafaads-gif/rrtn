/* Published CMS content, fixed portfolio filters, and user-triggered media. */
(() => {
  "use strict";
  const root = document.documentElement;
  const page = root.dataset.page || "home";
  const base = "https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/";
  const key = "sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw";
  const $ = selector => document.querySelector(selector);
  const tx = (ar, en) => root.lang === "en" ? en : ar;
  const tr = (row, field) => root.lang === "en" ? row[field + "_en"] || row[field] || "" : row[field] || "";
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  };
  function svgIcon(kind) {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "cms-icon cms-icon--" + kind);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (kind === "loading") {
      for (const x of [5, 12, 19]) {
        const circle = document.createElementNS(namespace, "circle");
        circle.setAttribute("cx", String(x));
        circle.setAttribute("cy", "12");
        circle.setAttribute("r", "1.7");
        circle.setAttribute("fill", "currentColor");
        circle.setAttribute("stroke", "none");
        svg.append(circle);
      }
    } else {
      const path = document.createElementNS(namespace, "path");
      path.setAttribute("d", {
        arrow: "M7 17 17 7M7 7h10v10",
        retry: "M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7",
        play: "M8 5 19 12 8 19Z"
      }[kind]);
      svg.append(path);
    }
    return svg;
  }
  const data = {}, requests = {}, queries = {};
  let category = "", visibleCount = 6;
  const groups = ["", "design", "video", "web"];
  const groupName = value => ({
    "": tx("الكل", "All"), design: tx("تصميم", "Design"),
    video: tx("فيديو", "Video"), web: tx("موقع إلكتروني", "Website")
  })[value] || tx("تصميم", "Design");
  const normalizedCategory = row => String(row.category || "general").trim().toLowerCase();
  const isOffer = row => ["offer", "offers", "announcement", "announcements", "عرض", "عروض", "العروض"].includes(normalizedCategory(row));
  const projectGroup = row => {
    const value = normalizedCategory(row);
    if (["web", "website", "websites", "site", "موقع", "مواقع", "موقع إلكتروني", "مواقع إلكترونية"].includes(value)) return "web";
    if (row.media_type === "video" || ["video", "videos", "فيديو", "فيديوهات"].includes(value)) return "video";
    return "design";
  };
  const projectTitle = row => tr(row, "title") || tx("عمل منشور", "Published project");
  const safeURL = value => {
    if (typeof value !== "string" || !value.trim() || value.length > 2048) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && url.href.length <= 2048 ? url.href : null;
    } catch { return null; }
  };
  const localProject = row => (page === "home" ? "project/" : page === "project" ? "./" : "../project/") + "?id=" + encodeURIComponent(row.id);
  const sortedProjects = () => Array.isArray(data.portfolio)
    ? data.portfolio.filter(row => !isOffer(row)).slice().sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)))
    : data.portfolio;

  async function load(table, query) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(base + table + "?" + query, { headers: { apikey: key }, signal: controller.signal });
      if (!response.ok) throw new Error("Content unavailable");
      const result = await response.json();
      if (!Array.isArray(result)) throw new Error("Invalid content response");
      return result;
    } finally { window.clearTimeout(timeout); }
  }
  async function refresh(resource) {
    if (!queries[resource] || requests[resource]) return;
    requests[resource] = true;
    data[resource] = undefined;
    draw();
    try { data[resource] = await load(...queries[resource]); }
    catch { data[resource] = null; }
    finally { requests[resource] = false; draw(); }
  }
  function state(kind, message, resource, detail) {
    const box = el("div", null, "cms-state cms-state--" + kind);
    if (kind === "error") box.setAttribute("role", "status");
    const mark = el("span", null, "cms-state-mark");
    mark.setAttribute("aria-hidden", "true");
    mark.append(svgIcon(kind === "loading" ? "loading" : kind === "error" ? "retry" : "arrow"));
    box.append(mark, el("p", message, "cms-state-title"));
    if (detail) box.append(el("p", detail, "cms-state-detail"));
    if (kind === "error") {
      const retry = el("button", tx("إعادة المحاولة", "Try again"), "cms-retry");
      retry.type = "button";
      retry.addEventListener("click", () => refresh(resource));
      box.append(retry);
    } else if (kind === "empty" && category && Array.isArray(data.portfolio) && sortedProjects().length) {
      const all = el("button", tx("استكشف كل الأعمال", "Explore all work"), "cms-retry");
      all.type = "button";
      all.addEventListener("click", () => { category = ""; visibleCount = 6; draw(); });
      box.append(all);
    }
    return box;
  }
  function media(row, className) {
    const url = safeURL(row.media_url);
    if (!url) return null;
    const node = el(row.media_type === "video" ? "video" : "img", null, className);
    node.src = url;
    if (node.tagName === "VIDEO") {
      node.controls = true;
      node.preload = "none";
      node.playsInline = true;
      node.setAttribute("aria-label", projectTitle(row));
    } else {
      node.alt = projectTitle(row);
      node.loading = "lazy";
      node.decoding = "async";
    }
    node.addEventListener("error", () => {
      node.replaceWith(el("p", tx("تعذّر تحميل الوسائط لهذا العمل.", "The media for this project could not be loaded."), "cms-media-unavailable"));
    }, { once: true });
    return node;
  }
  function openMedia(row) {
    const content = media(row, "cms-lightbox-media");
    if (!content) return;
    const dialog = el("dialog", null, "studio-lightbox"), header = el("header");
    const close = el("button", "×", "cms-lightbox-close"), previousFocus = document.activeElement;
    dialog.setAttribute("aria-label", projectTitle(row));
    close.type = "button";
    close.setAttribute("aria-label", tx("إغلاق", "Close"));
    header.append(el("h2", projectTitle(row)), close);
    dialog.append(header, content);
    const description = tr(row, "description") || tr(row, "body");
    if (description) dialog.append(el("p", description));
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      if (content.tagName === "VIDEO") {
        content.pause();
        content.removeAttribute("src");
        content.load();
      }
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    }, { once: true });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.showModal();
    close.focus({ preventScroll: true });
  }
  function mediaPlaceholder(row) {
    const placeholder = el("div", null, "cms-media-placeholder");
    placeholder.append(el("span", groupName(projectGroup(row)), "cms-placeholder-category"),
      el("small", tx("لا توجد صورة معاينة", "No preview image")));
    return placeholder;
  }
  function websiteLink(row) {
    if (projectGroup(row) !== "web") return null;
    const url = safeURL(row.project_url);
    if (!url) return null;
    const link = el("a", tx("زيارة الموقع", "Visit website"), "project-link project-visit");
    link.append(svgIcon("arrow"));
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", tx("زيارة الموقع: ", "Visit website: ") + projectTitle(row) + tx(" (نافذة جديدة)", " (new tab)"));
    return link;
  }
  function card(row, kind) {
    const article = el("article", null, "cms-card");
    article.dataset.projectId = row.id || "";
    article.dataset.category = projectGroup(row);
    const url = safeURL(row.media_url);
    if (!url) article.append(mediaPlaceholder(row));
    else if (row.media_type === "video") {
      const button = el("button", null, "studio-media-button cms-video-button"), icon = el("span", null, "cms-play-icon");
      icon.setAttribute("aria-hidden", "true");
      icon.append(svgIcon("play"));
      button.type = "button";
      button.setAttribute("aria-label", tx("شاهد الفيديو: ", "Watch video: ") + projectTitle(row));
      button.append(icon, el("span", tx("شاهد الفيديو", "Watch video"), "cms-video-label"));
      button.addEventListener("click", () => openMedia(row));
      article.append(button);
    } else {
      const button = el("button", null, "studio-media-button"), image = media(row);
      button.type = "button";
      button.setAttribute("aria-label", tx("تكبير الصورة: ", "Enlarge image: ") + projectTitle(row));
      button.append(image);
      button.addEventListener("click", () => openMedia(row));
      image.addEventListener("error", () => button.replaceWith(mediaPlaceholder(row)), { once: true });
      article.append(button);
    }
    const body = el("div", null, "cms-card-body"), label = el("div", null, "cms-category");
    label.append(el("span", kind === "offers" ? tx("عرض", "Offer") : groupName(projectGroup(row))));
    if (kind === "portfolio" && row.is_featured) label.append(el("span", tx("عمل مميز", "Featured"), "project-featured"));
    body.append(label, el("h3", projectTitle(row)));
    if (kind === "offers" && tr(row, "body")) body.append(el("p", tr(row, "body")));
    if (kind === "portfolio" && row.id) {
      const actions = el("div", null, "cms-card-actions"), detail = el("a", tx("تفاصيل العمل", "Project details"), "project-link");
      detail.append(svgIcon("arrow"));
      detail.href = localProject(row);
      actions.append(detail);
      const visit = websiteLink(row);
      if (visit) actions.append(visit);
      body.append(actions);
    }
    article.append(body);
    return article;
  }
  function filterBar() {
    const bar = $("#portfolioFilters");
    if (!bar) return;
    bar.classList.add("cms-filters");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", tx("تصفية معرض الأعمال", "Filter portfolio"));
    if (bar.children.length !== groups.length || !bar.querySelector("[data-portfolio-filter]")) {
      bar.replaceChildren();
      groups.forEach(value => {
        const button = el("button", null, "cms-filter");
        button.type = "button";
        button.dataset.portfolioFilter = value;
        button.setAttribute("aria-controls", "portfolioList");
        button.addEventListener("click", () => { category = value; visibleCount = 6; draw(); });
        bar.append(button);
      });
    }
    bar.querySelectorAll("[data-portfolio-filter]").forEach(button => {
      button.textContent = groupName(button.dataset.portfolioFilter);
      button.setAttribute("aria-pressed", String(category === button.dataset.portfolioFilter));
    });
  }
  function renderList(id, items, kind, resource, emptyMessage, limit) {
    const list = $("#" + id);
    if (!list) return;
    list.replaceChildren();
    list.setAttribute("aria-busy", String(items === undefined));
    if (items === null) {
      list.append(state("error", tx("تعذّر تحميل المحتوى الآن.", "The content could not be loaded right now."), resource,
        tx("تحقق من الاتصال وأعد المحاولة.", "Check your connection and try again.")));
      return;
    }
    if (!Array.isArray(items)) {
      list.append(state("loading", tx("جارٍ تحميل المحتوى…", "Loading the content…"), resource));
      return;
    }
    if (!items.length) { list.append(state("empty", emptyMessage, resource)); return; }
    items.slice(0, limit).forEach(row => list.append(card(row, kind)));
    if (items.length > limit) {
      const button = el("button", tx("عرض المزيد", "Load more"), "cms-more");
      button.type = "button";
      button.addEventListener("click", () => {
        const firstNewIndex = visibleCount;
        visibleCount += 6;
        draw();
        list.querySelectorAll(".cms-card")[firstNewIndex]?.querySelector("button, a")?.focus({ preventScroll: true });
      });
      list.append(button);
    }
  }
  function renderProject() {
    const container = $("#projectDetail");
    if (!container) return;
    container.replaceChildren();
    const projects = sortedProjects();
    container.setAttribute("aria-busy", String(projects === undefined));
    if (projects === null) { container.append(state("error", tx("تعذّر تحميل المشروع.", "The project could not be loaded."), "portfolio")); return; }
    if (!Array.isArray(projects)) { container.append(state("loading", tx("جارٍ تحميل المشروع…", "Loading the project…"), "portfolio")); return; }
    const id = new URLSearchParams(location.search).get("id"), index = projects.findIndex(row => String(row.id) === id);
    if (index < 0) {
      container.append(el("h1", tx("المشروع غير متاح", "Project unavailable")),
        el("p", tx("قد يكون المشروع غير منشور أو الرابط غير صحيح.", "The project may be unpublished or the link is incorrect.")));
      return;
    }
    const row = projects[index], name = projectTitle(row);
    document.title = name + " | AL SAFA";
    $('meta[name="description"]')?.setAttribute("content", String(tr(row, "description")).slice(0, 160));
    container.append(el("span", groupName(projectGroup(row)), "studio-section-tag"), el("h1", name));
    if (tr(row, "description")) container.append(el("p", tr(row, "description"), "project-description"));
    const visit = websiteLink(row);
    if (visit) container.append(visit);
    const content = media(row, "project-media");
    if (content) {
      if (content.tagName === "IMG") {
        content.loading = "eager";
        const button = el("button", null, "studio-media-button project-detail-media");
        button.type = "button";
        button.setAttribute("aria-label", tx("تكبير الصورة: ", "Enlarge image: ") + name);
        button.append(content);
        button.addEventListener("click", () => openMedia(row));
        container.append(button);
      } else container.append(content);
    }
    for (const [field, ar, en] of [["challenge", "التحديات", "The challenge"], ["approach", "الحلول ومراحل التنفيذ", "Approach & execution"], ["outcome", "النتيجة النهائية", "Outcome"]]) {
      const value = tr(row, field);
      if (!value) continue;
      const section = el("section", null, "case-study-section");
      section.append(el("h2", tx(ar, en)), el("p", value));
      container.append(section);
    }
    const services = tr(row, "services_provided");
    if (services) {
      const section = el("section", null, "project-services");
      section.append(el("h2", tx("الخدمات المقدمة", "Services provided")), el("p", services));
      container.append(section);
    }
    const navigation = el("nav", null, "project-nav");
    navigation.setAttribute("aria-label", tx("التنقل بين المشاريع", "Project navigation"));
    const link = (label, href) => { const anchor = el("a", label); anchor.href = href; return anchor; };
    if (index > 0) navigation.append(link(tx("المشروع السابق", "Previous project"), localProject(projects[index - 1])));
    navigation.append(link(tx("كل الأعمال", "All projects"), "../work/"));
    if (index + 1 < projects.length) navigation.append(link(tx("المشروع التالي", "Next project"), localProject(projects[index + 1])));
    container.append(navigation);
  }
  function renderServices() {
    const container = $("#services .sl");
    if (!container) return;
    container.replaceChildren();
    container.setAttribute("aria-live", "polite");
    container.setAttribute("aria-busy", String(data.services === undefined));
    if (data.services === null) {
      container.append(state("error", tx("تعذّر تحميل الخدمات الآن.", "The services could not be loaded right now."), "services",
        tx("تحقق من الاتصال وأعد المحاولة.", "Check your connection and try again.")));
      return;
    }
    if (!Array.isArray(data.services)) {
      container.append(state("loading", tx("جارٍ تحميل الخدمات…", "Loading services…"), "services"));
      return;
    }
    const select = $('#serviceRequest select[name="service"]');
    if (select) {
      const oldValue = select.value, oldLabel = select.selectedOptions[0]?.dataset.serviceLabel;
      select.replaceChildren();
      const option = (id, label, ar) => {
        const node = el("option", label); node.value = id;
        if (ar) node.dataset.serviceLabel = ar;
        select.append(node);
      };
      option("", tx("اختر خدمة", "Choose a service"));
      data.services.forEach(row => option(row.id, projectTitle(row), row.title));
      option("other", tx("أخرى / غير متأكد", "Other / not sure"), "أخرى / غير متأكد");
      const selected = Array.from(select.options).find(node => node.value === oldValue || oldLabel && node.dataset.serviceLabel === oldLabel);
      if (selected) select.value = selected.value;
    }
    if (!data.services.length) {
      container.append(state("empty", tx("لا توجد خدمات معروضة حالياً.", "No services are listed right now."), "services",
        tx("يمكنك وصف الخدمة التي تحتاجها في نموذج الطلب.", "Describe the service you need in the project form.")));
      return;
    }
    data.services.forEach((row, index) => {
      const article = el("article", null, "sv"), copy = el("div", null, "service-copy");
      copy.append(el("small", String(index + 1).padStart(2, "0") + " /", "studio-section-tag"), el("h3", projectTitle(row)), el("p", tr(row, "description")));
      article.append(copy); container.append(article);
    });
  }
  function draw() {
    for (const [kind, name] of [["portfolio", tx("معرض أعمالي", "Portfolio")], ["offers", tx("الإعلانات والعروض", "Announcements & offers")]]) {
      document.querySelectorAll('[data-cms-heading="' + kind + '"],[data-cms-nav="' + kind + '"]').forEach(node => { node.textContent = name; });
    }
    filterBar();
    const projects = sortedProjects(), filtered = Array.isArray(projects) && category ? projects.filter(row => projectGroup(row) === category) : projects;
    const emptyMessage = category ? tx("لا توجد أعمال منشورة ضمن هذا التصنيف حالياً.", "No published work in this category yet.") : tx("لا توجد أعمال منشورة حالياً.", "No published work yet.");
    renderList("portfolioList", filtered, "portfolio", "portfolio", emptyMessage, visibleCount);
    renderList("videoList", Array.isArray(projects) ? projects.filter(row => projectGroup(row) === "video") : projects,
      "portfolio", "portfolio", tx("لا توجد فيديوهات منشورة حالياً.", "No published videos yet."), visibleCount);
    renderList("offersList", data.offers, "offers", "offers", tx("لا توجد عروض حالياً.", "No current offers."), 100);
    document.querySelectorAll("[data-portfolio-count]").forEach(node => { node.textContent = Array.isArray(projects) ? String(projects.length).padStart(2, "0") : "—"; });
    renderProject(); renderServices();
  }
  if ($("#portfolioList") || $("#videoList") || $("#projectDetail")) {
    queries.portfolio = ["portfolio_projects", "select=id,title,title_en,description,description_en,category,project_url,services_provided,services_provided_en,challenge,challenge_en,approach,approach_en,outcome,outcome_en,media_url,media_type,is_featured,sort_order,created_at&is_published=eq.true&order=sort_order.asc,created_at.desc&limit=1000"];
  }
  if ($("#offersList")) {
    const now = encodeURIComponent(new Date().toISOString());
    queries.offers = ["announcements", "select=id,title,title_en,body,body_en,media_url,media_type&is_published=eq.true&and=(or(starts_at.is.null,starts_at.lte." + now + "),or(ends_at.is.null,ends_at.gte." + now + "))&order=sort_order.asc,created_at.desc&limit=100"];
  }
  if ($("#services .sl")) queries.services = ["services", "select=id,title,title_en,description,description_en&is_active=eq.true&personal_visible=eq.true&order=sort_order.asc&limit=100"];
  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ["lang"] });
  draw();
  Object.keys(queries).forEach(refresh);
})();
