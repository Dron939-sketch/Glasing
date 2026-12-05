"use strict";
/* Звания волонтёров по подтверждённой площади.
   Смысл не в награде, а в видимом следующем шаге: человек знает, сколько
   ему осталось до следующего звания, и видит, к чему идти. */
const VOLUNTEER_RANKS=[
  {min:0, icon:"rank-first.webp",    title:"Первый выход",       hint:"вышел и сделал — уже не ноль"},
  {min:50, icon:"rank-helper.webp",   title:"Дворовый помощник",  hint:"подход, дорожка, площадка"},
  {min:200, icon:"rank-patrol.webp",  title:"Снежный патруль",    hint:"двор под контролем"},
  {min:500, icon:"rank-yard.webp",  title:"Хозяин двора",       hint:"двор помнит ваши руки"},
  {min:1000, icon:"rank-foreman.webp", title:"Бригадир двора",     hint:"за вами соседи"},
  {min:2500, icon:"rank-street.webp", title:"Хранитель улицы",    hint:"улица держится на вас"},
  {min:5000, icon:"rank-legend.webp", title:"Легенда округа",     hint:"таких единицы"}
];
function volunteerRank(area){
  const value=Number(area)||0;
  let index=0;
  for(let i=0;i<VOLUNTEER_RANKS.length;i++)if(value>=VOLUNTEER_RANKS[i].min)index=i;
  const current=VOLUNTEER_RANKS[index],next=VOLUNTEER_RANKS[index+1]||null;
  return {icon:current.icon,min:current.min,title:current.title,hint:current.hint,area:value,
    next:next?next.title:"",nextMin:next?next.min:0,left:next?Math.max(0,next.min-value):0};
}
function volunteerRankProgress(area){
  const value=Number(area)||0;
  let index=0;
  for(let i=0;i<VOLUNTEER_RANKS.length;i++)if(value>=VOLUNTEER_RANKS[i].min)index=i;
  const current=VOLUNTEER_RANKS[index],next=VOLUNTEER_RANKS[index+1];
  if(!next)return 100;
  const span=next.min-current.min;
  return span?Math.min(100,Math.round((value-current.min)/span*100)):100;
}
function volunteerRankText(area){
  const rank=volunteerRank(area);
  return rank.left?rank.title+" · до «"+rank.next+"» "+rank.left+" м²":rank.title+" · высшее звание";
}

for(const step of VOLUNTEER_RANKS){
  const li=document.createElement("li"),img=new Image(40,40);
  img.src=step.icon;img.alt="";img.loading="lazy";li.append(img,step.title+" · от "+step.min.toLocaleString("ru")+" м²");
  byId("rank-steps").append(li);
}
function displaySection(name, focus=false){
  document.body.dataset.section=name;
  byId("site-list").hidden=name!=="sites";
  byId("leaders").hidden=name!=="ranking";
  for(const id of ["map","sites","ranking"]){
    const button=byId("nav-"+id);
    if(name===id)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
  }
  if(name==="map")map.invalidateSize({pan:false});
  if(focus){
    const target=name==="map"?byId("map"):byId(name==="sites"?"site-list":"leaders").querySelector("h2");
    target.focus({preventScroll:true});
    document.querySelector(".civic-menu").scrollIntoView({block:"start"});
  }
}
function sectionFromURL(){
  const name=location.hash.slice(1);
  displaySection(["sites","ranking"].includes(name)?name:"map");
}
function navigateSection(name){
  if(document.body.dataset.section!==name)history.pushState(null,"","#"+name);
  displaySection(name,true);
}
for(const name of ["map","sites","ranking"])byId("nav-"+name).onclick=()=>navigateSection(name);
window.addEventListener("hashchange",sectionFromURL);
sectionFromURL();

const volunteerDialog=byId("vol-dialog");
let volunteerPicking=false, volunteerPoint=null;
function rememberedVisit(){try{return localStorage.getItem("snow.visit");}catch{return null;}}
const savedVisit=new URLSearchParams(location.hash.slice(1)).get("visit")||rememberedVisit();
let visit=savedVisit||crypto.randomUUID(), hasVisit=Boolean(savedVisit);
const visitActions={active:"Моя уборка · приложить фото",pending:"Мой отчёт · на проверке",revise:"Мой отчёт · уточнить",approved:"Моя уборка · подтверждена"};
function visitAction(state){byId("vol-open").textContent=hasVisit?(visitActions[state]||"Моя уборка"):"Я волонтёр";}
visitAction();
function volMessage(message){byId("vol-msg").textContent=message;}
async function visitRequest(suffix,body){
  const r=await fetch("/api/volunteer/"+encodeURIComponent(visit)+suffix,{method:body?"PUT":"GET",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined});
  if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(typeof err.detail==="string"?err.detail:"Не удалось получить данные работы. Проверьте связь и личную ссылку.");}
  return r.json();
}
async function volunteerStatus(){
  const identity=visit;
  const r=await visitRequest("");
  if(visit!==identity)return;
  visitAction(r.state);
  byId("vol-start").hidden=true;byId("vol-progress").hidden=false;
  const labels={active:"Уборка начата",pending:"Отчёт у диспетчера",revise:"Нужно уточнение",approved:"Уборка подтверждена"};
  byId("vol-stage").textContent=[r.site,labels[r.state],r.area?r.area+" м²":"",r.note].filter(Boolean).join(" · ");
  byId("vol-proof").hidden=!["active","revise"].includes(r.state);
  byId("vol-hide").hidden=!r.publish_portrait;
  byId("vol-next").hidden=r.state!=="approved";
  byId("vol-link").href="#visit="+visit;
}
async function openVolunteer(){
  volunteerPicking=false;byId("pick-hint").hidden=true;
  if(!volunteerDialog.open)volunteerDialog.showModal();
  volMessage("");
  byId("vol-start").hidden=hasVisit;
  if(hasVisit)try{await volunteerStatus();}catch(err){volMessage(err.message);byId("vol-progress").hidden=false;byId("vol-proof").hidden=true;}
}
byId("vol-open").onclick=()=>{if(placing)editor(false);openVolunteer();};
byId("vol-close").onclick=()=>volunteerDialog.close();
byId("pick-cancel").onclick=()=>{
  if(volunteerPicking)openVolunteer();else editor(false);
};
byId("vol-pick").onclick=()=>{
  volunteerDialog.close();volunteerPicking=true;
  byId("pick-hint").textContent="Нажмите на место, где будете чистить снег.";byId("pick-hint").hidden=false;
  byId("map").scrollIntoView({block:"center"});
};
map.on("click",e=>{
  if(!volunteerPicking)return;
  if(!inDistrict(e.latlng.lat,e.latlng.lng)){byId("pick-hint").textContent="Выберите участок внутри городского округа.";return;}
  e.volunteerSelection=true;
  volunteerPoint=e.latlng;
  const landmark=pointLandmark(volunteerPoint), field=byId("vol-site");
  if(!field.value||field.value===field.dataset.suggestion)field.value=landmark;
  field.dataset.suggestion=landmark;
  byId("vol-point").textContent=landmark||"Точка выбрана. Впишите ближайший ориентир.";
  byId("vol-begin").disabled=false;openVolunteer();
});
byId("vol-start").onsubmit=async e=>{
  e.preventDefault();if(!volunteerPoint)return;
  const submit=byId("vol-begin");submit.disabled=true;
  try{
    let person=localStorage.getItem("snow.person")||crypto.randomUUID();localStorage.setItem("snow.person",person);
    await visitRequest("/start",{person,name:byId("vol-name").value.trim(),site:byId("vol-site").value.trim(),lat:volunteerPoint.lat,lon:volunteerPoint.lng});
    hasVisit=true;localStorage.setItem("snow.visit",visit);history.replaceState(null,"","#visit="+visit);await volunteerStatus();
  }catch(err){volMessage(err.message);}finally{submit.disabled=false;}
};
async function photoData(file){
  const bitmap=await createImageBitmap(file);
  const factor=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return canvas.toDataURL("image/jpeg",.84).split(",")[1];
}
byId("vol-proof").onsubmit=async e=>{
  e.preventDefault();const submit=e.target.querySelector("button");submit.disabled=true;volMessage("Подготавливаем снимки…");
  try{
    const portrait=await photoData(byId("vol-portrait").files[0]);
    const territory=await photoData(byId("vol-territory").files[0]);
    await visitRequest("/proof",{portrait,territory,publish_portrait:byId("vol-public").checked,area:Number(byId("vol-area").value)});
    byId("vol-proof").reset();await volunteerStatus();volMessage("Отчёт отправлен. Результат будет доступен по личной ссылке.");
  }catch(err){volMessage(err.message||"Не удалось прочитать снимок.");}finally{submit.disabled=false;}
};
byId("vol-hide").onclick=async()=>{
  try{
    const r=await fetch("/api/volunteer/"+encodeURIComponent(visit)+"/portrait",{method:"DELETE"});
    if(!r.ok)throw Error("Не удалось отозвать разрешение. Попробуйте ещё раз.");
    await volunteerStatus();volMessage("Разрешение отозвано. Портрет снят с публикации.");loadRoster();
  }catch(err){volMessage(err.message);}
};
byId("vol-refresh").onclick=openVolunteer;
byId("vol-next").onclick=()=>{
  hasVisit=false;visit=crypto.randomUUID();localStorage.removeItem("snow.visit");history.replaceState(null,"",location.pathname+location.search);
  visitAction();volunteerPoint=null;byId("vol-begin").disabled=true;byId("vol-point").textContent="Участок ещё не выбран";byId("vol-site").value="";
  byId("vol-progress").hidden=true;openVolunteer();
};
if(location.hash.startsWith("#visit="))openVolunteer();
else if(hasVisit)volunteerStatus().catch(()=>{});
document.addEventListener("visibilitychange",()=>{
  if(hasVisit&&!document.hidden&&!volunteerDialog.open)volunteerStatus().catch(()=>{});
});
