"use strict";
const sitePins=L.layerGroup();
LAYERS.reports.push(sitePins);
const siteStatus={new:"Заявка принята",working:"В работе",closed:"Уборка закрыта"};
let sites=[], selectedSite=null, sitesLoading=false, lastSites=null;
function fillSiteCard(site){
  byId("site-title").textContent=site.street+" · участок №"+site.id;
  byId("site-status").textContent=siteStatus[site.status];
  byId("site-plan").textContent=[site.team||"Исполнитель пока не назначен",site.due?"Срок: "+site.due.replace("T"," ")+" МСК":"Срок пока не назначен"].join(" · ");
  byId("site-comment").textContent=site.reason||"";
  byId("site-count").textContent="Проблему подтвердили: "+site.confirmations;
}
function openSubscription(site){
  selectedSite=site.id;fillSiteCard(site);byId("site-feedback").textContent="";
  byId("site-follow").reset();byId("site-card").showModal();
}
function openSite(site){selectPlace({title:site.street,kind:"Участок №"+site.id,lat:site.lat,lon:site.lon,siteId:site.id});}
function nearbySites(){
  const box=byId("near-sites");box.replaceChildren();box.hidden=true;
  if(!placing||!draft)return;
  const nearby=sites.filter(site=>site.status!=="closed"&&site.street===byId("kind").value)
    .map(site=>({site,distance:draft.distanceTo([site.lat,site.lon])})).filter(row=>row.distance<=100)
    .sort((a,b)=>a.distance-b.distance).slice(0,3);
  if(!nearby.length)return;
  box.textContent="Рядом уже сообщили о похожей проблеме. Выберите участок или отправьте отдельную заявку ниже.";
  for(const {site,distance} of nearby)box.append(button("Участок №"+site.id+" · "+Math.round(distance)+" м",()=>openSite(site)));
  box.hidden=false;
}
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
    const list=byId("site-links");list.replaceChildren();
    if(!sites.length)list.textContent="Зарегистрированных участков пока нет.";
    for(const site of sites){
      const row=document.createElement("li");
      row.append(button(site.street+" · №"+site.id+" · "+siteStatus[site.status],()=>{
        selectLayer("reports",true);map.setView([site.lat,site.lon],16);openSite(site);
      }));
      list.append(row);
      L.circleMarker([site.lat,site.lon],{bubblingMouseEvents:false,radius:9,color:site.status==="closed"?"#176e52":"#98510a",fillOpacity:.78})
        .bindTooltip("Участок №"+site.id).on("click",()=>openSite(site)).addTo(sitePins);
    }
    const selected=sites.find(site=>site.id===selectedSite);
    if(selected && byId("site-card").open)fillSiteCard(selected);
    renderPlaceWork();nearbySites();
  }catch{siteOffline=true;renderPlaceWork();}
  finally{sitesLoading=false;}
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
