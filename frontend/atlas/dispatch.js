"use strict";
const publicTeams=L.layerGroup(), publicVolunteers=L.layerGroup();
let activeLayer="fleet", roster=[], initialFleetView=true;
function setDispatchView(layer){
  const changed=activeLayer!==layer;
  activeLayer=layer;
  byId("shift-panel").hidden=layer!=="fleet";
  for(const group of [publicTeams, publicVolunteers])group.remove();
  if(layer==="fleet")publicTeams.addTo(map);
  if(layer==="volunteers")publicVolunteers.addTo(map);
  if(layer==="fleet" && roster.some(r=>r.kind!=="volunteer")){
    byId("layer-note").textContent="Демосмена и отмеченные диспетчером участки";
  }
  const visible=roster.filter(r=>layer==="volunteers"?r.kind==="volunteer":r.kind!=="volunteer");
  if((layer==="fleet" && (changed || initialFleetView) || layer==="volunteers" && changed) && visible.length){
    map.fitBounds(L.latLngBounds(visible.map(r=>[r.lat,r.lon])),{padding:[45,60],maxZoom:16});
    if(layer==="fleet")initialFleetView=false;
  }
  byId("leaders").hidden=layer!=="volunteers";
}
async function loadRoster(){
  try{
    const response=await fetch("/api/public/dispatch",{cache:"no-store"});
    if(!response.ok)throw Error();
    const data=await response.json();
    roster=data.items;
    publicTeams.clearLayers();publicVolunteers.clearLayers();byId("ranks").replaceChildren();
    let previous=-1,place=0,count=0;
    for(const item of roster){
      const volunteer=item.kind==="volunteer";
      const icon=item.kind==="kamaz"?L.icon({iconUrl:"kamaz.svg",iconSize:[48,30],iconAnchor:[24,23]}):L.divIcon({className:"dispatch-pin",html:({loader:"🚜",brigade:"👷",volunteer:"🧤"})[item.kind],iconSize:[30,30]});
      const card=document.createElement("div");
      card.textContent=item.name;
      if(volunteer){
        count++;if(item.area!==previous){place=count;previous=item.area;}
        const detail=item.area?"№ "+place+" · "+item.area+" м² · работ: "+item.jobs:"0 м² · пока без места";
        card.textContent+=" · "+detail;
        const row=document.createElement("li");
        row.append(button(item.name+" · "+detail,()=>{map.setView([item.lat,item.lon],16);marker.openPopup();}));
        byId("ranks").append(row);
      }else if(item.brigade){card.textContent+=" · "+(roster.find(r=>r.id===item.brigade)?.name||"");}
      const marker=L.marker([item.lat,item.lon],{icon,title:item.name}).bindPopup(card).addTo(volunteer?publicVolunteers:publicTeams);
    }
    byId("ranking-note").textContent=count?"Место по подтверждённой площади. При равной площади место общее.":"Волонтёров пока не зарегистрировали.";
    selectLayer(activeLayer);
  }catch{byId("ranking-note").textContent="Рейтинг временно недоступен.";}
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
