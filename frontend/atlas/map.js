"use strict";
const geo=window.KOLOMNA_ATLAS;
const map=L.map("map",{minZoom:8,maxZoom:18,zoomSnap:.25});
// Спутниковая подложка: зимний город видно как на снимке — дома, дворы, дороги.
// Свои векторные слои (дороги, реки, дома) рисуем поверх полупрозрачно, чтобы
// не спорить с фотографией, а дополнять её.
const satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
  maxZoom:18,attribution:'Спутник: Esri, Maxar, Earthstar Geographics',className:'winter-tiles'
}).addTo(map);
const labels=L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',{
  maxZoom:18,opacity:.9,attribution:'Подписи: CARTO, OpenStreetMap'
}).addTo(map);
const edge=L.geoJSON(geo.boundary,{style:{weight:2.5,color:"#e8f4ff",dashArray:"6 4",fill:false,opacity:.9},interactive:false}).addTo(map);
const bounds=edge.getBounds();
function whole(){map.fitBounds(bounds,{padding:[10,10]});}
whole();map.setMaxBounds(bounds.pad(.5));
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · ODbL');
const buckets=new Map(),cell=8192;
function bucket(x,y){return x+","+y;}
function minZoom(group,type){
  if(group==="buildings")return 15;
  if(group==="water")return type==="stream"?13:9;
  if(/^(trunk|motorway|primary)/.test(type))return 8;
  if(/^(secondary|tertiary)/.test(type))return 10;
  if(/^(unclassified|residential|living_street)$/.test(type))return 12;
  return 14;
}
for(const group of ["water","roads","buildings"]){
  for(const [type,name,points] of geo[group]){
    let xmin=points[0],xmax=xmin,ymin=points[1],ymax=ymin;
    for(let i=2;i<points.length;i+=2){
      points[i]+=points[i-2];points[i+1]+=points[i-1];
      xmin=Math.min(xmin,points[i]);xmax=Math.max(xmax,points[i]);ymin=Math.min(ymin,points[i+1]);ymax=Math.max(ymax,points[i+1]);
    }
    const item={group,type,name,points,z:minZoom(group,type),xmin,xmax,ymin,ymax};
    for(let x=Math.floor(xmin/cell);x<=Math.floor(xmax/cell);x++)for(let y=Math.floor(ymin/cell);y<=Math.floor(ymax/cell);y++){
      const key=bucket(x,y);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(item);
    }
  }
}
const DistrictLayer=L.GridLayer.extend({createTile(coords){
  const tile=document.createElement("canvas"),ratio=Math.min(devicePixelRatio||1,2);
  tile.width=tile.height=256*ratio;
  const ctx=tile.getContext("2d");ctx.scale(ratio,ratio);ctx.lineJoin=ctx.lineCap="round";
  const unit=2**(16-coords.z),left=coords.x*256*unit,top=coords.y*256*unit,right=left+256*unit,bottom=top+256*unit;
  const found=new Set();
  for(let x=Math.floor(left/cell);x<=Math.floor(right/cell);x++)for(let y=Math.floor(top/cell);y<=Math.floor(bottom/cell);y++){
    for(const f of buckets.get(bucket(x,y))||[])if(f.z<=coords.z&&f.xmax>=left&&f.xmin<=right&&f.ymax>=top&&f.ymin<=bottom)found.add(f);
  }
  const labels=[];
  for(const f of found){
    const p=f.points;ctx.beginPath();ctx.moveTo((p[0]-left)/unit,(p[1]-top)/unit);
    for(let i=2;i<p.length;i+=2)ctx.lineTo((p[i]-left)/unit,(p[i+1]-top)/unit);
    if(f.group==="buildings"){ctx.fillStyle="#d1c7bb";ctx.fill();continue;}
    ctx.strokeStyle=f.group==="water"?"#79b8cf":f.z<=10?"#d39950":f.z===12?"#a8a28f":"#b9b8a9";
    ctx.lineWidth=f.group==="water"?(f.type==="river"?3:1.2):f.z<=10?2.3:1.35;ctx.stroke();
    if(coords.z>=15&&f.group==="roads"&&f.name&&labels.length<4){
      const i=2*Math.floor(p.length/4),x=(p[i]-left)/unit,y=(p[i+1]-top)/unit;
      if(x>65&&x<191&&y>16&&y<240&&!labels.some(l=>Math.abs(l.y-y)<25||l.name===f.name))labels.push({x,y,name:f.name});
    }
  }
  ctx.font="11px Segoe UI, sans-serif";ctx.textAlign="center";ctx.lineWidth=3;ctx.strokeStyle="#f2f2e7";ctx.fillStyle="#435356";
  for(const l of labels){ctx.strokeText(l.name,l.x,l.y);ctx.fillText(l.name,l.x,l.y);}
  return tile;
}});
new DistrictLayer({noWrap:true,bounds:bounds.pad(.04),opacity:.35}).addTo(map);
const placeLayer=L.layerGroup().addTo(map);
function showPlaces(){
  placeLayer.clearLayers();
  for(const [name,type,lat,lon] of geo.places){
    if(!map.getBounds().contains([lat,lon])||map.getZoom()<(type==="city"||type==="town"?8:12))continue;
    const label=document.createElement("span");label.textContent=name;
    L.circleMarker([lat,lon],{radius:3,color:"#365b59"}).bindTooltip(label,{permanent:true,direction:"top"}).addTo(placeLayer);
  }
}
map.on("moveend",showPlaces);showPlaces();
const byId=id=>document.getElementById(id);
function normalize(s){return s.trim().toLocaleLowerCase("ru").replaceAll("ё","е");}
const options=new Map();
for(const [name,,lat,lon] of geo.places){
  let key=name;if(options.has(normalize(key)))key=name+" ("+lat.toFixed(3)+", "+lon.toFixed(3)+")";
  options.set(normalize(key),[lat,lon]);const o=document.createElement("option");o.value=key;byId("names").append(o);
}
function locate(name){const pos=options.get(normalize(name));if(pos)map.setView(pos,14);return Boolean(pos);}
byId("search").onsubmit=e=>{e.preventDefault();const q=byId("query");if(!locate(q.value)){q.setCustomValidity("Выберите населённый пункт из списка");q.reportValidity();}};
byId("query").oninput=e=>e.target.setCustomValidity("");
byId("whole").onclick=whole;byId("city").onclick=()=>locate("Коломна");byId("ozery").onclick=()=>locate("Озёры");
