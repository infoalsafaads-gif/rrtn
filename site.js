/* Shared public-page interactions: language, navigation and current year. */
(() => {
  "use strict";
  const root = document.documentElement;
  const languageButton = document.querySelector("#languageToggle");
  const menu = document.querySelector("#menu");
  const nav = document.querySelector("#navigation");
  const readLanguage = () => {
    try { return localStorage.getItem("safa-lang"); } catch { return null; }
  };

  function localize() {
    const english = root.lang === "en";
    root.dir = english ? "ltr" : "rtl";
    document.querySelectorAll("[data-folio-ar]").forEach(node => {
      node.textContent = english ? (node.dataset.folioEn || node.dataset.folioAr) : node.dataset.folioAr;
    });
    document.querySelectorAll("[data-placeholder-ar]").forEach(node => {
      node.placeholder = english ? node.dataset.placeholderEn : node.dataset.placeholderAr;
    });
    if (languageButton) {
      languageButton.textContent = english ? "عربي" : "EN";
      languageButton.setAttribute("aria-label", english ? "التبديل إلى العربية" : "Switch to English");
    }
    if (nav) nav.setAttribute("aria-label", english ? "Main navigation" : "القائمة الرئيسية");
    if (menu) menu.setAttribute("aria-label", english ? "Toggle navigation" : "فتح وإغلاق القائمة");
    const brand = document.querySelector(".brand");
    if (brand) brand.setAttribute("aria-label", english ? "AL SAFA — Home" : "الصفا — الرئيسية");
    const contactArrow = document.querySelector(".contact-arrow");
    if (contactArrow) contactArrow.setAttribute("aria-label", english ? "Chat on WhatsApp" : "تواصل عبر واتساب");
    document.querySelectorAll("[data-year]").forEach(node => node.textContent = new Date().getFullYear());
    window.dispatchEvent(new CustomEvent("safa:language"));
  }

  function setLanguage(lang) {
    if (!["ar", "en"].includes(lang)) return;
    try { localStorage.setItem("safa-lang", lang); } catch {}
    if (root.lang === lang) localize();
    else root.lang = lang;
  }

  function closeMenu(returnFocus = false) {
    if (!menu || !nav) return;
    nav.classList.remove("is-open");
    menu.setAttribute("aria-expanded", "false");
    if (returnFocus) menu.focus();
  }

  menu?.addEventListener("click", () => {
    const open = menu.getAttribute("aria-expanded") !== "true";
    menu.setAttribute("aria-expanded", String(open));
    nav?.classList.toggle("is-open", open);
  });
  nav?.addEventListener("click", event => {
    if (event.target.closest("a")) closeMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu?.getAttribute("aria-expanded") === "true") closeMenu(true);
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".site-header")) closeMenu();
  });
  matchMedia("(max-width: 800px)").addEventListener("change", () => closeMenu());
  languageButton?.addEventListener("click", () => setLanguage(root.lang === "ar" ? "en" : "ar"));
  new MutationObserver(localize).observe(root, {attributes: true, attributeFilter: ["lang"]});
  const savedLanguage = readLanguage();
  if (savedLanguage === "ar" || savedLanguage === "en") root.lang = savedLanguage;
  localize();
  window.addEventListener("storage", event => {
    if (event.key === "safa-lang" && ["ar", "en"].includes(event.newValue)) root.lang = event.newValue;
  });
})();
