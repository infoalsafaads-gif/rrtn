(()=>{
"use strict";
const root=document.documentElement,base="https://kihfrehwkbnlbizuftnz.supabase.co/rest/v1/",key="sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw";
const defaults={contact_phone:"+972594753699",contact_email:"info.alsafa.ads@gmail.com",whatsapp_number:"972594753699",facebook_url:"https://www.facebook.com/profile.php?id=61596477453982",brand_accent:"#f5b900"};
const supported=["hero_title","hero_description","about_text","hero_title_en","hero_description_en","about_text_en","skills_design","skills_web","skills_ai","process_1","process_2","process_3","process_4","process_5","process_1_en","process_2_en","process_3_en","process_4_en","process_5_en","contact_phone","contact_email","whatsapp_number","facebook_url","instagram_url","behance_url","linkedin_url","youtube_url","brand_accent"];
let settings={...defaults};window.SafaConfig=settings;
const phone=v=>/^\+?[0-9 ()-]{7,25}$/.test(v||"")?String(v).replace(/[ ()-]/g,""):null;
const email=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v||"")?v:null;
const social=(v,hosts)=>{try{const u=new URL(v);return u.protocol==="https:"&&hosts.some(h=>u.hostname===h||u.hostname.endsWith("."+h))?u.href:null}catch{return null}};
function label(a,value){const target=a.querySelector("bdi")||a.querySelector("small");if(target)target.textContent=value;else if(!a.children.length&&/[0-9@]/.test(a.textContent))a.textContent=value}
function apply(){
 const locale=root.lang==="en"?"en":"ar",en=locale==="en";
 document.querySelectorAll("[data-setting]").forEach(n=>{const k=n.dataset.setting;if(!supported.includes(k))return;const v=en?(settings[k+"_en"]||n.dataset.folioEn):(settings[k]||n.dataset.folioAr);if(typeof v==="string"&&v)n.textContent=v;});
 if(typeof T!=="undefined"){for(const [setting,field] of [["hero_title","h1"],["hero_description","hsub"],["about_text","aP"],["process_1","process1"],["process_2","process2"],["process_3","process3"],["process_4","process4"],["process_5","process5"]])for(const lang of ["ar","en"]){const v=settings[setting+(lang==="en"?"_en":"")];if(typeof v==="string"&&v){T[lang][field]=v;if(locale===lang)document.querySelectorAll('[data-i="'+field+'"]').forEach(n=>n.textContent=v)}}}
 if(typeof T!=="undefined"){for(const [k,v] of [["skills_design","skillDesign"],["skills_web","skillWeb"],["skills_ai","skillAI"]]){if(typeof settings[k]==="string"&&settings[k]){T.ar[v]=settings[k];T.en[v]=settings[k];document.querySelectorAll('[data-i="'+v+'"]').forEach(n=>n.textContent=settings[k])}}}
 const p=phone(settings.contact_phone)||defaults.contact_phone,e=email(settings.contact_email)||defaults.contact_email,w=phone(settings.whatsapp_number)||defaults.whatsapp_number;
 document.querySelectorAll('a[href^="tel:"]').forEach(a=>{a.href="tel:"+p;label(a,p)});
 document.querySelectorAll('a[href^="mailto:"]').forEach(a=>{a.href="mailto:"+e;label(a,e)});
 document.querySelectorAll('a[href^="https://wa.me/"]').forEach(a=>{a.href="https://wa.me/"+w.replace(/^\+/,"");label(a,"+"+w.replace(/^\+/,""))});
 const fb=social(settings.facebook_url,["facebook.com","fb.com"])||defaults.facebook_url;
 document.querySelectorAll('a[href*="facebook.com/"]').forEach(a=>a.href=fb);
 const allowed=[["instagram_url","Instagram",["instagram.com"]],["behance_url","Behance",["behance.net"]],["linkedin_url","LinkedIn",["linkedin.com"]],["youtube_url","YouTube",["youtube.com","youtu.be"]]];
 let container=document.querySelector("#studioSocials");if(!container){const footer=document.querySelector("footer");if(footer){container=document.createElement("div");container.id="studioSocials";container.className="in studio-socials";footer.append(container)}}if(container){container.replaceChildren();for(const [k,n,hosts] of allowed){const u=social(settings[k],hosts);if(u){const a=document.createElement("a");a.href=u;a.target="_blank";a.rel="noopener noreferrer";a.textContent=n+" ↗";container.append(a)}}container.hidden=!container.children.length}
 const accent=["#f5b900","#d5a000","#ffd14d"].includes(settings.brand_accent)?settings.brand_accent:defaults.brand_accent;root.style.setProperty("--brand-gold",accent);root.style.setProperty("--button",accent);root.style.setProperty("--button-hover",accent==="#d5a000"?"#e4b72b":"#ffda68");root.style.setProperty("--accent",root.dataset.theme==="dark"?accent:(accent==="#d5a000"?"#785600":"#876317"));
}
apply();new MutationObserver(apply).observe(root,{attributes:true,attributeFilter:["lang","data-theme"]});
fetch(base+"site_settings?select=key,value&key=in.("+supported.join(",")+")",{headers:{apikey:key}}).then(r=>{if(!r.ok)throw Error("settings");return r.json()}).then(rows=>{for(const x of rows)if(supported.includes(x.key)&&typeof x.value==="string")settings[x.key]=x.value;apply()}).catch(()=>{});
})();
