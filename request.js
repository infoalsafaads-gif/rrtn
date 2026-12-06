(()=>{"use strict";
const f=document.querySelector("#serviceRequest");if(!f)return;
const err=document.querySelector("#requestError"),status=document.querySelector("#requestStatus"),button=f.querySelector('button[type="submit"]'),retry=document.querySelector("#retryAttachment");
const base="https://kihfrehwkbnlbizuftnz.supabase.co",key="sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw";
const serviceNames={graphic:"التصميم الجرافيكي",web:"تصميم وتطوير المواقع الإلكترونية",uiux:"تصميم واجهات وتجربة المستخدم",marketing:"التسويق الإلكتروني",video:"إنتاج وتحرير الفيديوهات",identity:"تصميم الهويات البصرية",other:"أخرى / غير متأكد"};
const types={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const tx=(ar,en)=>document.documentElement.lang==="en"?en:ar;let pending=null,busy=false;
function message(n,ar,en){n.textContent=tx(ar,en);n.hidden=false}
async function upload(job){const r=await fetch(base+"/storage/v1/object/request-attachments/"+encodeURIComponent(job.path),{method:"POST",headers:{apikey:key,"Content-Type":job.file.type,"x-upsert":"false"},body:job.file});if(!r.ok)throw Error("attachment upload failed")}
function completed(){pending=null;retry.hidden=true;f.reset();button.disabled=false;message(status,"تم استلام طلبك بنجاح. سأتواصل معك قريباً.","Your request was received. I’ll be in touch soon.")}
async function uploadPending(){if(!pending||busy)return;busy=true;button.disabled=true;retry.disabled=true;err.hidden=true;try{await upload(pending);completed()}catch{message(err,"تم استلام الطلب، لكن لم يكتمل رفع الملف. أعد رفع المرفق أو أرسله عبر واتساب. لا تحتاج لإرسال الطلب مجدداً.","Your request was saved, but the file did not upload. Retry the attachment or send it via WhatsApp. Do not resend the request.");retry.hidden=false;button.disabled=true}finally{busy=false;retry.disabled=false}}
retry.onclick=uploadPending;
f.addEventListener("submit",async e=>{e.preventDefault();if(busy||pending)return;err.hidden=true;status.hidden=true;const d=new FormData(f),name=String(d.get("name")||"").trim(),phone=String(d.get("phone")||"").trim(),details=String(d.get("details")||"").trim(),service=f.elements.service.selectedOptions[0]?.dataset.serviceLabel||serviceNames[d.get("service")],file=f.elements.attachment.files?.[0],budget=String(d.get("budget")||"").trim();
if(!name||phone.length<3||!details||!service){message(err,"أكمل الاسم ورقم التواصل ونوع الخدمة والوصف.","Complete your name, phone, service and project description.");return}
if(file&&(!types[file.type]||file.size>5242880||!file.size)){message(err,"اختر ملف PDF أو صورة JPG/PNG/WebP بحد أقصى 5 MB.","Choose a PDF or JPG/PNG/WebP image up to 5 MB.");return}
let path=null;try{path=file?crypto.randomUUID()+"."+types[file.type]:null}catch{message(err,"تعذر تجهيز المرفق. يمكنك إرساله عبر واتساب.","Could not prepare the attachment. You can send it via WhatsApp.");return}
busy=true;button.disabled=true;try{const response=await fetch(base+"/rest/v1/service_requests",{method:"POST",headers:{apikey:key,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({name,phone,services:[service],details,budget:budget||null,attachment_path:path})});if(!response.ok)throw Error("request failed");
if(file){pending={file,path};message(status,"تم حفظ الطلب، جارٍ رفع المرفق…","Request saved. Uploading attachment…");busy=false;await uploadPending()}else completed()
}catch{message(err,"تعذّر إرسال الطلب. حاول مجدداً أو تواصل عبر واتساب.","Could not submit the request. Try again or contact me on WhatsApp.");button.disabled=false}finally{busy=false;if(!pending)button.disabled=false}});
})();