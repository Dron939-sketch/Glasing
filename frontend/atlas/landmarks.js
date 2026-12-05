"use strict";
const landmarkKinds={civic:"Администрация",factory:"Промышленное наследие",fortress:"Кремль",school:"Образование",church:"Храм",museum:"Музей"};
const landmarkPane=map.createPane("cityLandmarks");
landmarkPane.style.zIndex=410;
const landmarkPriority={civic:0,factory:1,fortress:2,museum:3,school:4,church:5};
const landmarkItems=cityLandmarks.slice().sort((a,b)=>landmarkPriority[a.kind]-landmarkPriority[b.kind]);
for(const p of landmarkItems)addressBook.push(record(p.name,landmarkKinds[p.kind],p.lat,p.lon));
function landmarkCard(p){
  const card=document.createElement("section");
  for(const [tag,value] of [["small",landmarkKinds[p.kind]],["strong",p.name],["p",p.address],["p",p.note]]){
    if(!value)continue;
    const el=document.createElement(tag);el.textContent=value;card.append(el);
  }
  const a=document.createElement("a");a.href=p.source;a.textContent="Источник";a.target="_blank";a.rel="noopener noreferrer";card.append(a);
  return card;
}
function showLandmarks(){
  landmarkGroup.clearLayers();
  const zoom=map.getZoom(),view=map.getBounds().pad(.15),occupied=[];
  if(zoom<11)return;
  const size=zoom>=16?54:zoom>=14?40:29;
  for(const p of landmarkItems){
    const pos=L.latLng(p.lat,p.lon);
    if(!view.contains(pos))continue;
    const pt=map.latLngToLayerPoint(pos);
    if(occupied.some(other=>other.distanceTo(pt)<size*.92))continue;
    occupied.push(pt);
    const marker=L.marker(pos,{pane:"cityLandmarks",title:p.name,alt:p.name,
      icon:L.icon({iconUrl:"poi-"+p.kind+".webp",iconSize:[size,size],iconAnchor:[size/2,size*.78],className:"city-miniature"})}).addTo(landmarkGroup);
    const label=document.createElement("span");label.textContent=p.name;
    marker.bindTooltip(label,{direction:"top",offset:[0,-size*.72]});
    marker.on("click",()=>{
      if(placing||volunteerPicking){map.fire("click",{latlng:pos});return;}
      L.popup({className:"landmark-card"}).setLatLng(pos).setContent(landmarkCard(p)).openOn(map);
    });
  }
}
map.on("moveend",showLandmarks);
showLandmarks();
