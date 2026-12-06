/* Local-only browser regression checks. Every backend call and external asset is mocked. */
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir, writeFile} from "node:fs/promises";

const origin = new URL(process.env.QA_URL || "http://127.0.0.1:4173");
assert(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname), "QA_URL must be a local static server; this suite must never run against production.");
const output = "qa-results";
await mkdir(output, {recursive: true});
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const userId = id(99);
const imageURL = "https://qa.invalid/preview.svg";
const imageSVG = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600"><rect width="900" height="600" fill="#171916"/><circle cx="450" cy="280" r="150" fill="#d5a000"/><path d="M360 385L450 195L540 385" fill="none" stroke="#fff" stroke-width="20"/></svg>';
const filtersAR = ["الكل", "تصميم", "فيديو", "موقع إلكتروني"];
const filtersEN = ["All", "Design", "Video", "Website"];
const fixture = (number, extra = {}) => ({
  id: id(number), title: "مشروع اختبار " + number, title_en: "QA project " + number,
  description: "تفاصيل المشروع للاختبار فقط", description_en: "Fixture content only",
  category: "graphic", media_type: "image", media_url: imageURL, is_published: true,
  sort_order: number, created_at: "2026-12-01T12:00:00Z", ...extra
});
const defaultProjects = () => [
  fixture(1, {category: "Design", is_featured: true, challenge: "تحدي تجريبي", challenge_en: "QA challenge"}),
  fixture(2, {category: "general", media_type: "video", media_url: "https://qa.invalid/video.mp4"}),
  fixture(3, {category: "Websites", project_url: "https://qa.invalid/website"}),
  fixture(4, {category: "Printing"}),
  fixture(5, {category: "فيديوهات"}),
  fixture(6, {category: "web", project_url: "javascript:alert(1)"}),
  fixture(7, {category: "العروض", title: "عرض يجب ألا يظهر في المعرض"}),
  fixture(8, {is_published: false, title: "مسودة غير منشورة"}),
  fixture(9, {category: "general"})
];
const settings = [
  {key: "contact_phone", value: "+970599000000"},
  {key: "contact_email", value: "studio@qa.invalid"},
  {key: "whatsapp_number", value: "970599000000"},
  {key: "facebook_url", value: "https://www.facebook.com/qa-studio"},
  {key: "instagram_url", value: "https://www.instagram.com/qa-studio/"},
  {key: "linkedin_url", value: "javascript:alert(1)"},
  {key: "hero_title", value: "تصميم اختباري واضح."},
  {key: "hero_title_en", value: "Clear fixture design."}
];
const results = [];
const browser = await chromium.launch({headless: true, args: ["--no-sandbox"]});

async function until(read, accept, label) {
  const end = Date.now() + 10000;
  let value;
  do {
    value = await read();
    if (accept(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 30));
  } while (Date.now() < end);
  assert.fail(label + ": " + JSON.stringify(value));
}

async function scenario(name, options, test) {
  const state = {role: "owner", projects: defaultProjects(), portfolioMode: "rows", requestStatus: 201,
    requests: [], projectWrites: [], backendCalls: [], unexpected: [], errors: [], requestGate: null, ...options};
  const context = await browser.newContext({viewport: {width: 1440, height: 950}, colorScheme: "dark", reducedMotion: "reduce", serviceWorkers: "block"});
  context.setDefaultTimeout(10000);
  context.on("page", page => page.on("pageerror", error => state.errors.push(error.message)));
  await context.addInitScript(() => {
    window.__qaMediaPlayCalls = 0;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      window.__qaMediaPlayCalls++;
      return play.apply(this, args);
    };
  });
  const json = (route, value, status = 200) => route.fulfill({status, contentType: "application/json", headers: {
    "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, POST, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "apikey,authorization,content-type,prefer,x-upsert",
    "access-control-expose-headers": "content-range", "content-range": "0-0/1"
  }, body: status === 204 ? "" : JSON.stringify(value)});
  // A single catch-all router prevents any overlooked request from reaching a real backend.
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), path = url.pathname;
    if (url.origin === origin.origin && ["GET", "HEAD"].includes(method)) return route.continue();
    if (url.hostname.endsWith(".supabase.co")) {
      state.backendCalls.push({path, method, query: url.search});
      if (method === "OPTIONS") return json(route, {});
      if (path === "/auth/v1/token" && method === "POST") return json(route, {access_token: "mock-access-token", refresh_token: "mock-refresh-token", expires_in: 3600, user: {id: userId, email: "qa@example.invalid"}});
      if (path === "/auth/v1/user" && method === "GET") return json(route, {id: userId, email: "qa@example.invalid"});
      if (path === "/auth/v1/logout" && method === "POST") return json(route, {});
      if (path === "/rest/v1/user_roles" && method === "GET") return json(route, [{user_id: userId, role: state.role}]);
      if (path === "/rest/v1/site_settings" && method === "GET") return json(route, settings);
      if (path === "/rest/v1/portfolio_projects") {
        if (method === "GET" || method === "HEAD") {
          if (state.portfolioMode === "error") return json(route, {message: "Simulated unavailable content"}, 503);
          if (state.portfolioMode === "empty") return json(route, []);
          let rows = state.projects;
          if (url.searchParams.get("is_published") === "eq.true") rows = rows.filter(row => row.is_published);
          if (url.searchParams.has("id")) rows = rows.filter(row => "eq." + row.id === url.searchParams.get("id"));
          return json(route, rows);
        }
        if (method === "POST" && request.headers().authorization === "Bearer mock-access-token" && state.role === "owner") {
          const payload = request.postDataJSON();
          state.projectWrites.push(payload);
          const row = {...payload, id: id(40), created_at: "2026-12-06T12:00:00Z"};
          state.projects.push(row);
          return json(route, [row], 201);
        }
      }
      if (path === "/rest/v1/service_requests") {
        if (["GET", "HEAD"].includes(method)) return json(route, []);
        if (method === "POST") {
          state.requests.push(request.postDataJSON());
          if (state.requestGate) await state.requestGate;
          return json(route, state.requestStatus < 400 ? {} : {message: "Simulated request failure"}, state.requestStatus);
        }
      }
      if (["/rest/v1/blog_posts", "/rest/v1/announcements"].includes(path) && ["GET", "HEAD"].includes(method)) return json(route, []);
      if (path === "/rest/v1/services" && ["GET", "HEAD"].includes(method)) return json(route, [{id: id(60), title: "تصميم جرافيكي", title_en: "Graphic design", description: "خدمة اختبارية", description_en: "Fixture service"}]);
      state.unexpected.push(method + " " + url.href);
      return json(route, {message: "Unmocked backend operation blocked by QA"}, 501);
    }
    if (url.hostname === "qa.invalid" && request.resourceType() === "document") return route.fulfill({contentType: "text/html", body: "<!doctype html><title>Mock project destination</title><h1>QA destination</h1>"});
    // The existing admin page declares this optional Cairo font stylesheet.
    // Use its CSS fallback stack offline; never fetch Google CSS or font binaries.
    if (method === "GET" && request.resourceType() === "stylesheet" && url.href === "https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap") {
      return route.fulfill({contentType: "text/css", body: "/* Optional Cairo font is mocked; use the declared fallback font stack. */"});
    }
    if (request.resourceType() === "image") return route.fulfill({contentType: "image/svg+xml", body: imageSVG});
    if (request.resourceType() === "media") return route.fulfill({status: 204, body: ""});
    // No external font, script, analytics, assistant or other network request is allowed through.
    state.unexpected.push(method + " " + url.href);
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  const go = async path => {
    const response = await page.goto(new URL(path, origin).href, {waitUntil: "networkidle"});
    assert(response?.ok(), "Public route must load: " + path);
    await page.evaluate(() => document.fonts.ready);
  };
  const started = Date.now();
  try {
    await test({page, state, context, go});
    assert.deepEqual(state.errors, [], "Uncaught browser JavaScript errors");
    assert.deepEqual(state.unexpected, [], "Unexpected network activity was blocked");
    results.push({name, passed: true, durationMs: Date.now() - started});
    console.log("PASS " + name);
  } catch (error) {
    results.push({name, passed: false, durationMs: Date.now() - started, error: error.message, browserErrors: state.errors, blockedRequests: state.unexpected});
    await page.screenshot({path: output + "/failure-" + name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".png", fullPage: true, animations: "disabled"}).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

const getFilters = page => page.locator("#portfolioFilters button").allTextContents();
const cardIds = page => page.locator("#portfolioList .cms-card").evaluateAll(nodes => nodes.map(node => node.dataset.projectId).sort());
const filter = (page, label) => page.locator("#portfolioFilters").getByRole("button", {name: label, exact: true}).click();
const assertNoPublicOffers = state => assert(!state.backendCalls.some(call => call.path === "/rest/v1/announcements"), "Public portfolio must not fetch offers");
const fillRequest = async (page, values = {}) => {
  const value = {name: "صفا اختبار", phone: "+٩٧٢ ٥٩ ٤٧٥ ٣٦٩٩", service: "web", details: "تفاصيل طلب تجريبي", ...values};
  for (const field of ["name", "phone", "details"]) await page.locator('#serviceRequest [name="' + field + '"]').fill(value[field]);
  await page.locator('#serviceRequest [name="service"]').selectOption(value.service);
};

try {
  await scenario("portfolio types links and media dialogs", {}, async ({page, state, context, go}) => {
    await go("/");
    assert.deepEqual(await getFilters(page), filtersAR);
    assert.equal(await page.locator("#portfolioList .cms-card").count(), 6);
    await page.locator("#portfolioList .cms-more").click();
    assert.equal(await page.locator("#portfolioList .cms-card").count(), 7);
    assert.equal(await page.locator('[data-project-id="' + id(7) + '"],[data-project-id="' + id(8) + '"]').count(), 0, "Offers and drafts must stay out of public work");
    await filter(page, "تصميم");
    assert.deepEqual(await cardIds(page), [id(1), id(4), id(9)], "Legacy Design, Printing and general categories map to design");
    await filter(page, "فيديو");
    assert.deepEqual(await cardIds(page), [id(2), id(5)], "Video media and Arabic legacy video categories map to video");
    await filter(page, "موقع إلكتروني");
    assert.deepEqual(await cardIds(page), [id(3), id(6)]);
    const visit = page.locator('[data-project-id="' + id(3) + '"] .project-visit');
    assert.equal(await visit.getAttribute("href"), "https://qa.invalid/website");
    assert.equal(await visit.getAttribute("target"), "_blank");
    assert.match(await visit.getAttribute("rel"), /noopener/);
    assert.match(await visit.getAttribute("rel"), /noreferrer/);
    assert.equal(await page.locator('[data-project-id="' + id(6) + '"] .project-visit').count(), 0, "Unsafe website URL must not become a link");
    const popupWait = context.waitForEvent("page");
    await visit.click();
    const popup = await popupWait;
    await popup.waitForLoadState();
    assert.equal(popup.url(), "https://qa.invalid/website");
    assert.equal(await popup.evaluate(() => window.opener), null);
    await popup.close();
    await filter(page, "تصميم");
    const imageButton = page.locator('[data-project-id="' + id(1) + '"] .studio-media-button');
    await imageButton.click();
    await page.locator("dialog.studio-lightbox[open] img").waitFor();
    assert.equal(await page.locator(".cms-lightbox-close").evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("Escape");
    await page.locator("dialog.studio-lightbox").waitFor({state: "detached"});
    assert.equal(await imageButton.evaluate(node => node === document.activeElement), true, "Image dialog restores trigger focus");
    await filter(page, "فيديو");
    assert.equal(await page.locator("#portfolioList video").count(), 0, "Gallery must not preload inline videos");
    const videoButton = page.locator('[data-project-id="' + id(2) + '"] .studio-media-button');
    await videoButton.click();
    const video = page.locator("dialog.studio-lightbox[open] video");
    await video.waitFor();
    assert.deepEqual(await video.evaluate(node => ({autoplay: node.autoplay, paused: node.paused, controls: node.controls, preload: node.preload})), {autoplay: false, paused: true, controls: true, preload: "none"});
    assert.equal(await page.evaluate(() => window.__qaMediaPlayCalls), 0, "Opening video must not call play");
    await page.keyboard.press("Escape");
    await page.locator("dialog.studio-lightbox").waitFor({state: "detached"});
    assert.equal(await videoButton.evaluate(node => node === document.activeElement), true, "Video dialog restores trigger focus");
    await go("/project/?id=" + id(3));
    assert.equal(await page.locator("#projectDetail .project-visit").getAttribute("href"), "https://qa.invalid/website");
    assertNoPublicOffers(state);
  });

  for (const mode of ["empty", "error"]) await scenario("portfolio " + mode + " keeps usable filters", {portfolioMode: mode}, async ({page, state, go}) => {
    await go("/work/");
    assert.deepEqual(await getFilters(page), filtersAR);
    await page.locator(".cms-state--" + mode).waitFor();
    await filter(page, "موقع إلكتروني");
    assert.deepEqual(await getFilters(page), filtersAR);
    assert.equal(await page.locator('#portfolioFilters [aria-pressed="true"]').innerText(), "موقع إلكتروني");
    if (mode === "error") {
      state.portfolioMode = "rows";
      await page.getByRole("button", {name: "إعادة المحاولة", exact: true}).click();
      await page.locator("#portfolioList .cms-card").first().waitFor();
      assert.deepEqual(await cardIds(page), [id(3), id(6)]);
    }
    assertNoPublicOffers(state);
  });

  await scenario("reject non HTTPS and credentialed website URLs", {projects: [
    fixture(11, {category: "web", project_url: "http://qa.invalid/site"}),
    fixture(12, {category: "website", project_url: "https://name:password@qa.invalid/site"}),
    fixture(13, {category: "موقع إلكتروني", project_url: "javascript:alert(1)"})
  ]}, async ({page, go}) => {
    await go("/work/");
    await filter(page, "موقع إلكتروني");
    assert.equal(await page.locator("#portfolioList .cms-card").count(), 3);
    assert.equal(await page.locator(".project-visit").count(), 0);
    await go("/project/?id=" + id(12));
    assert.equal(await page.locator("#projectDetail .project-visit").count(), 0);
  });

  await scenario("theme language and contact settings persist", {}, async ({page, state, go}) => {
    await go("/");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(await page.locator("#hero-title").innerText(), "تصميم اختباري واضح.");
    assert.equal(await page.locator('#contact a[href^="mailto:"]').getAttribute("href"), "mailto:studio@qa.invalid");
    assert.equal(await page.locator('#contact a[href^="tel:"]').getAttribute("href"), "tel:+970599000000");
    assert.equal(await page.locator("#contact .contact-arrow").getAttribute("href"), "https://wa.me/970599000000");
    assert.equal(await page.locator('#contact a[href*="facebook.com"]').getAttribute("href"), "https://www.facebook.com/qa-studio");
    assert.equal(await page.locator('#studioSocials a[href*="instagram.com"]').count(), 1);
    assert.equal(await page.locator('#studioSocials a[href^="javascript:"]').count(), 0);
    await page.screenshot({path: output + "/homepage-desktop-dark.png", fullPage: true, animations: "disabled"});
    await page.locator("#themeToggle").click();
    await page.locator("#languageToggle").click();
    await until(() => getFilters(page), value => JSON.stringify(value) === JSON.stringify(filtersEN), "English filters");
    assert.equal(await page.locator("html").getAttribute("dir"), "ltr");
    assert.equal(await page.locator("#hero-title").innerText(), "Clear fixture design.");
    await go("/work/");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    assert.deepEqual(await getFilters(page), filtersEN);
    await page.locator("#languageToggle").click();
    await go("/");
    assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
    assert.equal(await page.locator("#hero-title").innerText(), "تصميم اختباري واضح.");
    await page.setViewportSize({width: 375, height: 900});
    await page.screenshot({path: output + "/homepage-mobile-light.png", fullPage: true, animations: "disabled"});
    assertNoPublicOffers(state);
  });

  await scenario("four field request validation success error and duplicate guard", {}, async ({page, state, go}) => {
    await go("/");
    const form = page.locator("#serviceRequest"), submit = form.locator('button[type="submit"]');
    assert.deepEqual(await form.locator(".form-row input,.form-row select,.form-row textarea").evaluateAll(nodes => nodes.map(node => node.name)), ["name", "phone", "service", "details"]);
    assert.equal(await form.locator('[name="email"]').count(), 0);
    assert.equal(await form.locator('[name="name"]').getAttribute("maxlength"), "100");
    assert.equal(await form.locator('[name="details"]').getAttribute("maxlength"), "2000");
    await fillRequest(page);
    // A malformed client can bypass maxlength; the submit handler must still enforce the DB limits.
    for (const [field, length] of [["name", 101], ["details", 2001]]) {
      await fillRequest(page);
      await form.evaluate((node, value) => {node.elements[value.field].value = "x".repeat(value.length); node.dispatchEvent(new Event("submit", {bubbles: true, cancelable: true}));}, {field, length});
      await page.locator("#requestError").waitFor({state: "visible"});
      assert.equal(state.requests.length, 0, "Over-limit form must not reach backend");
    }
    await fillRequest(page, {phone: "+123"});
    await submit.click();
    await page.locator("#requestError").waitFor({state: "visible"});
    assert.equal(state.requests.length, 0, "Invalid phone must not be sent");
    await fillRequest(page, {name: "ن".repeat(100), details: "ت".repeat(2000)});
    let release;
    state.requestGate = new Promise(resolve => {release = resolve;});
    try {
      await form.evaluate(node => {node.requestSubmit(); node.requestSubmit();});
      await until(() => state.requests.length, value => value === 1, "First mock request");
      assert.equal(await submit.isDisabled(), true);
      assert.equal(await form.getAttribute("aria-busy"), "true");
      assert.deepEqual(Object.keys(state.requests[0]).sort(), ["details", "name", "phone", "services"]);
      assert.equal(state.requests[0].name.length, 100);
      assert.equal(state.requests[0].details.length, 2000);
      assert.equal(state.requests[0].phone, "+972594753699", "Arabic digits are normalized");
      assert.deepEqual(state.requests[0].services, ["موقع إلكتروني"]);
    } finally {release(); state.requestGate = null;}
    await page.locator("#requestStatus").waitFor({state: "visible"});
    assert.equal(state.requests.length, 1, "Rapid duplicate submit creates one request");
    assert.equal(await form.locator('[name="name"]').inputValue(), "");
    assert.equal(await submit.isDisabled(), false);
    state.requestStatus = 503;
    await fillRequest(page, {details: "احتفظ بهذه التفاصيل عند فشل الاتصال"});
    await submit.click();
    await page.locator("#requestError").waitFor({state: "visible"});
    assert.equal(await page.locator("#requestStatus").isVisible(), false);
    assert.equal(await form.locator('[name="details"]').inputValue(), "احتفظ بهذه التفاصيل عند فشل الاتصال");
    assert.equal(await submit.isDisabled(), false);
    state.requestStatus = 201;
    await submit.click();
    await page.locator("#requestStatus").waitFor({state: "visible"});
    assert.equal(state.requests.length, 3, "User retry succeeds after a server error");
    assertNoPublicOffers(state);
  });

  await scenario("responsive routes and mobile navigation", {}, async ({page, state, go}) => {
    const routes = ["/", "/work/", "/videos/", "/project/?id=" + id(1), "/blog/", "/services.html"];
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({width, height: 900});
      for (const route of routes) {
        await go(route);
        const dimensions = await page.evaluate(() => ({viewport: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth}));
        assert(dimensions.html <= dimensions.viewport + 1 && dimensions.body <= dimensions.viewport + 1, "Horizontal overflow at " + width + "px on " + route + ": " + JSON.stringify(dimensions));
        const targets = await page.locator("#navigation a").evaluateAll(nodes => nodes.map(node => ({path: new URL(node.href).pathname, hash: new URL(node.href).hash})));
        const sections = targets.filter(target => target.hash);
        assert.deepEqual(sections.map(target => target.hash).sort(), ["#about", "#contact", "#portfolio", "#request"], "Header must retain its four section links on " + route);
        assert(sections.every(target => target.path === "/"), "Header section links must lead to the homepage on " + route);
        assert(targets.filter(target => !target.hash).every(target => target.path === "/admin/"), "Any header administration link must lead to /admin/ on " + route);
      }
    }
    await page.setViewportSize({width: 800, height: 900});
    await go("/");
    const menu = page.locator("#menu"), nav = page.locator("#navigation");
    assert.equal(await menu.isVisible(), true);
    assert.equal(await nav.isVisible(), false);
    await menu.click();
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    assert.equal(await nav.evaluate(node => node.classList.contains("is-open")), true);
    assert.equal(await nav.isVisible(), true);
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(await nav.isVisible(), false);
    assert.equal(await menu.evaluate(node => node === document.activeElement), true);
    await menu.click();
    await nav.locator('a[href="#portfolio"]').click();
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(await nav.evaluate(node => node.classList.contains("is-open")), false);
    await go("/videos/");
    assert.equal(await page.locator("#videoList .cms-card").count(), 2);
    assert.equal(await page.locator("#videoList video[autoplay]").count(), 0);
    await go("/project/");
    assert.equal(await page.locator("#projectDetail h1").innerText(), "المشروع غير متاح");
    assertNoPublicOffers(state);
  });

  await scenario("mock owner draft website save and client rejection", {}, async ({page, state, go}) => {
    const login = async () => {
      await page.locator("#email").fill("qa@example.invalid");
      await page.locator("#password").fill("test-password-never-sent-to-a-server");
      await page.locator('#loginForm button[type="submit"]').click();
    };
    await go("/admin/");
    await login();
    await page.locator("#appView").waitFor({state: "visible"});
    await page.locator('#nav [data-page="portfolio"]').click();
    await page.locator("#addItem").click();
    const editor = page.locator("#itemForm");
    assert.deepEqual(await editor.locator('[name="category"] option').allTextContents(), ["تصميم", "فيديو", "موقع إلكتروني"]);
    await editor.locator('[name="title"]').fill("موقع اختبار كمسودة");
    await editor.locator('[name="description"]').fill("هذه بيانات اختبار محلية فقط");
    await editor.locator('[name="category"]').selectOption("web");
    assert.equal(await editor.locator('[name="project_url"]').isVisible(), true);
    await editor.locator('[name="project_url"]').fill("http://qa.invalid/draft");
    await editor.getByRole("button", {name: "حفظ كمسودة", exact: true}).click();
    await until(() => page.locator("#notice").innerText(), value => value.includes("HTTPS"), "Unsafe admin website link rejected");
    assert.equal(state.projectWrites.length, 0);
    await editor.locator('[name="project_url"]').fill("https://qa.invalid/draft");
    await editor.locator('[name="challenge"]').fill("تحدي تجريبي محفوظ");
    await editor.locator('[name="is_published"]').check();
    await editor.getByRole("button", {name: "حفظ كمسودة", exact: true}).click();
    await until(() => page.locator("#notice").innerText(), value => value === "تم الحفظ بنجاح", "Draft saved in mock backend");
    assert.equal(state.projectWrites.length, 1);
    assert.equal(state.projectWrites[0].category, "web");
    assert.equal(state.projectWrites[0].project_url, "https://qa.invalid/draft");
    assert.equal(state.projectWrites[0].is_published, false);
    assert.equal(state.projectWrites[0].challenge, "تحدي تجريبي محفوظ");
    await page.screenshot({path: output + "/admin-owner-draft.png", fullPage: true, animations: "disabled"});
    await page.locator('#nav [data-page="users"]').click();
    await page.locator("#assignRole").waitFor();
    await page.locator("#logout").click();
    await page.locator("#loginView").waitFor({state: "visible"});
    state.role = "client";
    const contentReads = state.backendCalls.filter(call => call.path === "/rest/v1/portfolio_projects").length;
    await login();
    await until(() => page.locator("#loginError").innerText(), value => value === "هذا الحساب غير مخوّل للدخول إلى الإدارة.", "Ordinary client denied");
    assert.equal(await page.locator("#appView").isVisible(), false);
    assert.equal(await page.locator("#loginView").isVisible(), true);
    assert.equal(state.backendCalls.filter(call => call.path === "/rest/v1/portfolio_projects").length, contentReads, "Denied user must not load private dashboard content");
    assert.equal(state.projectWrites.length, 1);
  });

  console.log("PASS all browser scenarios; backend/auth/request/project writes were mocked, with no production traffic.");
} finally {
  await writeFile(output + "/summary.json", JSON.stringify({localOrigin: origin.origin, generatedAt: new Date().toISOString(), scenarios: results}, null, 2));
  await browser.close();
}
