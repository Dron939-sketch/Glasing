"use strict";
/* Своя техника жителей.
   Житель подаёт заявку по личной ссылке (#owner=…), диспетчер звонит и
   подключает. Подключённая техника видна на карте, только пока владелец
   сам «на линии»: страница передаёт положение раз в полминуты. */
const OWNER_KINDS={tractor:"Трактор с отвалом",loader:"Мини-погрузчик",pickup:"Пикап с отвалом",snowblower:"Снегоуборщик",quad:"Квадроцикл с отвалом",other:"Техника жителя"};
const OWNER_SEND_MS=30000;
const ownDialog=byId("own-dialog"), ownersGroup=L.layerGroup();
LAYERS.owners=[ownersGroup];
LAYER_NOTE.owners="Своя техника жителей на линии";
shownLayers.add("owners");refreshLayers();

function rememberedOwner(){try{return localStorage.getItem("snow.owner");}catch{return null;}}
const ownerFromLink=new URLSearchParams(location.hash.slice(1)).get("owner");
let ownerSecret=ownerFromLink||rememberedOwner()||crypto.randomUUID(), hasOwner=Boolean(ownerFromLink||rememberedOwner());
let ownerWatch=null, ownerLastSent=0, ownerWake=null, ownerState=null;

function ownMessage(text){byId("own-msg").textContent=text;}
async function ownerRequest(suffix,method="GET",body){
  const r=await fetch("/api/owner/"+encodeURIComponent(ownerSecret)+suffix,{method,cache:"no-store",
    headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined});
  if(!r.ok){const err=await r.json().catch(()=>({}));
    const detail=Array.isArray(err.detail)?"Проверьте поля заявки: телефон — только цифры, +, скобки и дефис.":err.detail;
    const e=Error(typeof detail==="string"?detail:"Нет связи с сервером. Попробуйте ещё раз.");e.status=r.status;throw e;}
  return r.json();
}
function ownerButton(state){
  byId("own-open").textContent=!hasOwner?"Своя техника":ownerWatch?"Моя техника · на линии":
    ({pending:"Моя техника · заявка",approved:"Моя техника",paused:"Моя техника · пауза",rejected:"Моя техника · отказ"}[state]||"Моя техника");
}
async function ownerStatus(){
  let r;
  try{r=await ownerRequest("");}
  catch(err){
    if(err.status===404){forgetOwner();showOwnerForm();return;}
    throw err;
  }
  ownerState=r.state;ownerButton(r.state);
  byId("own-form").hidden=true;byId("own-status").hidden=false;
  const stages={pending:"Заявка у диспетчера. Он позвонит по указанному телефону и договорится об участке.",
    approved:"Техника подключена: "+r.kind_title+" · «"+r.name+"».",
    paused:"Диспетчер приостановил подключение.",
    rejected:"Диспетчер не подключил технику."};
  byId("own-stage").textContent=stages[r.state]||r.state;
  byId("own-note").textContent=r.note?"Диспетчер: "+r.note:"";
  byId("own-live").hidden=r.state!=="approved";
  byId("own-edit").hidden=r.state!=="rejected";
  byId("own-link").href="#owner="+ownerSecret;
  if(r.state!=="approved"&&ownerWatch)stopLine(false);
  liveNote();
  return r;
}
function showOwnerForm(){byId("own-form").hidden=false;byId("own-status").hidden=true;}
function forgetOwner(){
  if(ownerWatch)stopLine(false);
  hasOwner=false;ownerSecret=crypto.randomUUID();ownerState=null;
  try{localStorage.removeItem("snow.owner");}catch{}
  if(location.hash.startsWith("#owner="))history.replaceState(null,"",location.pathname+location.search);
  ownerButton();
}
async function openOwner(){
  if(placing)editor(false);
  if(!ownDialog.open)ownDialog.showModal();
  ownMessage("");
  if(!hasOwner){showOwnerForm();return;}
  try{await ownerStatus();}catch(err){ownMessage(err.message);byId("own-status").hidden=false;byId("own-form").hidden=true;}
}
byId("own-open").onclick=openOwner;
byId("own-close").onclick=()=>ownDialog.close();
byId("own-form").onsubmit=async e=>{
  e.preventDefault();const send=byId("own-send");send.disabled=true;
  try{
    await ownerRequest("/apply","PUT",{kind:byId("own-kind").value,name:byId("own-name").value.trim(),
      machine:byId("own-machine").value.trim(),phone:byId("own-phone").value.trim(),area:byId("own-area").value.trim(),
      tracker:byId("own-tracker").value.trim(),consent:byId("own-consent").checked});
    hasOwner=true;try{localStorage.setItem("snow.owner",ownerSecret);}catch{}
    history.replaceState(null,"","#owner="+ownerSecret);
    await ownerStatus();ownMessage("Заявка отправлена. Сохраните личную ссылку — по ней видно решение диспетчера.");
  }catch(err){ownMessage(err.message);}finally{send.disabled=false;}
};
byId("own-edit").onclick=async()=>{
  try{const r=await ownerRequest("");
    byId("own-kind").value=r.kind;byId("own-name").value=r.name;byId("own-machine").value=r.machine;
    byId("own-area").value=r.area;byId("own-tracker").value=r.tracker||"";
  }catch{}
  showOwnerForm();ownMessage("Исправьте заявку и отправьте снова. Телефон нужно указать ещё раз.");
};
byId("own-delete").onclick=async()=>{
  if(!confirm("Удалить заявку вместе с телефоном и местом на карте?"))return;
  try{await ownerRequest("","DELETE");forgetOwner();showOwnerForm();byId("own-form").reset();ownMessage("Заявка и ваши данные удалены.");loadOwners();}
  catch(err){ownMessage(err.message);}
};

/* На линии: положение раз в полминуты, пока страница открыта. */
function liveNote(text){
  byId("own-toggle").textContent=ownerWatch?"Сойти с линии":"Выйти на линию";
  byId("own-toggle").classList.toggle("primary",!ownerWatch);
  if(text!==undefined)byId("own-live-note").textContent=text;
  else if(!ownerWatch)byId("own-live-note").textContent="Сейчас вас нет на карте.";
}
async function sendPosition(pos,force=false){
  const now=Date.now();
  if(!force&&now-ownerLastSent<OWNER_SEND_MS)return;
  const {latitude:lat,longitude:lon}=pos.coords;
  if(!inDistrict(lat,lon)){liveNote("Вы за пределами округа — на карте не показываем.");return;}
  ownerLastSent=now;
  try{
    await ownerRequest("/position","PUT",{lat,lon});
    liveNote("На линии · отметка в "+new Date().toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit"}));
    loadOwners();
  }catch(err){
    ownerLastSent=0;
    if(err.status===409){stopLine(false);ownerStatus().catch(()=>{});}
    liveNote(err.message);
  }
}
async function keepAwake(){
  try{if("wakeLock" in navigator&&!document.hidden)ownerWake=await navigator.wakeLock.request("screen");}catch{}
}
function startLine(){
  if(!("geolocation" in navigator)){liveNote("Браузер не даёт определить место. Откройте страницу в Chrome или Safari.");return;}
  liveNote("Определяем место…");
  ownerWatch=navigator.geolocation.watchPosition(
    pos=>sendPosition(pos,!ownerLastSent),
    err=>{const denied=err.code===1;
      if(denied)stopLine(false);
      liveNote(denied?"Разрешите доступ к местоположению в настройках браузера для этого сайта.":"Не удаётся определить место — проверьте GPS.");},
    {enableHighAccuracy:true,maximumAge:15000,timeout:30000});
  keepAwake();ownerButton(ownerState);liveNote("Определяем место…");
}
function stopLine(tellServer=true){
  if(ownerWatch!==null)navigator.geolocation.clearWatch(ownerWatch);
  ownerWatch=null;ownerLastSent=0;
  try{ownerWake?.release();}catch{}ownerWake=null;
  if(tellServer)ownerRequest("/position","DELETE").then(loadOwners).catch(()=>{});
  ownerButton(ownerState);liveNote();
}
byId("own-toggle").onclick=()=>ownerWatch?stopLine():startLine();
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&ownerWatch)keepAwake();});

/* Слой карты: подключённая техника на линии. */
function ownerIcon(kind){
  return L.divIcon({className:"owner-pin",html:'<span aria-hidden="true">'+(kind==="snowblower"?"❄":"🚜")+"</span>",iconSize:[34,34],iconAnchor:[17,17]});
}
let loadingOwners=false;
async function loadOwners(){
  if(loadingOwners||document.hidden||!shownLayers.has("owners"))return;
  loadingOwners=true;
  try{
    const r=await fetch("/api/public/owners",{cache:"no-store",signal:AbortSignal.timeout(30000)});
    if(!r.ok)return;
    const {items}=await r.json();
    ownersGroup.clearLayers();
    for(const o of items){
      const card=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("p");
      title.textContent=o.name;
      meta.textContent=(OWNER_KINDS[o.kind]||o.kind_title)+" · помогает округу · "+(o.minutes_ago?"отметка "+o.minutes_ago+" мин назад":"на линии сейчас");
      card.append(title,meta);
      L.marker([o.lat,o.lon],{icon:ownerIcon(o.kind),title:o.name+" · "+(OWNER_KINDS[o.kind]||"")}).bindPopup(card).addTo(ownersGroup);
    }
  }catch{}finally{loadingOwners=false;}
}
loadOwners();setInterval(loadOwners,30000);
document.addEventListener("visibilitychange",loadOwners);
document.querySelector('#layer-options button[data-layer="owners"]').addEventListener("click",()=>setTimeout(loadOwners));

ownerButton();
if(ownerFromLink)openOwner();
else if(hasOwner)ownerStatus().catch(()=>{});
