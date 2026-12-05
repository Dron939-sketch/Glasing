"use strict";
const storageKey="kolomna.community.demo.v1",markers=L.layerGroup().addTo(map);
let reports=[],draft=null,placing=false;
try{const saved=JSON.parse(localStorage.getItem(storageKey)||"[]");if(Array.isArray(saved))reports=saved.filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lon)&&typeof r.kind==="string");}catch{}
function remember(){
  try{localStorage.setItem(storageKey,JSON.stringify(reports));}
  catch{byId("notice").textContent="Хранилище недоступно. Отметки видны до закрытия страницы.";}
}
function inRing(x,y,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
function inDistrict(lat,lon){
  const polygons=geo.boundary.type==="Polygon"?[geo.boundary.coordinates]:geo.boundary.coordinates;
  return polygons.some(([outer,...holes])=>inRing(lon,lat,outer)&&!holes.some(h=>inRing(lon,lat,h)));
}
function button(text,action){
  const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=action;return b;
}
function renderReports(){
  markers.clearLayers();byId("items").replaceChildren();
  for(const [index,r] of reports.entries()){
    const entry=document.createElement("div");entry.className="entry";
    const title=document.createElement("h3");title.textContent=r.kind;
    const desc=document.createElement("p");desc.textContent="Личная отметка · "+r.lat.toFixed(5)+", "+r.lon.toFixed(5);
    L.circleMarker([r.lat,r.lon],{color:"#803e05",fillColor:"#ffad3b",fillOpacity:1,radius:8}).on("click",()=>entry.scrollIntoView({block:"center"})).addTo(markers);
    entry.append(title,desc,button("На карте",()=>{map.setView([r.lat,r.lon],16);byId("map").scrollIntoView({block:"center"});}));
    if(r.kind==="Завален пешеходный подход"){
      entry.append(button(r.help?"Отозвать предложение помощи":"Предложить помощь",()=>{
        reports[index].help=!r.help;
        byId("notice").textContent=r.help?"Предложение помочь с подходом сохранено на устройстве. Координатор его не получал.":"Предложение помощи отозвано.";
        remember();renderReports();
      }));
      if(r.help){const p=document.createElement("p");p.textContent="Вы готовы помочь · согласование с координатором потребуется при запуске сервиса.";entry.append(p);}
    }
    byId("items").append(entry);
  }
}
let pin=null;
/* Слой обращений включаем на время заполнения заявки. Если он был выключен,
   после закрытия формы возвращаем как было — иначе интерфейс меняет состояние
   сам и человек не понимает, почему на карте появились чужие заявки. */
let reportsWasOff=false,autoAddress='';
function editor(on){
  if(on&&!placing){byId("report-address").value="";autoAddress="";}
  if(on&&!placing)reportsWasOff=!shownLayers.has("reports");
  document.body.classList.toggle("reporting",on);
  byId("help-title").textContent=on?"Сообщить о проблеме":"Помощь рядом";
  byId("report-feedback").textContent="";
  placing=on;draft=null;
  if(pin){pin.remove();pin=null;}
  byId("report").hidden=!on;byId("new").hidden=on;byId("save").disabled=true;
  byId("map").classList.toggle("target",on);byId("point").textContent="Выберите точку внутри округа.";
  byId("near-sites").hidden=true;
  byId("report-search").hidden=!on;
  byId("pick-hint").hidden=!on;
  if(on)byId("pick-hint").textContent="Нажмите на участок, где нужна уборка.";
  if(on){
    selectLayer("reports",true);
    byId("map").scrollIntoView({block:"center"});
  }else if(reportsWasOff){
    selectLayer("reports",false);
    reportsWasOff=false;
  }
}
byId("new").onclick=()=>{volunteerPicking=false;editor(true);};
byId("move-point").onclick=()=>editor(true);byId("cancel").onclick=()=>editor(false);
map.on("click",e=>{
  if(!placing)return;
  if(pin){pin.remove();pin=null;}
  draft=inDistrict(e.latlng.lat,e.latlng.lng)?e.latlng:null;
  byId("save").disabled=!draft;
  byId("point").textContent=draft?"Выбрано: "+draft.lat.toFixed(5)+", "+draft.lng.toFixed(5):"Точка за границей округа. Выберите другой участок.";
  if(draft){
    const address=byId("report-address");
    if(!address.value||address.value===autoAddress){autoAddress=pointLandmark(draft);address.value=autoAddress;}
    pin=L.circleMarker(draft,{radius:9,color:"#005e60",interactive:false}).addTo(map);
    byId("report-search").hidden=true;byId("pick-hint").hidden=true;byId("report").scrollIntoView({block:"start"});byId("kind").focus({preventScroll:true});
  }
});
let receipt=crypto.randomUUID();
async function showTicket(code){
  const box=byId("ticket-result");
  try{
    const response=await fetch("/api/public/ticket/"+encodeURIComponent(code),{cache:"no-store"});
    if(!response.ok)throw Error();
    const record=await response.json();
    const heading=document.createElement("h3");
    heading.textContent="Заявка №"+record.id+" · "+({new:"Принята",working:"В работе",closed:"Закрыта"})[record.status];
    const reply=document.createElement("p");reply.textContent=record.reply||"Ожидает ответа диспетчера.";
    const link=document.createElement("a");link.href="#ticket="+code;link.textContent="Личная ссылка на статус";
    box.replaceChildren(heading,reply,link,button("Обновить статус",()=>showTicket(code)));
    if(record.has_photo){const photo=document.createElement("a");photo.href="/api/public/ticket/"+code+"/photo";photo.textContent="Открыть фотоотчёт";box.append(photo);}
  }catch{box.textContent="Статус заявки сейчас недоступен. Попробуйте обновить страницу.";}
}
function openReceipt(){
  const code=new URLSearchParams(location.hash.slice(1)).get("ticket");
  if(code)showTicket(code);
}
openReceipt();window.addEventListener("hashchange",openReceipt);
byId("report").onsubmit=async e=>{
  e.preventDefault();if(!draft || byId("save").disabled)return;
  byId("save").disabled=true;byId("report-feedback").textContent="Отправляем обращение…";
  const data={receipt,address:byId("report-address").value.trim(),email:byId("email").value.trim(),street:byId("kind").value,text:byId("message").value.trim(),lat:draft.lat,lon:draft.lng};
  try{
    const res=await fetch("/api/public/report",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    if(!res.ok)throw Error(res.status===422?"Проверьте адрес почты и описание.":"Отправка не подтверждена. Попробуйте ещё раз.");
    const result=await res.json();history.replaceState(null,"","#ticket="+result.receipt);
    byId("notice").textContent="Заявка №"+result.id+" зарегистрирована. Сохраните личную ссылку.";
    loadPublicSites();
    const point=L.circleMarker([data.lat,data.lon],{color:"#ad670a",radius:8}).bindTooltip("Заявка №"+result.id).addTo(markers);
    point.on("click",()=>showTicket(result.receipt));
    receipt=crypto.randomUUID();editor(false);byId("report").reset();await showTicket(result.receipt);byId("ticket-result").scrollIntoView({block:"center"});
  }catch(err){byId("report-feedback").textContent=err instanceof TypeError?"Связь прервалась. Проверьте интернет и нажмите «Отправить диспетчеру» ещё раз.":err.message;byId("save").disabled=!draft;}
};
renderReports();

// ---------- слои карты: наложение, а не переключение ----------
// Каждый слой включается независимо: технику, бригады, волонтёров, камеры и
// обращения можно смотреть одновременно и сравнивать.
const fleetPreview=L.layerGroup();      // маршруты смены и машины (shift.js)
const publicFleet=L.layerGroup();       // КамАЗы и погрузчики из диспетчерской
const publicBrigades=L.layerGroup();    // бригады ручной уборки
const publicVolunteers=L.layerGroup();  // волонтёры
const camerasGroup=L.layerGroup();      // камеры у остановок
const skipsGroup=L.layerGroup();        // пропущенные дворы с причиной
const landmarkGroup=L.layerGroup();
const LAYERS={
  landmarks:[landmarkGroup],
  fleet:[fleetPreview,publicFleet],
  brigades:[publicBrigades],
  volunteers:[publicVolunteers],

  reports:[markers],
  skips:[skipsGroup]
};
const LAYER_NOTE={
  landmarks:"Городские ориентиры",
  fleet:"Техника и участки вывоза снега",
  brigades:"Бригады ручной уборки",
  volunteers:"Волонтёры: участок и подтверждённая площадь",
  cameras:"Камеры у остановок — пока не подключены",
  reports:"Обращения жителей"
};
const shownLayers=new Set(["fleet","volunteers","skips","landmarks"]);

function refreshLayers(){
  for(const name in LAYERS){
    const on=shownLayers.has(name);
    for(const group of LAYERS[name]){
      if(on){if(!map.hasLayer(group))group.addTo(map);}else group.remove();
    }
    const btn=document.querySelector('#layer-options button[data-layer="'+name+'"]');
    if(btn)btn.setAttribute("aria-pressed",String(on));
  }
  byId("legend-open").textContent="Слои и вид · "+shownLayers.size;
  const parts=Object.keys(LAYER_NOTE).filter(n=>shownLayers.has(n)).map(n=>LAYER_NOTE[n]);
  byId("layer-note").textContent=parts.length?parts.join(" · "):"Все слои выключены — включите нужный";
  byId("shift-panel").hidden=!shownLayers.has("fleet");

}
function selectLayer(name,on){
  if(!LAYERS[name])return;
  const want=on===undefined?!shownLayers.has(name):!!on;
  if(want)shownLayers.add(name);else shownLayers.delete(name);
  refreshLayers();
}
for(const btn of document.querySelectorAll("#layer-options button[data-layer]"))btn.onclick=()=>selectLayer(btn.dataset.layer);
refreshLayers();


if(new URLSearchParams(location.search).has("report"))editor(true);
