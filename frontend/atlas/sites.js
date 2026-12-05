"use strict";
const sitePins=L.layerGroup();
LAYERS.reports.push(sitePins);
const siteStatus={new:"Заявка принята",working:"В работе",closed:"Уборка закрыта"};
let sites=[], selectedSite=null, sitesLoading=false, lastSites=null;
function cleanupHeadline(site){
  if(site.status==="closed")return "Уборка завершена";
  if(!site.due)return "Срок уборки пока не назначен";
  const due=new Date(site.due+":00+03:00");
  if(!Number.isFinite(due.getTime()))return "Срок уборки уточняется";
  const zone={timeZone:"Europe/Moscow"};
  const dateKey=d=>d.toLocaleDateString("ru",zone);
  const now=new Date(), tomorrow=new Date(now.getTime()+86400000);
  const day=dateKey(due)===dateKey(now)?"сегодня":dateKey(due)===dateKey(tomorrow)?"завтра":due.toLocaleDateString("ru",{...zone,day:"numeric",month:"long",year:"numeric"});
  const clock=due.toLocaleTimeString("ru",{...zone,hour:"2-digit",minute:"2-digit"});
  return (due<now?"Плановый срок истёк · ":"Уборка запланирована ")+day+" до "+clock+" МСК";
}
function fillSiteCard(site){
  byId("site-again").hidden=site.status!=="closed";
  byId("site-follow").querySelector("[value=confirm]").hidden=site.status==="closed";
  byId("site-title").textContent=publicPlaceTitle(site)+" · участок №"+site.id;
  byId("site-status").textContent=cleanupHeadline(site);
  byId("site-plan").textContent=[siteStatus[site.status],site.team||"Исполнитель пока не назначен"].join(" · ");
  byId("site-comment").textContent=site.reason||"";
  byId("site-count").textContent="Проблему подтвердили: "+site.confirmations;
}
let historyRequest=0;
async function loadSiteHistory(){
  const request=++historyRequest, list=byId("site-events");
  list.replaceChildren();
  try{
    const response=await fetch("/api/public/sites/"+selectedSite+"/history",{cache:"no-store"});
    if(!response.ok)throw Error();
    const {events}=await response.json();
    if(request!==historyRequest)return;
    for(const event of events){
      const row=document.createElement("li");
      const time=event.changed?new Date(event.changed.replace(" ","T")+"Z").toLocaleString("ru",{timeZone:"Europe/Moscow",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+" МСК":"Дата не указана";
      row.textContent=[time,event.status==="new"?"Зарегистрировано обращение":"Диспетчер · "+siteStatus[event.status],
        event.team,event.due?"Срок "+event.due.replace("T"," ")+" МСК":"",event.reason,event.has_photo?"Приложен фотоотчёт":""].filter(Boolean).join(" · ");
      list.append(row);
    }
  }catch{if(request===historyRequest)list.textContent="Не удалось загрузить историю. Откройте её ещё раз.";}
}
byId("site-log").ontoggle=()=>{if(byId("site-log").open)loadSiteHistory();};
byId("site-again").onclick=()=>{
  const site=sites.find(s=>s.id===selectedSite);
  if(!site)return;
  byId("site-card").close();openSite(site);byId("place-report").click();
  if(Array.from(byId("kind").options).some(o=>o.value===site.street))byId("kind").value=site.street;
  byId("message").value="Проблема на участке №"+site.id+" осталась. ";
  byId("message").focus();
};
function openSubscription(site){
  historyRequest++;byId("site-log").open=false;
  selectedSite=site.id;fillSiteCard(site);byId("site-feedback").textContent="";
  byId("site-follow").reset();byId("site-card").showModal();
}
function openSite(site){if(document.body.dataset.section!=="map")navigateSection("map");selectPlace({title:publicPlaceTitle(site),kind:"Участок №"+site.id,lat:site.lat,lon:site.lon,siteId:site.id});}
function nearbySites(){
  const box=byId("near-sites");box.replaceChildren();box.hidden=true;
  if(!placing||!draft)return;
  // Похожие обращения рядом: та же категория, в пределах 120 метров.
  // Показываем, сколько человек уже подтвердили и как давно это было —
  // по этим двум числам видно, живая это заявка или забытая.
  const nearby=sites.filter(site=>site.status!=="closed"&&site.street===byId("kind").value)
    .map(site=>({site,distance:draft.distanceTo([site.lat,site.lon]),age:ageText(site.updated||site.created)}))
    .filter(row=>row.distance<=120)
    .sort((a,b)=>a.distance-b.distance).slice(0,3);
  if(!nearby.length)return;
  const total=nearby.reduce((sum,row)=>sum+Math.max(0,row.site.confirmations||0),0);
  box.textContent="Рядом уже сообщили о похожей проблеме"+(total?" · подтвердили "+total+" чел.":"")+
    ". Нажмите, чтобы посмотреть участок и подтвердить ту же проблему вместо новой заявки.";
  for(const {site,distance,age} of nearby){
    const parts=["Участок №"+site.id, Math.round(distance)+" м", siteStatus[site.status]];
    if(site.confirmations>0)parts.push("подтвердили: "+site.confirmations);
    if(age)parts.push(age);
    box.append(button(parts.join(" · "),()=>openSite(site)));
  }
  box.hidden=false;
}
function ageText(stamp){
  if(!stamp)return "";
  const text=String(stamp);
  // SQLite отдаёт «2026-12-05 12:10:00» без часового пояса — считаем его UTC
  const iso=text.includes("T")||text.includes("Z")?text:text.replace(" ","T")+"Z";
  const time=Date.parse(iso);
  if(!Number.isFinite(time))return "";
  const minutes=Math.max(0,Math.round((Date.now()-time)/60000));
  if(minutes<60)return "обновлено "+minutes+" мин назад";
  const hours=Math.round(minutes/60);
  if(hours<24)return "обновлено "+hours+" ч назад";
  return "обновлено "+Math.round(hours/24)+" дн назад";
}
function renderSitesBoard(){
  const area=byId("sites-area").value,status=byId("sites-filter").value;
  const place=geo.places.find(p=>p[0]===area);
  const local=sites.filter(site=>!place||L.latLng(place[2],place[3]).distanceTo([site.lat,site.lon])<=3000);
  const rows=local.filter(site=>!status||site.status===status);
  const state=byId("sites-state");
  const stamp=siteCheckTime?new Date(siteCheckTime).toLocaleTimeString("ru",{timeZone:"Europe/Moscow",hour:"2-digit",minute:"2-digit"}):"";
  const summary=rows.length?"Найдено участков: "+rows.length:status?"Обращений с таким статусом пока нет.":"Зарегистрированных обращений пока нет.";
  state.textContent=[siteOffline?"Связь с реестром недоступна.":!stamp?"Проверяем реестр…":"",
    stamp?summary:"",place?"Радиус поиска — 3 км.":"",stamp?"Последняя проверка в "+stamp+" МСК":""].filter(Boolean).join(" ");
  const list=byId("site-links");list.replaceChildren();
  for(const site of rows){
    const row=document.createElement("li"),title=document.createElement("strong"),detail=document.createElement("p");
    title.textContent=publicPlaceTitle(site);
    detail.textContent=["№"+site.id,site.street,siteStatus[site.status],cleanupHeadline(site),site.team].filter(Boolean).join(" · ");
    row.append(title,detail,button("История участка",()=>openSubscription(site)),button("На карте",()=>{selectLayer("reports",true);openSite(site);}));
    list.append(row);
  }
}
byId("sites-filter").onchange=renderSitesBoard;
byId("sites-report").onclick=()=>{navigateSection("map");byId("new").click();};
async function loadPublicSites(){
  if(document.hidden||sitesLoading)return;
  sitesLoading=true;
  try{
    const response=await fetch("/api/public/sites",{cache:"no-store",signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error();
    const {items}=await response.json(), snapshot=JSON.stringify(items);
    siteCheckTime=Date.now();siteOffline=false;
    if(snapshot===lastSites){renderPlaceWork();return;}
    lastSites=snapshot;sites=items;sitePins.clearLayers();
    for(const site of sites){
      L.circleMarker([site.lat,site.lon],{bubblingMouseEvents:false,radius:9,color:site.status==="closed"?"#176e52":"#98510a",fillOpacity:.78})
        .bindTooltip("Участок №"+site.id).on("click",()=>openSite(site)).addTo(sitePins);
    }
    const selected=sites.find(site=>site.id===selectedSite);
    if(selected && byId("site-card").open){fillSiteCard(selected);if(byId("site-log").open)loadSiteHistory();}
    renderPlaceWork();nearbySites();
  }catch{siteOffline=true;renderPlaceWork();}
  finally{sitesLoading=false;renderSitesBoard();document.dispatchEvent(new Event("sites-refreshed"));}
}
map.on("click",nearbySites);byId("kind").addEventListener("change",nearbySites);
byId("site-close").onclick=()=>byId("site-card").close();
byId("site-follow").onsubmit=async e=>{
  e.preventDefault();
  const buttons=Array.from(e.target.querySelectorAll("button"));
  buttons.forEach(b=>b.disabled=true);
  try{
    const response=await fetch("/api/public/sites/"+selectedSite+"/follow",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:byId("site-email").value.trim(),confirms:e.submitter?.value==="confirm"})});
    if(!response.ok)throw Error("Не удалось отправить письмо. Попробуйте позже.");
    byId("site-feedback").textContent="Проверьте почту и подтвердите подписку по личной ссылке.";
  }catch(err){byId("site-feedback").textContent=err.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
};
function subscriptionFromLink(){
  const params=new URLSearchParams(location.hash.slice(1)),token=params.get("subscription");
  if(!token)return;
  const dialog=byId("subscription");if(!dialog.open)dialog.showModal();
  const confirmation=params.get("confirm")==="1";
  byId("sub-yes").textContent=confirmation?"Подтвердить проблему и подписку":"Подтвердить подписку";
  async function change(active){
    try{
      const response=await fetch("/api/public/subscriptions/"+encodeURIComponent(token),active?
        {method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirms:confirmation})}:{method:"DELETE"});
      if(!response.ok)throw Error();
      byId("sub-note").textContent=active?"Подписка подтверждена. Новости уборки придут на почту.":"Подписка отключена.";
      loadPublicSites();
    }catch{byId("sub-note").textContent="Не удалось изменить подписку. Проверьте связь и ссылку.";}
  }
  byId("sub-yes").onclick=()=>change(true);byId("sub-no").onclick=()=>change(false);
  byId("sub-close").onclick=()=>dialog.close();
}
subscriptionFromLink();window.addEventListener("hashchange",subscriptionFromLink);
loadPublicSites();setInterval(loadPublicSites,30000);document.addEventListener("visibilitychange",loadPublicSites);
