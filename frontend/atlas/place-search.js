"use strict";
const placeResults=byId("address-results"),placeQuery=byId("query"),sheet=byId("place-sheet");
let siteOffline=false,siteCheckTime=0,currentPlace=null,selectionPin=null,houseRequest=null,houseReady=false;
let candidates=[],searchSerial=0,workSignature="";
function searchWords(value){
  return normalize(value).replace(/[^а-яa-z0-9/]+/gu," ").trim().split(/\s+/)
    .filter(w=>w && !["ул","улица","дом","д","г","остановка"].includes(w));
}
function record(title,kind,lat,lon){
  return {title,kind,lat,lon,words:searchWords(title+" "+kind)};
}
const stopBook=winterDetail.stops.filter(([,lat,lon])=>inDistrict(lat,lon)).map(([name,lat,lon])=>record(name,"Остановка",lat,lon));
for(const route of shiftRoutes.filter(r=>r.walk)){
  route.platforms.forEach(([lat,lon],i)=>{
    if(stopBook.some(p=>Math.abs(p.lat-lat)<0.00001&&Math.abs(p.lon-lon)<0.00001))return;
    const name=[i?route.end:route.start,route.locality].filter(Boolean).join(" · ");
    stopBook.push(record(name,"Остановка",lat,lon));
  });
}
function nearestStop(lat,lon){
  const origin=L.latLng(lat,lon);
  let stop=null,distance=Infinity;
  for(const item of stopBook){
    const meters=origin.distanceTo([item.lat,item.lon]);
    if(meters<distance){stop=item;distance=meters;}
  }
  return {stop,distance};
}
function publicPlaceTitle(site){
  const {stop,distance}=nearestStop(site.lat,site.lon);
  if(stop&&distance<=80)return "У остановки «"+stop.title+"»";
  const point=L.latLng(site.lat,site.lon);
  let nearest=null,best=Infinity;
  for(const [name,,lat,lon] of geo.places){
    const d=point.distanceTo([lat,lon]);
    if(d<best){nearest=name;best=d;}
  }
  return nearest?"Ориентир · "+nearest:"Участок уборки";
}
const savedKey="kolomna.saved-places.v1";
function readPlaces(){
  try{
    const rows=JSON.parse(localStorage.getItem(savedKey)||"[]");
    return Array.isArray(rows)?rows.filter(p=>p&&typeof p.title==="string"&&typeof p.kind==="string"&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&inDistrict(p.lat,p.lon)):[];
  }catch{return [];}
}
function placeKey(p){return [p.lat.toFixed(5),p.lon.toFixed(5)].join(",");}
function renderSaved(){
  const list=byId("my-place-list"),rows=readPlaces();list.replaceChildren();
  if(!rows.length)list.textContent="Выберите остановку, дом или точку на карте и нажмите «Сохранить место».";
  for(const p of rows)list.append(button(p.title,()=>{byId("my-places").open=false;selectPlace(p);}));
  if(currentPlace){
    const exists=rows.some(p=>placeKey(p)===placeKey(currentPlace));
    byId("place-save").textContent=exists?"★ В моих местах":"☆ Сохранить место";
    byId("place-save").setAttribute("aria-pressed",String(exists));
    byId("place-save").title=exists?"Убрать из моих мест":"Сохранить на этом устройстве";
  }
}
byId("place-save").onclick=()=>{
  if(!currentPlace)return;
  const {title,kind,lat,lon,siteId}=currentPlace,rows=readPlaces();
  const next=rows.filter(p=>placeKey(p)!==placeKey(currentPlace));
  if(next.length===rows.length)next.push({title,kind,lat,lon,siteId});
  try{localStorage.setItem(savedKey,JSON.stringify(next));renderSaved();}
  catch{byId("address-note").textContent="Браузер не смог сохранить место на устройстве.";}
};
window.addEventListener("storage",e=>{if(e.key===savedKey)renderSaved();});
renderSaved();
const addressBook=[
  ...Array.from(STREET_INDEX.values(),street=>{const center=map.unproject([(street.minX+street.maxX)/2,(street.minY+street.maxY)/2],16);return record(street.name,"Улица",center.lat,center.lng);}),
  ...geo.places.map(([name,,lat,lon])=>record(name,"Населённый пункт",lat,lon)),
  ...stopBook
];
function loadHouses(){
  if(!houseRequest)houseRequest=fetch("addresses.json").then(r=>{
    if(!r.ok)throw Error();return r.json();
  }).then(rows=>{
    for(const [street,no,city,lat,lon] of rows)addressBook.push(record(street+", "+no+(city?" · "+city:""),"Дом",lat,lon));
    houseReady=true;
  }).catch(()=>{houseRequest=null;});
  return houseRequest;
}
let districtBounds=null;
function areaBounds(){
  if(!districtBounds){
    try{
      districtBounds=L.geoJSON(geo.boundary).getBounds();
    }catch(error){
      districtBounds=map.getBounds();
    }
  }
  return districtBounds;
}
/* Школ, поликлиник и прочих ориентиров в нашем справочнике нет: в нём только
   улицы, остановки и дома. Если по запросу ничего не нашлось — спрашиваем
   OpenStreetMap напрямую, но только внутри округа и только по нажатию «Найти». */
async function remoteSearch(query){
  try{
    const box=areaBounds();
    const viewbox=[box.getWest(),box.getNorth(),box.getEast(),box.getSouth()].join(",");
    const url="https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ru&bounded=1&viewbox="+viewbox+"&q="+encodeURIComponent(query);
    const response=await fetch(url,{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Error();
    const rows=await response.json();
    const kinds={school:"Школа",kindergarten:"Детский сад",hospital:"Больница",clinic:"Поликлиника",pharmacy:"Аптека",police:"Полиция",fire_station:"Пожарная часть"};
    return rows.filter(row=>row.lat&&row.lon).map(row=>{
      const title=row.display_name.split(",")[0].trim();
      return record(title,kinds[row.type]||"Ориентир",Number(row.lat),Number(row.lon));
    });
  }catch{return [];}
}
const streetRecords=addressBook.filter(p=>p.kind==="Улица");
function streetMatches(words){
  const matches=streetRecords.filter(row=>words.every(w=>row.words.some(term=>term.startsWith(w))));
  const common=["ленина","лесная"];
  function priority(row){
    if(words.length!==1||words[0]!=="л")return common.length;
    const i=common.findIndex(term=>row.words.includes(term));
    return i<0?common.length:i;
  }
  return matches.sort((a,b)=>priority(a)-priority(b)||a.title.localeCompare(b.title,"ru")).slice(0,8);
}
function manualStreetSuggestions(id){
  const input=byId(id),list=document.createElement("div");
  list.className="street-choices";list.id=id+"-choices";list.hidden=true;
  input.closest("label").after(list);input.autocomplete="off";
  input.setAttribute("aria-controls",list.id);
  function close(){list.hidden=true;list.replaceChildren();}
  input.addEventListener("input",()=>{
    close();const words=searchWords(input.value);
    if(!words.length)return;
    for(const row of streetMatches(words)){
      const choice=button(row.title,()=>{input.value=row.title;close();input.focus();});
      list.append(choice);
    }
    list.hidden=!list.childElementCount;
  });
  input.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!list.hidden){e.preventDefault();close();}
    if(e.key==="ArrowDown"&&!list.hidden){e.preventDefault();list.firstChild.focus();}
  });
  list.addEventListener("keydown",e=>{
    if(e.key==="Escape"){e.preventDefault();close();input.focus();}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();(e.key==="ArrowDown"?e.target.nextElementSibling:e.target.previousElementSibling||input)?.focus();
    }
  });
  function blur(e){if(e.relatedTarget!==input&&!list.contains(e.relatedTarget))close();}
  input.addEventListener("focusout",blur);list.addEventListener("focusout",blur);
}
manualStreetSuggestions("report-address");manualStreetSuggestions("vol-site");
function hideSuggestions(){searchSerial++;candidates=[];placeResults.hidden=true;placeResults.replaceChildren();}
async function searchPlaces(submitted=false){
  const serial=++searchSerial,query=placeQuery.value.trim(),words=searchWords(query);
  if(!words.length){hideSuggestions();byId("address-note").textContent="";return;}
  const streetFirst=words.length===1&&words[0].length<=2&&!/\d/u.test(query)&&!/остановк/iu.test(query);
  byId("address-note").textContent=houseReady||streetFirst?"":"Загружаем адреса…";
  const knownStop=stopBook.some(row=>words.every(w=>row.words.some(term=>term.startsWith(w))));
  if(!streetFirst&&!knownStop)await loadHouses();
  if(serial!==searchSerial)return;
  const stopOnly=/остановк/iu.test(query);
  const shortList=streetFirst?streetMatches(words):[];
  candidates=shortList.length?shortList:addressBook.filter(row=>(!stopOnly||row.kind==="Остановка")&&words.every(w=>row.words.some(term=>
    /^\d/u.test(w)?term===w:term.startsWith(w))))
    .sort((a,b)=>Number(normalize(b.title)===normalize(query))-Number(normalize(a.title)===normalize(query))||a.words.length-b.words.length||a.title.localeCompare(b.title,"ru")).slice(0,10);
  // Если в справочнике пусто — спрашиваем OSM: иначе школы и поликлиники не находятся.
  if(!candidates.length && submitted){
    const remote=await remoteSearch(query);
    if(serial!==searchSerial)return;
    candidates=remote;
    if(remote.length)byId("address-note").textContent="Найдено по OpenStreetMap";
  }
  placeResults.replaceChildren();
  if(submitted && candidates.length===1){selectPlace(candidates[0]);return;}
  for(const item of candidates){
    const same=candidates.filter(c=>c.title===item.title&&c.kind===item.kind).length>1;
    const choice=button(item.title,()=>selectPlace(item));
    const label=document.createElement("small");label.textContent=item.kind+(same?" · "+item.lat.toFixed(5)+", "+item.lon.toFixed(5):"");
    choice.append(label);placeResults.append(choice);
  }
  placeResults.hidden=!candidates.length;
  byId("address-note").textContent=!houseReady&&!streetFirst&&!knownStop?"Справочник домов недоступен. Можно выбрать место на карте.":candidates.length?"":"Совпадений нет. Уточните адрес или выберите точку на карте.";
}
placeQuery.onfocus=loadHouses;placeQuery.oninput=()=>searchPlaces();
if(placeQuery.value.trim())searchPlaces();
byId("search").onsubmit=e=>{e.preventDefault();searchPlaces(true);};
placeQuery.onkeydown=e=>{
  if(e.key==="ArrowDown"&&!placeResults.hidden){e.preventDefault();placeResults.firstElementChild?.focus();}
  if(e.key==="Escape")hideSuggestions();
};
function closePlace(){
  sheet.classList.remove("expanded");byId("place-expand").textContent="Развернуть";byId("place-expand").setAttribute("aria-expanded","false");
  sheet.hidden=true;currentPlace=null;workSignature="";
  if(selectionPin){selectionPin.remove();selectionPin=null;}
}
byId("report-search").onclick=()=>{placeQuery.scrollIntoView({block:"center"});placeQuery.focus();placeQuery.select();};
function selectPlace(place){
  if(placing){
    if(place.kind==="Улица"||place.kind==="Населённый пункт"){
      hideSuggestions();map.setView([place.lat,place.lon],place.kind==="Улица"?16:14,{animate:false});
      placeQuery.value=place.title+" ";byId("address-note").textContent="Уточните номер дома или выберите нужную точку на карте.";
      placeQuery.focus();return;
    }
    hideSuggestions();map.setView([place.lat,place.lon],17,{animate:false});
    map.fire("click",{latlng:L.latLng(place.lat,place.lon)});
    if(draft)byId("report-address").value=place.title.slice(0,150);
    return;
  }
  hideSuggestions();closePlace();streetHighlight.clearLayers();byId("street-info").hidden=true;byId("address-note").textContent="";
  if(place.kind==="Улица"){searchStreet(place.title);placeQuery.value=place.title;return;}
  if(place.kind==="Населённый пункт")window.selectShiftTerritory?.(place.title);
  currentPlace=place;renderSaved();placeQuery.value=place.title;
  const zoom=place.kind==="Населённый пункт"?14:17,point=L.latLng(place.lat,place.lon);
  const compact=window.matchMedia("(max-width:720px)").matches;
  const offset=compact?L.point(0,70):L.point(Math.min(156,map.getSize().x*.21),0);
  map.setView(map.unproject(map.project(point,zoom).add(offset),zoom),zoom,{animate:false});
  selectionPin=L.circleMarker(point,{radius:10,weight:3,color:"#113d59",fillColor:"#fff",fillOpacity:.9,interactive:false}).addTo(map);
  byId("place-kind").textContent=place.kind;byId("place-title").textContent=place.title;
  sheet.hidden=false;renderPlaceWork();renderRouteLine();byId("map").scrollIntoView({block:"center"});
  byId("place-title").focus({preventScroll:true});
}
function renderPlaceWork(){
  if(!currentPlace)return;
  const p=currentPlace,point=L.latLng(p.lat,p.lon);
  const nearby=sites.map(site=>({site,d:point.distanceTo([site.lat,site.lon])}))
    .filter(row=>p.siteId?row.site.id===p.siteId:row.d<=100)
    .sort((a,b)=>a.d-b.d);
  const verified=siteCheckTime?new Date(siteCheckTime).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"}):"";
  const signature=JSON.stringify([nearby,verified,siteOffline]);
  if(signature===workSignature)return;
  workSignature=signature;
  const conditions=byId("stop-conditions");
  conditions.hidden=p.kind!=="Остановка";conditions.replaceChildren();
  if(!conditions.hidden){
    for(const [label,category] of [["Дорога","Не расчищена дорога"],["Площадка","Снег на остановке"],["Подход","Завален пешеходный подход"]]){
      const matches=nearby.filter(({site})=>site.street===category);
      const item=matches.find(({site})=>site.status!=="closed")||matches[0];
      const row=document.createElement("div"),name=document.createElement("strong");
      name.textContent=label;
      row.append(name,document.createTextNode(item?siteStatus[item.site.status]+" · "+Math.round(item.d)+" м · №"+item.site.id:
        siteOffline?"Реестр недоступен":!siteCheckTime?"Проверяем…":"Нет обращений рядом"));
      conditions.append(row);
    }
    const note=document.createElement("small");note.textContent=siteOffline?"Последние доступные сведения · радиус 100 м":"По обращениям в радиусе 100 м";
    conditions.prepend(note);
  }
  const box=byId("place-work");box.replaceChildren();
  const headline=byId("place-headline");headline.hidden=nearby.length!==1||(!p.siteId&&nearby[0].d>2);headline.textContent=nearby.length===1?cleanupHeadline(nearby[0].site):"";
  if(!nearby.length){
    const msg=document.createElement("p");
    msg.textContent=siteOffline?"Связь с реестром недоступна.":!siteCheckTime?"Проверяем сведения…":"В радиусе 100 м в реестре участков работ нет.";
    box.append(msg);
  }
  for(const {site,d} of nearby){
    const line=document.createElement("p"),lead=document.createElement("strong");
    lead.textContent=cleanupHeadline(site);
    if(headline.hidden)line.append(lead,document.createElement("br"));
    line.append([site.street,p.siteId?"":Math.round(d)+" м",siteStatus[site.status],site.team].filter(Boolean).join(" · "));
    if(site.reason)line.append(document.createElement("br"),site.reason);
    if(site.updated)line.append(document.createElement("br"),"Обновлено "+new Date(site.updated.replace(" ","T")+"Z").toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"})+" МСК");
    box.append(line,button((site.due||site.status==="closed"?"История и подписка · участок №":"История и срок · участок №")+site.id,()=>openSubscription(site)));
  }
  if(verified){const stamp=document.createElement("small");stamp.textContent=(siteOffline?"Нет связи · последние сведения на ":"Реестр проверен в ")+verified+" МСК";box.append(stamp);}
}
byId("place-expand").onclick=()=>{
  const expanded=sheet.classList.toggle("expanded");byId("place-expand").textContent=expanded?"Свернуть":"Развернуть";byId("place-expand").setAttribute("aria-expanded",String(expanded));
};
byId("place-close").onclick=()=>{closePlace();placeQuery.focus({preventScroll:true});};
byId("place-report").onclick=()=>{
  const p=currentPlace;if(!p)return;
  closePlace();editor(true);map.fire("click",{latlng:L.latLng(p.lat,p.lon)});
  byId("report-address").value=p.title.slice(0,150);
};
for(const id of ["new","vol-open","whole","city","ozery"])byId(id).addEventListener("click",closePlace);
map.on("click",e=>{
  if(e.volunteerSelection||placing||volunteerPicking||document.body.classList.contains("picking")||map.getZoom()<14)return;
  const {stop,distance}=nearestStop(e.latlng.lat,e.latlng.lng);
  if(stop&&distance<25)selectPlace(stop);
  else selectPlace(record("Выбранная точка","Участок карты",e.latlng.lat,e.latlng.lng));
});

function renderRouteLine(){
  if(!currentPlace||typeof nextShiftVisit!=="function")return;
  const p=currentPlace,point=L.latLng(p.lat,p.lon),box=byId("visit-summary");
  const direct=sites.filter(s=>p.siteId?s.id===p.siteId:point.distanceTo([s.lat,s.lon])<=2);
  const closed=direct.filter(s=>s.status==="closed"&&s.closed_at).sort((a,b)=>b.closed_at.localeCompare(a.closed_at))[0];
  const planned=direct.filter(s=>s.status!=="closed"&&s.due).sort((a,b)=>a.due.localeCompare(b.due))[0];
  const format=ms=>new Date(ms).toLocaleString("ru",{timeZone:"Europe/Moscow",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+" МСК";
  const visit=nextShiftVisit(p.lat,p.lon,p.kind==="Остановка");
  const unavailable=siteOffline?"Реестр недоступен":!siteCheckTime?"Проверяем реестр…":"Нет записи";
  const rows=[
    ["Последняя уборка по реестру",closed?format(Date.parse(closed.closed_at.replace(" ","T")+"Z")):unavailable],
    ["Срок диспетчера",planned?cleanupHeadline(planned):unavailable],
    ["Прогноз посещения",visit?(visit.active?"Сейчас по расчёту": "Около "+format(visit.at))+" · "+visit.name+" · "+visit.meters+" м от точки":"Точка вне расчётных маршрутов уборки"]
  ];
  const signature=JSON.stringify(rows);
  if(box.dataset.signature===signature)return;
  box.dataset.signature=signature;box.replaceChildren();
  for(const [label,value] of rows){
    const row=document.createElement("p"),name=document.createElement("strong");
    name.textContent=label;row.append(name,document.createTextNode(value));box.append(row);
  }
}
setInterval(renderRouteLine,5000);
