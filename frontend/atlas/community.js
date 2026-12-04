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
  if(on)byId("map").scrollIntoView({block:"center"});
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
byId("report").onsubmit=e=>{
  e.preventDefault();if(!draft)return;
  const kind=byId("kind").value;
  const prior=reports.find(r=>r.kind===kind&&draft.distanceTo([r.lat,r.lon])<=35);
  if(!prior)reports.unshift({kind,lat:draft.lat,lon:draft.lng,help:false});
  byId("notice").textContent=prior?"Такое обращение рядом уже отмечено на этом устройстве.":"Демо: отметка сохранена на устройстве. Диспетчеру не отправлялась.";
  remember();editor(false);renderReports();
};
renderReports();
