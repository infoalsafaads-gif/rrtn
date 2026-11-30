"use strict";
(()=>{const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],root=document.documentElement,hero=$(".hero"),lang=()=>T[root.lang]?root.lang:"ar";const ui={"ar":{"assistant":"المساعد الذكي","status":"عربي · English · 中文","working":"عم بحضّر الرد…","limited":"المعلومات الأساسية متاحة","fallbackMessage":"تعذّر الاتصال بالمساعد الذكي. هذا رد من معلومات الموقع المتاحة.","placeholder":"اكتب سؤالك هنا…","welcome":"أهلاً! أنا مساعد الصفا. كيف أساعدك في اختيار خدمة التصميم أو التصوير أو التسويق؟","suggest":["ما خدمات الصفا؟","كيف أطلب خدمة؟","ما المناسب لإعلان منتجي؟","كيف أتواصل معكم؟"],"call":"اتصل بنا","request":"طلب خدمة","whatsapp":"واتساب","slides":[["تصوير · إنتاج إعلامي","من التصوير إلى الشاشة","إنتاج فيديوهات إعلانية ومونتاج وتصوير تجاري."],["تصميم · تسويق رقمي","هوية بصرية ورسالة واضحة","تصميم إعلانات ومحتوى وإدارة صفحات وحملات رقمية."]]},"en":{"assistant":"AI assistant","status":"العربية · English · 中文","working":"Preparing a reply…","limited":"Basic information available","fallbackMessage":"The AI assistant is unavailable. This reply uses information from the website.","placeholder":"Ask a question…","welcome":"Hello! I’m AL SAFA’s assistant. How can I help you choose a design, production or marketing service?","suggest":["What services do you offer?","How do I request a service?","What suits my product ad?","How do I contact you?"],"call":"Call us","request":"Request a service","whatsapp":"WhatsApp","slides":[["Photography · Media production","From camera to screen","Advertising video production, editing and commercial photography."],["Design · Digital marketing","Visual identity and clear communication","Advertising design, content and digital campaigns."]]},"zh":{"assistant":"AI 助手","status":"العربية · English · 中文","working":"正在准备回复…","limited":"可查询基本信息","fallbackMessage":"AI 助手暂时无法连接，以下回复来自网站提供的信息。","placeholder":"请输入问题…","welcome":"您好！我是 AL SAFA 助手，可以协助选择设计、制作或营销服务。","suggest":["有哪些服务？","如何申请服务？","如何宣传产品？","如何联系？"],"call":"致电","request":"申请服务","whatsapp":"WhatsApp","slides":[["摄影 · 媒体制作","从摄影到屏幕","广告视频制作、剪辑与商业摄影。"],["设计 · 数字营销","视觉识别与清晰传播","广告设计、内容与数字营销活动。"]]}};const phone="+972 59 475 3699",mail="info.alsafa.ads@gmail.com",wa="https://wa.me/972594753699";
  function questionLanguage(question, fallback = lang()) {
    if (/بالصيني|用中文|(?:reply|answer|respond) in Chinese/i.test(question))
      return "zh";
    if (
      /بالإنجليزي|بالانجليزي|用英语|(?:reply|answer|respond) in English/i.test(
        question,
      )
    )
      return "en";
    if (/بالعربي|用阿拉伯语|(?:reply|answer|respond) in Arabic/i.test(question))
      return "ar";
    if (/\p{Script=Han}/u.test(question)) return "zh";
    if (/\p{Script=Arabic}/u.test(question)) return "ar";
    if (/[a-z]/i.test(question)) return "en";
    return fallback;
  }


function intent(q){const x=String(q).toLowerCase();if(/سعر|أسعار|تكلف|price|cost|budget|价格/.test(x))return "price";if(/واتس|whatsapp|联系|رقم|هاتف|اتصل|phone|contact|تواصل/.test(x))return "contact";if(/طلب|كيف|request|process|流程|需求/.test(x))return "request";if(/خدم|شعار|تصميم|هوية|service|logo|design|服务|设计/.test(x))return "services";return "unknown"}
function answer(q,l=questionLanguage(q)){const k=intent(q),t=T[l];if(k==="services")return [t.v1t,t.v2t,t.v3t,t.v4t].join(" · ");if(k==="request")return t.requestIntro+" https://alsafa.online/#request";if(k==="contact")return t.cP+" "+phone+" | "+wa+" | "+mail;if(k==="price")return ({ar:"السعر يعتمد على تفاصيل المشروع. للاستفسار:",en:"Pricing depends on the project brief. Enquire:",zh:"价格取决于项目需求，请联系："})[l]+" "+wa;return t.cP+" "+wa}
  const slides = [{target:"#services",label:"exploreServices"},{target:"#business",label:"viewBranches",photo:"https://images.pexels.com/photos/4793154/pexels-photo-4793154.jpeg?auto=compress&cs=tinysrgb&w=1800"},{target:"#request",label:"quote",photo:"https://images.pexels.com/photos/19761838/pexels-photo-19761838.jpeg?auto=compress&cs=tinysrgb&w=1800"}];
  const controls = $$(".slide-controls button[data-slide]");
  const slideAction = $("#slideAction");
  const alternatePhoto = $(".hero-alt");
  const pauseButton = $("#pauseSlide");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const labels = {
    ar: {
      prev: "الشريحة السابقة",
      next: "الشريحة التالية",
      slide: "الشريحة",
      play: "تشغيل العرض",
      pause: "إيقاف العرض مؤقتاً",
      close: "إغلاق",
      ask: "اسأل مساعد الشركة",
      send: "إرسال",
      filters: "فئات المشاريع",
      more: "عرض صورة",
    },
    en: {
      prev: "Previous slide",
      next: "Next slide",
      slide: "Slide",
      play: "Play slideshow",
      pause: "Pause slideshow",
      close: "Close",
      ask: "Ask the company assistant",
      send: "Send",
      filters: "Project categories",
      more: "View image of",
    },
    zh: {
      prev: "上一张",
      next: "下一张",
      slide: "幻灯片",
      play: "播放幻灯片",
      pause: "暂停幻灯片",
      close: "关闭",
      ask: "向公司助手提问",
      send: "发送",
      filters: "项目类别",
      more: "查看图片",
    },
  };
  let slide = 0;
  let paused = motion.matches;

  function show(number) {
    slide = (number + slides.length) % slides.length;
    const { target, label, photo } = slides[slide];
    const language = lang();
    const strings = T[language];
    const [kicker, heading, description] =
      slide === 0
        ? [strings.kick, strings.h1, strings.hsub]
        : ui[language].slides[slide - 1];
    hero.dataset.slide = String(slide);
    hero.querySelector(".k").textContent = kicker;
    hero.querySelector("h1").textContent = heading;
    hero.querySelector(".hc p").textContent = description;
    slideAction.href = target;
    slideAction.textContent = strings[label];
    if (photo) alternatePhoto.style.backgroundImage = 'url("' + photo + '")';
    $("#slideNum").textContent = String(slide + 1).padStart(2, "0");
    controls.forEach((button, index) => {
      button.setAttribute("aria-pressed", String(index === slide));
    });
  }

  function updatePause() {
    pauseButton.textContent = paused ? "▶" : "Ⅱ";
    pauseButton.setAttribute(
      "aria-label",
      labels[lang()][paused ? "play" : "pause"],
    );
  }

  $("#prevSlide").addEventListener("click", () => show(slide - 1));
  $("#nextSlide").addEventListener("click", () => show(slide + 1));
  pauseButton.addEventListener("click", () => {
    paused = !paused;
    updatePause();
  });
  controls.forEach((button, index) =>
    button.addEventListener("click", () => show(index)),
  );
  motion.addEventListener("change", (event) => {
    if (event.matches) paused = true;
    updatePause();
  });
  setInterval(() => {
    if (
      !paused &&
      !document.hidden &&
      !hero.matches(":hover") &&
      !hero.contains(document.activeElement)
    ) {
      show(slide + 1);
    }
  }, 10000);

  const panel = $("#chatPanel"),
    toggle = $("#chatToggle"),
    log = $("#chatMessages"),
    input = $("#chatInput"),
    suggest = $("#chatSuggestions"),
    submit = $("#chatForm button"),
    chatStatus = $("#chatStatus");
  const agent = createCompanyChat("agent_7701m8pxvj7aer6swh0cfev075t1");
  let sending = false;
  let lastLanguage;
  let status = "status";
  let greeting;

  function setStatus(next) {
    status = next;
    chatStatus.textContent = ui[lang()][status];
  }

  function setSending(active) {
    sending = active;
    submit.disabled = active;
    suggest.querySelectorAll("button").forEach((button) => {
      button.disabled = active;
    });
  }
  function append(text, who) {
    const d = document.createElement("div");
    d.className = "chat-bubble " + who;
    d.dir = "auto";
    d.textContent = text;
    log.append(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  async function send(question) {
    const q = question.trim();
    if (!q || sending) return;
    append(q, "user");
    input.value = "";
    setSending(true);
    setStatus("working");
    const language = questionLanguage(q, lastLanguage || lang());
    lastLanguage = language;
    try {
      append(await agent.ask(q, language), "bot");
      setStatus("status");
    } catch {
      const copy = ui[language];
      append(copy.fallbackMessage + "\n\n" + answer(q, language), "bot");
      setStatus("limited");
    } finally {
      setSending(false);
    }
  }
  function open(v) {
    panel.hidden = !v;
    toggle.setAttribute("aria-expanded", String(v));
    if (v) {
      if (!greeting) greeting = append(ui[lang()].welcome, "bot");
      input.focus();
    } else toggle.focus();
  }
  toggle.onclick = () => open(panel.hidden);
  $("#chatClose").onclick = () => open(false);
  $("#chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    send(input.value);
  });
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") open(false);
  });
  function localize() {
    const u = ui[lang()];
    if (greeting) greeting.textContent = u.welcome;
    $$("[data-x]").forEach(
      (el) => (el.textContent = u[el.dataset.x] || el.textContent),
    );
    setStatus(status);
    input.placeholder = u.placeholder;
    suggest.replaceChildren();
    u.suggest.forEach((q) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = q;
      b.disabled = sending;
      b.onclick = () => send(q);
      suggest.append(b);
    });
    const l = labels[lang()];
    $("#prevSlide").setAttribute("aria-label", l.prev);
    $("#nextSlide").setAttribute("aria-label", l.next);
    controls.forEach((button, index) =>
      button.setAttribute("aria-label", l.slide + " " + (index + 1)),
    );
    $("#chatClose").setAttribute("aria-label", l.close);
    $("#chatForm button").setAttribute("aria-label", l.send);
    panel.setAttribute("aria-label", u.assistant);
    input.setAttribute("aria-label", l.ask);
    show(slide);
    updatePause();
  }
  localize();
  $$(".lang button").forEach((b) => b.addEventListener("click", localize));
  window.SafaAssistant = { answer, intent };
})();
