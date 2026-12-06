/* Requests are stored in the existing CMS; no privileged credentials are used. */
(() => {
  "use strict";
  const form = document.querySelector("#serviceRequest");
  if (!form) return;
  const error = document.querySelector("#requestError");
  const status = document.querySelector("#requestStatus");
  const button = form.querySelector('button[type="submit"]');
  const label = button.querySelector("[data-submit-label]") || button;
  const tx = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const services = {design: "تصميم", video: "فيديو", web: "موقع إلكتروني", other: "مشروع مخصص"};
  let pending = false;
  let outcome = "";

  function message(kind, ar, en) {
    const node = kind === "error" ? error : status;
    node.dataset.ar = ar;
    node.dataset.en = en;
    node.textContent = tx(ar, en);
    node.hidden = false;
    node.focus({preventScroll: true});
  }
  function labels() {
    label.textContent = pending ? tx("جارٍ الإرسال…", "Sending…") : tx("أرسل فكرتك", "Send your idea");
    for (const node of [error, status]) {
      if (!node.hidden && node.dataset.ar) node.textContent = tx(node.dataset.ar, node.dataset.en);
    }
  }
  window.addEventListener("safa:language", labels);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (pending) return;
    error.hidden = true;
    status.hidden = true;
    const values = new FormData(form);
    if (String(values.get("website") || "").trim()) {
      message("error", "تعذّر إرسال الطلب. تواصل معي عبر واتساب.", "The request could not be sent. Please contact me on WhatsApp.");
      return;
    }
    const name = String(values.get("name") || "").trim();
    const phone = String(values.get("phone") || "").trim()
      .replace(/[٠-٩]/g, character => String(character.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, character => String(character.charCodeAt(0) - 1776))
      .replace(/[ ()-]/g, "");
    const details = String(values.get("details") || "").trim();
    const service = services[String(values.get("service") || "")];
    if (!name || name.length > 100 || !details || details.length > 2000 || !service || !form.reportValidity()) {
      message("error", "أكمل اسمك ورقمك ونوع المشروع ووصفًا مختصرًا.", "Please add your name, number, project type and a short description.");
      return;
    }
    if (!/^\+?[0-9]{7,15}$/.test(phone)) {
      message("error", "اكتب رقم هاتف صحيحًا من 7 إلى 15 رقمًا، مع مفتاح البلد إذا لزم.", "Please enter a valid phone number of 7 to 15 digits, including the country code if needed.");
      form.elements.phone.focus();
      return;
    }
    pending = true;
    outcome = "";
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    labels();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/service_requests", {
        method: "POST",
        headers: {
          apikey: "sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw",
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        signal: controller.signal,
        body: JSON.stringify({name, phone, details, services: [service]})
      });
      if (!response.ok) {
        const failure = new Error("Request not accepted");
        failure.status = response.status;
        throw failure;
      }
      form.reset();
      outcome = "success";
      message("success", "وصلت فكرتك بنجاح. سأتواصل معك على الرقم اللي تركته.", "Your idea was received. I’ll contact you at the number you provided.");
    } catch (failure) {
      if (failure.name === "AbortError") {
        message("error", "استغرق الاتصال وقتًا طويلًا، ولم نتأكد من استلام الطلب. تواصل عبر واتساب قبل إعادة الإرسال.", "The connection timed out and receipt could not be confirmed. Please contact me on WhatsApp before submitting again.");
      } else if (failure.status === 429) {
        message("error", "في محاولات كثيرة الآن. انتظر قليلًا، أو تواصل عبر واتساب.", "There have been too many attempts. Please wait a little or contact me on WhatsApp.");
      } else {
        message("error", "تعذّر تأكيد إرسال الطلب. احتفظنا بما كتبته؛ جرّب لاحقًا أو تواصل عبر واتساب.", "The request could not be confirmed. Your details are still here; try later or contact me on WhatsApp.");
      }
    } finally {
      clearTimeout(timeout);
      pending = false;
      button.disabled = false;
      form.setAttribute("aria-busy", "false");
      form.dataset.state = outcome;
      labels();
    }
  });
})();
