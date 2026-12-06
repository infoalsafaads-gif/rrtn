/* The existing text assistant connects only after the visitor sends a question. */
(() => {
  "use strict";
  const dialog = document.querySelector("#chatPanel");
  const toggle = document.querySelector("#chatToggle");
  if (!dialog || !toggle || typeof createCompanyChat !== "function") return;
  const log = document.querySelector("#chatMessages");
  const input = document.querySelector("#chatInput");
  const status = document.querySelector("#chatStatus");
  const form = document.querySelector("#chatForm");
  const button = form.querySelector("button");
  const agent = createCompanyChat("agent_7701m8pxvj7aer6swh0cfev075t1");
  const tx = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  let sending = false;

  function append(text, who) {
    const bubble = document.createElement("p");
    bubble.className = "chat-bubble " + who;
    bubble.dir = "auto";
    bubble.textContent = text;
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
  }
  function localize() {
    dialog.setAttribute("aria-label", tx("مساعد الصفا", "AL SAFA assistant"));
    input.setAttribute("aria-label", tx("سؤالك للمساعد", "Your question"));
    input.placeholder = tx("اكتب سؤالك…", "Type your question…");
    document.querySelector("#chatClose").setAttribute("aria-label", tx("إغلاق المساعد", "Close assistant"));
    status.textContent = sending ? tx("جارٍ تحضير الرد…", "Preparing a reply…") : tx("اسأل عن الخدمات أو طريقة الطلب.", "Ask about services or starting a project.");
  }
  toggle.addEventListener("click", () => {
    if (!dialog.open) dialog.showModal();
    toggle.setAttribute("aria-expanded", "true");
    if (!log.children.length) append(tx("أهلًا! كيف أساعدك في مشروع التصميم أو الفيديو أو الموقع؟", "Hello! How can I help with your design, video or website project?"), "bot");
    input.focus();
  });
  document.querySelector("#chatClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    toggle.setAttribute("aria-expanded", "false");
    toggle.focus();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || sending) return;
    append(question, "user");
    input.value = "";
    sending = true;
    button.disabled = true;
    localize();
    try {
      const language = /[\u0600-\u06ff]/.test(question) ? "ar" : document.documentElement.lang;
      const answer = await agent.ask(question, language);
      append(answer, "bot");
    } catch {
      append(tx("المساعد الآلي غير متاح الآن. يمكنك تعبئة نموذج «ابدأ مشروعك» أو التواصل عبر واتساب في آخر الصفحة.", "The assistant is unavailable right now. Please use the project form or the WhatsApp link at the end of the page."), "bot");
    } finally {
      sending = false;
      button.disabled = false;
      localize();
    }
  });
  window.addEventListener("safa:language", localize);
  localize();
})();
