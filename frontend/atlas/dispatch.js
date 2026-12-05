"use strict";
// Группы маркеров созданы в community.js. Техника и бригады — разные слои,
// их можно включать одновременно и накладывать друг на друга.
let roster=[], initialFleetView=true;

// Демо-набор: пока диспетчерская пуста, слои всё равно можно включить и
// увидеть наложение. Позиции — расчётные, рядом с центром Коломны.
const DEMO_UNITS=[
  {id:"d1",kind:"kamaz",name:"КамАЗ №1 · отвал",lat:55.0809,lon:38.7782,brigade:"b1"},
  {id:"d2",kind:"kamaz",name:"КамАЗ №2 · отвал",lat:55.0836,lon:38.7841,brigade:"b1"},
  {id:"d3",kind:"kamaz",name:"КамАЗ №3 · пескосоль",lat:55.0764,lon:38.7708,brigade:"b2"},
  {id:"d4",kind:"loader",name:"Погрузчик №7",lat:55.0788,lon:38.7755,brigade:"b2"},
  {id:"d5",kind:"loader",name:"Погрузчик №9",lat:55.0821,lon:38.7806,brigade:"b3"},
  {id:"b1",kind:"brigade",name:"Бригада ручной уборки №1",lat:55.0805,lon:38.7790},
  {id:"b2",kind:"brigade",name:"Бригада ручной уборки №2",lat:55.0770,lon:38.7725},
  {id:"b3",kind:"brigade",name:"Бригада ручной уборки №3",lat:55.0818,lon:38.7832},
  {id:"v1",kind:"volunteer",name:"Двор на Октябрьской",lat:55.0812,lon:38.7810,area:420,jobs:3},
  {id:"v2",kind:"volunteer",name:"Подход к школе №16",lat:55.0784,lon:38.7748,area:280,jobs:2},
  {id:"v3",kind:"volunteer",name:"Остановка «Красная заря»",lat:55.0756,lon:38.7699,area:160,jobs:1},
  {id:"c1",kind:"camera",name:"Камера · остановка «У школы»",lat:55.0781,lon:38.7752},
  {id:"c2",kind:"camera",name:"Камера · Коломенская улица",lat:55.0802,lon:38.7801},
  {id:"c3",kind:"camera",name:"Камера · площадь Советская",lat:55.0769,lon:38.7788}
];

function unitIcon(kind){
  if(kind==="kamaz" || kind==="brigade")return L.icon({className:"winter-unit",iconUrl:kind==="kamaz"?"kamaz-winter.webp":"crew-winter.webp",iconSize:[54,42],iconAnchor:[27,26]});
  if(kind==="gazelle")return L.icon({iconUrl:"gazelle.svg",iconSize:[42,26],iconAnchor:[21,20]});
  if(kind==="camera")return L.divIcon({className:"dispatch-pin",html:"📷",iconSize:[30,30]});
  return L.divIcon({className:"dispatch-pin",html:({loader:"🚜",volunteer:"🧤"})[kind]||"•",iconSize:[30,30]});
}

function renderRoster(items){
  roster=items;
  publicFleet.clearLayers();publicBrigades.clearLayers();publicVolunteers.clearLayers();
  camerasGroup.clearLayers();byId("ranks").replaceChildren();
  let previous=-1,place=0,count=0;
  for(const item of roster){
    const kind=item.kind;
    const icon=unitIcon(kind);
    const card=document.createElement("div");
    card.textContent=item.name;
    if(kind==="volunteer"){
      count++;if(item.area!==previous){place=count;previous=item.area;}
      const detail=item.area?"№ "+place+" · "+item.area+" м² · работ: "+item.jobs:"0 м² · пока без места";
      card.textContent+=" · "+detail;
      const row=document.createElement("li");
      row.append(button(item.name+" · "+detail,()=>{map.setView([item.lat,item.lon],16);marker.openPopup();}));
      byId("ranks").append(row);
    }else if(item.brigade){card.textContent+=" · "+(roster.find(r=>r.id===item.brigade)?.name||"");}
    const marker=L.marker([item.lat,item.lon],{icon,title:item.name}).bindPopup(card);
    if(kind==="volunteer")marker.addTo(publicVolunteers);
    else if(kind==="brigade")marker.addTo(publicBrigades);
    else if(kind==="camera")marker.addTo(camerasGroup);
    else marker.addTo(publicFleet);
  }
  byId("ranking-note").textContent=count?"Место по подтверждённой площади. При равной площади место общее.":"Волонтёров пока не зарегистрировали.";
  refreshLayers();
}

async function loadRoster(){
  try{
    const response=await fetch("/api/public/dispatch",{cache:"no-store"});
    if(!response.ok)throw Error();
    const data=await response.json();
    const items=Array.isArray(data.items)?data.items:[];
    renderRoster(items.length?items:DEMO_UNITS);
    if(!items.length)byId("layer-note").textContent+=" · демо-позиции";
  }catch{
    renderRoster(DEMO_UNITS);
    byId("ranking-note").textContent="Рейтинг временно недоступен.";
  }
}
loadRoster();
window.addEventListener("pageshow",event=>{if(event.persisted)loadRoster();});
if(new URLSearchParams(location.search).get("pick")==="1" && parent!==window){
  document.body.classList.add("picking");
  map.invalidateSize();
  map.on("click",event=>{
    const {lat,lng}=event.latlng;
    if(inDistrict(lat,lng))parent.postMessage({type:"work-site",lat:lat.toFixed(6),lon:lng.toFixed(6)},location.origin);
    else L.popup().setLatLng(event.latlng).setContent("Выберите участок внутри округа").openOn(map);
  });
}
