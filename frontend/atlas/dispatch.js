"use strict";
// Группы маркеров созданы в community.js. Техника и бригады — разные слои,
// их можно включать одновременно и накладывать друг на друга.
let roster=[], initialFleetView=true;

// Демо-набор: пока диспетчерская пуста, слои всё равно можно включить и
// увидеть наложение. Позиции — расчётные, рядом с центром Коломны.
const DEMO_UNITS=[
  {id:"t1",kind:"brush",name:"Трактор со щёткой · тротуар",lat:55.0839,lon:38.7791,note:"Расчётный участок ручной и механизированной уборки"},
  {id:"m1",kind:"coordinator",name:"Сбор у входа в Парк Мира",lat:55.0848,lon:38.7758,note:"Пример сбора · нужны 3 человека для расчистки подхода",state:"open"},
  {id:"p1",kind:"snow_site",name:"Участок погрузки · улица Партизан",lat:55.088168,lon:38.802102,state:"loading",note:"Расчётный рейс самосвала №1"},
  {id:"d1",kind:"kamaz",name:"КамАЗ №1 · отвал",lat:55.0809,lon:38.7782,brigade:"b1"},
  {id:"d2",kind:"kamaz",name:"КамАЗ №2 · отвал",lat:55.0836,lon:38.7841,brigade:"b1"},
  {id:"d3",kind:"kamaz",name:"КамАЗ №3 · пескосоль",lat:55.0764,lon:38.7708,brigade:"b2"},
  {id:"d4",kind:"loader",name:"Погрузчик №7",lat:55.0788,lon:38.7755,brigade:"b2"},
  {id:"d5",kind:"loader",name:"Погрузчик №9",lat:55.0821,lon:38.7806,brigade:"b3"},
  {id:"b1",kind:"brigade",name:"Бригада ручной уборки №1",lat:55.0805,lon:38.7790},
  {id:"b2",kind:"brigade",name:"Бригада ручной уборки №2",lat:55.0770,lon:38.7725},
  {id:"b3",kind:"brigade",name:"Бригада ручной уборки №3",lat:55.0818,lon:38.7832},
  {id:"v1",kind:"volunteer",name:"Снежный Лис",site:"двор на Октябрьской",lat:55.0812,lon:38.7810,area:420,jobs:3},
  {id:"v2",kind:"volunteer",name:"Фонарь",site:"подход к школе № 16",lat:55.0784,lon:38.7748,area:280,jobs:2},
  {id:"v3",kind:"volunteer",name:"ВаряВарежка",site:"остановка «Красная заря»",lat:55.0756,lon:38.7699,area:160,jobs:1},
  // Пропущенные дворы: не «забыли», а перебросили технику по заявке Добродела.
  {id:"s1",kind:"skip",name:"Двор на ул. Свердлова, 1",lat:55.0799,lon:38.7766,
   reason:"Поступила заявка в Добродел по адресу ул. Октябрьской Революции, 12 — технику перебросили туда.",
   back:"Вернёмся 6 декабря, 08:00–10:00"},
  {id:"s2",kind:"skip",name:"Подход к дому на ул. Красная Заря, 3",lat:55.0761,lon:38.7711,
   reason:"Поступила заявка в Добродел по адресу Коломенская, 7 — бригаду перебросили на расчистку подхода.",
   back:"Вернёмся 6 декабря, 10:00–12:00"},
  {id:"s3",kind:"skip",name:"Двор на ул. Шилова, 5",lat:55.0828,lon:38.7819,
   reason:"Поступила заявка в Добродел по адресу ул. Ленина, 24 — КамАЗ сняли с маршрута на посыпку.",
   back:"Вернёмся 7 декабря, 08:00–10:00"}
];

function crewPictures(cleaning){
  return '<span class="crew-pictures"><img src="gazelle-winter.webp" alt="Газель">'+(cleaning?'<img src="crew-winter.webp" alt="Бригада с лопатами">':'')+'</span>';
}
function unitIcon(kind,id){
  if(kind==="brigade")return L.divIcon({className:"shift-icon",html:crewPictures(true),iconSize:[82,42],iconAnchor:[41,32]});
  if(kind==="snow_site")return L.divIcon({className:"skip-pin",html:"❄",iconSize:[26,26],iconAnchor:[13,13]});
  const pictures={tipper:"tipper",brush:"brush",spreader:"spreader",coordinator:"coordinator",kamaz:"kamaz",loader:"loading",gazelle:"gazelle",volunteer:id==="v2"?"volunteer-man":"volunteer"};
  if(Object.hasOwn(pictures,kind)){
    const width=kind==="loader"?78:54;
    return L.icon({className:"winter-unit",iconUrl:pictures[kind]+"-winter.webp",iconSize:[width,48],iconAnchor:[width/2,37]});
  }
  if(kind==="camera")return L.divIcon({className:"dispatch-pin",html:"📷",iconSize:[30,30]});
  if(kind==="skip")return L.divIcon({className:"skip-pin",html:"!",iconSize:[26,26],iconAnchor:[13,13]});
  return L.divIcon({className:"dispatch-pin",html:"•",iconSize:[30,30]});
}

function renderRoster(items,source){
  const openedId=map._popup?._source?.options?.registryId;
  roster=items;
  const volunteers=[];
  publicFleet.clearLayers();publicBrigades.clearLayers();publicVolunteers.clearLayers();
  camerasGroup.clearLayers();skipsGroup.clearLayers();byId("ranks").replaceChildren();
  let previous=-1,place=0,count=0;
  for(const item of roster){
    const kind=item.kind;
    if(source==="Пример участка" && kind==="skip")continue;
    if(kind==="coordinator" && item.state!=="open")continue;
    const icon=unitIcon(kind,item.id);
    const card=document.createElement("div");
    const states={queued:"Ожидает вывоза",loading:"Идёт погрузка",complete:"Вывоз завершён · подтверждено диспетчером",open:"Сбор открыт"};
    card.textContent=[item.name,source,states[item.state],item.note].filter(Boolean).join(" · ");
    if(kind==="volunteer"){
      count++;
      const rank=typeof volunteerRankText==="function"?volunteerRankText(item.area):"";
      const detail=(item.area?item.area+" м² · работ: "+item.jobs:"0 м² · пока без места")+(rank?" · "+rank:"");
      card.textContent+=" · "+detail+(item.site?" · Убрано: "+item.site:"");
      if(item.has_portrait){
        const show=button("Показать фото",()=>{
          const img=new Image();img.alt="Волонтёр "+item.name;img.width=150;img.style.display="block";
          img.onload=()=>marker.getPopup()?.update();
          img.onerror=()=>img.replaceWith(document.createTextNode("Фото сейчас недоступно."));
          img.src="/api/public/volunteers/"+encodeURIComponent(item.id)+"/portrait";show.replaceWith(img);
        });
        card.append(document.createElement("br"),show);
      }
      volunteers.push({site:item.site,name:item.name,area:Number(item.area)||0,jobs:item.jobs||0,id:item.id,lat:item.lat,lon:item.lon});
    }else if(item.brigade){card.textContent+=" · "+(roster.find(r=>r.id===item.brigade)?.name||"");}
    if(kind==="skip"){
      // Пропуск — не «забыли», а объяснимое решение. Причина важнее факта.
      const box=document.createElement("div");
      const head=document.createElement("b");head.textContent=item.name;
      const why=document.createElement("p");why.textContent=item.reason||"Причина не указана";
      const when=document.createElement("p");when.textContent=item.back||"Срок возврата уточняется";
      box.append(head,why,when);
      L.marker([item.lat,item.lon],{icon:icon,title:item.name}).bindPopup(box).addTo(skipsGroup);
      continue;
    }
    const marker=L.marker([item.lat,item.lon],{icon,title:item.name,registryId:item.id}).bindPopup(card);
    if(kind==="volunteer" || kind==="coordinator")marker.addTo(publicVolunteers);
    else if(kind==="brigade")marker.addTo(publicBrigades);
    else if(kind==="camera")marker.addTo(camerasGroup);
    else marker.addTo(publicFleet);
  }
  // Рейтинг: кто больше убрал, тот и выше. При равной площади место делится.
  volunteers.sort((a,b)=>b.area-a.area||b.jobs-a.jobs);
  let rankPlace=0,prevArea=null;
  for(const [index,person] of volunteers.entries()){
    if(person.area!==prevArea){rankPlace=index+1;prevArea=person.area;}
    const rank=volunteerRank(person.area);
    const row=document.createElement("li");
    const entry=button("",()=>{
      navigateSection("map");selectLayer("volunteers",true);map.setView([person.lat,person.lon],16);
      map.eachLayer(layer=>{if(layer.options?.registryId===person.id)layer.openPopup();});
      byId("map").scrollIntoView({block:"center"});
    });
    const badge=new Image(52,52);badge.src=rank.icon;badge.alt="";
    const words=document.createElement("span");words.className="rank-words";
    const name=document.createElement("strong");name.textContent=person.name;
    const title=document.createElement("span");title.textContent=rank.title+" · "+person.area.toLocaleString("ru")+" м²";
    const goal=document.createElement("small");goal.textContent=rank.next?"До «"+rank.next+"» — "+rank.left.toLocaleString("ru")+" м²":"Высшая ступень";
    words.append(name);
    if(person.site){const site=document.createElement("span");site.textContent="Убрано · "+person.site;words.append(site);}
    words.append(title,goal);
    const place=document.createElement("span");place.className="place";
    if(person.area>0 && rankPlace<=3){
      const medal=new Image(28,32);medal.alt="";medal.src="place-"+["gold","silver","bronze"][rankPlace-1]+".webp";place.append(medal);
    }
    place.append(person.area>0?"№ "+rankPlace:"Без места");entry.append(badge,words,place);
    if(typeof volunteerRankProgress==="function"){
      // полоса прогресса: видно, сколько прошёл и сколько осталось до ступени
      const bar=document.createElement("div");bar.className="rank-bar";
      const fill=document.createElement("i");fill.style.width=volunteerRankProgress(person.area)+"%";
      bar.append(fill);row.append(bar);
    }
    row.insertBefore(entry,row.firstChild);
    byId("ranks").append(row);
  }
  byId("ranking-note").textContent=source==="Пример участка"?"Пример рейтинга · участники и результаты вымышлены.":count?"Рейтинг по подтверждённой площади: кто больше убрал, тот и выше. При равной площади место общее.":"Волонтёров пока не зарегистрировали.";
  refreshLayers();
  if(openedId)map.eachLayer(layer=>{if(layer.options?.registryId===openedId)layer.openPopup();});
}

// Расчётные машины (≈К7) и примеры из пустого реестра на вид не отличались от
// настоящих: жители решали, что техника стоит. Подпись на самой карте говорит,
// что перед глазами, а примеры ещё и бледнее.
function markDemo(demo){
  document.body.classList.toggle("demo-registry",demo);
  byId("data-badge").textContent=demo
    ?"Примеры и расчёт ≈ — не GPS"
    :"≈ — расчётное положение, не GPS";
}
let loadingRoster=false, lastSnapshot="",lastSync="";
async function loadRoster(){
  if(loadingRoster||document.hidden)return;
  loadingRoster=true;
  try{
    const response=await fetch("/api/public/dispatch",{cache:"no-store",signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!Array.isArray(data.items))throw Error();
    const snapshot=JSON.stringify(data.items);
    if(snapshot!==lastSnapshot){
      renderRoster(data.items.length?data.items:DEMO_UNITS,data.items.length?"Отметка диспетчера":"Пример участка");
      lastSnapshot=snapshot;
    }
    lastSync=new Date().toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"});
    byId("registry-time").textContent=(data.items.length?"Реестр диспетчера":"В реестре пока пусто · показаны примеры")+" · проверено в "+lastSync+" МСК";
    markDemo(!data.items.length);
  }catch{
    byId("registry-time").textContent="Связь с реестром недоступна"+(lastSync?" · последние данные на "+lastSync+" МСК":" · показаны примеры");
    // Пустой экран хуже примеров: карта и рейтинг должны объяснять себя сами.
    if(!lastSnapshot)renderRoster(DEMO_UNITS,"Пример участка");
    if(!lastSnapshot)markDemo(true);
  }
  finally{loadingRoster=false;}
}
loadRoster();setInterval(loadRoster,30000);
document.addEventListener("visibilitychange",loadRoster);
window.addEventListener("pageshow",loadRoster);
if(new URLSearchParams(location.search).get("pick")==="1" && parent!==window){
  document.body.classList.add("picking");
  map.invalidateSize();
  map.on("click",event=>{
    const {lat,lng}=event.latlng;
    if(inDistrict(lat,lng))parent.postMessage({type:"work-site",lat:lat.toFixed(6),lon:lng.toFixed(6)},location.origin);
    else L.popup().setLatLng(event.latlng).setContent("Выберите участок внутри округа").openOn(map);
  });
}
if(document.body.classList.contains("picking")){
  let plannedLine=null;
  window.addEventListener("message",event=>{
    if(event.source!==parent||event.origin!==location.origin||event.data?.type!=="dispatch-route")return;
    if(plannedLine)plannedLine.remove();
    if(event.data.points?.length>1){
      plannedLine=L.polyline(event.data.points,{color:"#147c70",weight:6}).addTo(map);
      map.fitBounds(plannedLine.getBounds(),{padding:[20,20]});
    }
  });
}
