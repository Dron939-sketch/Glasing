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
    const desc=document.createElement("p");desc.textContent="Демо · "+r.lat.toFixed(5)+", "+r.lon.toFixed(5);
    L.circleMarker([r.lat,r.lon],{color:"#803e05",fillColor:"#ffad3b",fillOpacity:1,radius:8}).on("click",()=>entry.scrollIntoView({block:"center"})).addTo(markers);
    entry.append(title,desc,button("На карте",()=>{map.setView([r.lat,r.lon],16);byId("map").scrollIntoView({block:"center"});}));
    if(r.kind==="Завален пешеходный подход"){
      entry.append(button(r.help?"Отозвать предложение помощи":"Предложить помощь",()=>{
        reports[index].help=!r.help;
        byId("notice").textContent=r.help?"Демо: предложение помочь с подходом сохранено на устройстве. Координатор его не получал.":"Предложение помощи отозвано.";
        remember();renderReports();
      }));
      if(r.help){const p=document.createElement("p");p.textContent="Вы готовы помочь · согласование с координатором потребуется при запуске сервиса.";entry.append(p);}
    }
    byId("items").append(entry);
  }
}
let pin=null;
function editor(on){
  placing=on;draft=null;
  if(pin){pin.remove();pin=null;}
  byId("report").hidden=!on;byId("new").hidden=on;byId("save").disabled=true;
  byId("map").classList.toggle("target",on);byId("point").textContent="Выберите точку внутри округа.";
  if(on){selectLayer("reports");byId("map").scrollIntoView({block:"center"});}
}
byId("new").onclick=()=>editor(true);byId("cancel").onclick=()=>editor(false);
map.on("click",e=>{
  if(!placing)return;
  if(pin){pin.remove();pin=null;}
  draft=inDistrict(e.latlng.lat,e.latlng.lng)?e.latlng:null;
  byId("save").disabled=!draft;
  byId("point").textContent=draft?"Выбрано: "+draft.lat.toFixed(5)+", "+draft.lng.toFixed(5):"Точка за границей округа. Выберите другой участок.";
  if(draft)pin=L.circleMarker(draft,{radius:9,color:"#005e60",interactive:false}).addTo(map);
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
  byId("save").disabled=true;
  const data={receipt,email:byId("email").value.trim(),street:byId("kind").value,text:byId("message").value.trim(),lat:draft.lat,lon:draft.lng};
  try{
    const res=await fetch("/api/public/report",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    if(!res.ok)throw Error(res.status===422?"Проверьте адрес почты и описание.":"Отправка не подтверждена. Попробуйте ещё раз.");
    const result=await res.json();history.replaceState(null,"","#ticket="+result.receipt);
    byId("notice").textContent="Заявка №"+result.id+" зарегистрирована. Сохраните личную ссылку.";
    const point=L.circleMarker([data.lat,data.lon],{color:"#ad670a",radius:8}).bindTooltip("Заявка №"+result.id).addTo(markers);
    point.on("click",()=>showTicket(result.receipt));
    receipt=crypto.randomUUID();editor(false);byId("report").reset();await showTicket(result.receipt);
  }catch(err){byId("notice").textContent=err.message;byId("save").disabled=!draft;}
};
renderReports();

// Preview the service on a real street segment from the district dataset.
const fleetPreview=L.layerGroup();
const townCenter=options.get(normalize("Коломна"));
const cityPoint=map.project(townCenter,16);
const street=geo.roads.filter(([,name,p])=>name==="улица Октябрьской Революции" && p.length>=8)
  .sort((a,b)=>cityPoint.distanceTo(L.point(a[2][0],a[2][1]))-cityPoint.distanceTo(L.point(b[2][0],b[2][1])))[0];
if(street){
  const line=[];
  for(let i=0;i<street[2].length;i+=2)line.push(map.unproject([street[2][i],street[2][i+1]],16));
  L.polyline(line,{color:"#fff",weight:11,interactive:false}).addTo(fleetPreview);
  L.polyline(line,{color:"#00847b",weight:7}).bindPopup("Демонстрационный участок · "+street[1]).addTo(fleetPreview);
  const position=line[Math.floor(line.length/2)];
  L.marker(position,{title:"Демонстрационная уборочная машина",icon:L.divIcon({className:"truck-icon",html:'<img src="kamaz.svg" width="45" height="30" alt="">',iconSize:[34,34]})})
    .bindPopup("Демонстрационная машина · "+street[1]).addTo(fleetPreview);
  map.setView(position,16);
}
function selectLayer(layer){
  for(const btn of document.querySelectorAll("#layers button"))btn.setAttribute("aria-pressed",String(btn.dataset.layer===layer));
  if(layer==="fleet")fleetPreview.addTo(map);else fleetPreview.remove();
  if(layer==="reports")markers.addTo(map);else markers.remove();
  const notes={fleet:"Демо техники · координаты машины условные",reports:"Обращения на этом устройстве",volunteers:"Участки работы волонтёров",cameras:"Онлайн-камеры пока не подключены"};
  byId("layer-note").textContent=notes[layer];
  if(typeof setDispatchView==="function")setDispatchView(layer);
}
for(const btn of document.querySelectorAll("#layers button"))btn.onclick=()=>selectLayer(btn.dataset.layer);
selectLayer("fleet");


if(new URLSearchParams(location.search).has("report"))editor(true);
