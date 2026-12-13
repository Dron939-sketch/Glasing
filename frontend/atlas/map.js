"use strict";
// Solar elevation at the centre of Kolomna; UTC milliseconds are independent of browser timezone.
function kolomnaNight(time,lat=55.09,lon=38.78){
  const rad=Math.PI/180,days=time/86400000-10957.5;
  const angle=(357.529+0.98560028*days)*rad;
  const longitude=(280.459+0.98564736*days+1.915*Math.sin(angle)+0.020*Math.sin(2*angle))*rad;
  const tilt=(23.439-0.00000036*days)*rad;
  const declination=Math.asin(Math.sin(tilt)*Math.sin(longitude));
  const ascension=Math.atan2(Math.cos(tilt)*Math.sin(longitude),Math.cos(longitude));
  const hourAngle=(280.46061837+360.98564736629*days+lon)*rad-ascension;
  const latitude=lat*rad;
  return Math.sin(latitude)*Math.sin(declination)+Math.cos(latitude)*Math.cos(declination)*Math.cos(hourAngle)<Math.sin(-0.833*rad);
}
const viewSelector=document.getElementById("background");
let viewMode="auto";
try{const saved=localStorage.getItem("kolomna.map.view");if(["auto","winter","night","satellite"].includes(saved))viewMode=saved;}catch{}
viewSelector.value=viewMode;
let isNight=viewMode==="night"||(viewMode==="auto"&&kolomnaNight(Date.now()));
const geo=window.KOLOMNA_ATLAS;
const landmarkLights=cityLandmarks.map(p=>L.CRS.EPSG3857.latLngToPoint(L.latLng(p.lat,p.lon),16));
function lightLandmarkSnow(ctx,left,top,unit){
  for(const p of landmarkLights){
    const x=(p.x-left)/unit,y=(p.y-top)/unit,r=Math.min(50,18/unit+8);
    if(x< -r||y< -r||x>256+r||y>256+r)continue;
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,"rgba(255,205,131,.42)");
    glow.addColorStop(.34,"rgba(252,187,109,.20)");
    glow.addColorStop(1,"rgba(255,195,117,0)");
    ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
}
const map=L.map("map",{minZoom:8,maxZoom:20,zoomSnap:.25});
// Спутниковая подложка: живой снимок города. Свои векторные слои (дороги,
// реки, дома) рисуем поверх полупрозрачно, чтобы не спорить с фотографией.
const satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
  maxZoom:19,attribution:'Спутник: Esri, Maxar, Earthstar Geographics',className:'winter-tiles'
});
const labels=L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',{
  maxZoom:19,opacity:.9,attribution:'Подписи: CARTO, OpenStreetMap'
});
const edge=L.geoJSON(geo.boundary,{style:{weight:2,color:"#168477",dashArray:"5 4",fill:false},interactive:false}).addTo(map);
const bounds=edge.getBounds();
function whole(){map.fitBounds(bounds,{padding:[10,10]});}
map.zoomControl.setPosition("bottomright");whole();map.setMaxBounds(bounds.pad(.5));
map.attributionControl.setPrefix(false);
const dataCredit=L.control({position:"bottomright"});
dataCredit.onAdd=function(){
  const details=L.DomUtil.create("details","map-data-credit");
  details.open=true;
  details.innerHTML='<summary aria-label="Источники карты"><span aria-hidden="true">ⓘ</span></summary><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a><details class="art-source"><summary>Об иллюстрации Озёр</summary>Троицкий храм в Озёрах. Зимняя иллюстрация по <a href="https://commons.wikimedia.org/wiki/File:Ozyory_08-2016_img07_Trinity_Church.jpg">фотографии A.Savin</a>. <a href="https://artlibre.org/licence/lal/en/">Free Art License</a></details>';
  L.DomEvent.disableClickPropagation(details);
  let timer;
  const observer=new IntersectionObserver(entries=>{
    clearTimeout(timer);
    if(entries[0].isIntersecting)timer=setTimeout(()=>{
      observer.disconnect();
      if(!details.contains(document.activeElement))details.open=false;
    },6000);
  });
  observer.observe(details);
  const keepOpen=()=>{clearTimeout(timer);observer.disconnect();};
  details.addEventListener("pointerdown",keepOpen);
  details.addEventListener("focusin",keepOpen);
  return details;
};
dataCredit.addTo(map);
const buckets=new Map(),cell=1024;
function bucket(x,y){return x+","+y;}
function minZoom(group,type){
  if(group==="buildings")return 14;
  if(group==="water")return type==="stream"?13:9;
  if(/^(trunk|motorway|primary)/.test(type))return 8;
  if(/^(secondary|tertiary)/.test(type))return 10;
  if(/^(unclassified|residential|living_street)$/.test(type))return 12;
  return 14;
}
for(const group of ["water","roads"]){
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

/* Дома — 1,8 МБ и рисуются только при приближении. Грузим отдельным файлом,
   когда зум дошёл до 14: без них город виден, с ними — как на снимке. */
let buildingsIndexed=false, buildingsRequested=false;
function indexBuildings(){
  if(buildingsIndexed)return;
  const list=window.KOLOMNA_BUILDINGS;
  if(!Array.isArray(list))return;
  for(const [type,,points] of list){
    let xmin=points[0],xmax=xmin,ymin=points[1],ymax=ymin;
    for(let i=2;i<points.length;i+=2){
      points[i]+=points[i-2];points[i+1]+=points[i-1];
      xmin=Math.min(xmin,points[i]);xmax=Math.max(xmax,points[i]);ymin=Math.min(ymin,points[i+1]);ymax=Math.max(ymax,points[i+1]);
    }
    const item={group:"buildings",type,name:"",points,z:minZoom("buildings",type),xmin,xmax,ymin,ymax};
    for(let x=Math.floor(xmin/cell);x<=Math.floor(xmax/cell);x++)for(let y=Math.floor(ymin/cell);y<=Math.floor(ymax/cell);y++){
      const key=bucket(x,y);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(item);
    }
  }
  buildingsIndexed=true;
}
function ensureBuildings(){
  if(buildingsIndexed || buildingsRequested)return;
  if(map.getZoom()<13.5)return;
  if(Array.isArray(window.KOLOMNA_BUILDINGS)){indexBuildings();district.redraw();return;}
  buildingsRequested=true;
  const script=document.createElement("script");
  // Та же метка версии, что у all.js: иначе после обновления карты здания
  // неделю приходят из кеша старые.
  const version=(document.querySelector('script[src*="all.js?v="]')?.getAttribute("src")||"").split("?v=")[1];
  script.src="geography-buildings.js"+(version?"?v="+encodeURIComponent(version):"");
  script.onload=()=>{indexBuildings();district.redraw();};
  script.onerror=()=>{buildingsRequested=false;};
  document.head.append(script);
}
const DistrictLayer=L.GridLayer.extend({createTile(coords){
  const tile=document.createElement("canvas"),ratio=Math.min(devicePixelRatio||1,4);
  tile.width=tile.height=256*ratio;
  const ctx=tile.getContext("2d");ctx.scale(ratio,ratio);ctx.lineJoin=ctx.lineCap="round";
  const unit=2**(16-coords.z),left=coords.x*256*unit,top=coords.y*256*unit,right=left+256*unit,bottom=top+256*unit;
  winterGround(ctx);winterLandscape(ctx,left,top,unit,coords.z);
  const pad=50*unit;
  const found=new Set();
  for(let x=Math.floor((left-pad)/cell);x<=Math.floor((right+pad)/cell);x++)for(let y=Math.floor((top-pad)/cell);y<=Math.floor((bottom+pad)/cell);y++){
    for(const f of buckets.get(bucket(x,y))||[])if(f.z<=coords.z&&f.xmax>=left-pad&&f.xmin<=right+pad&&f.ymax>=top-pad&&f.ymin<=bottom+pad)found.add(f);
  }
  const labels=[];
  const houses=[];
  for(const f of found){
    if(f.group==="buildings"){houses.push(f);continue;}
    const p=f.points;ctx.beginPath();ctx.moveTo((p[0]-left)/unit,(p[1]-top)/unit);
    for(let i=2;i<p.length;i+=2)ctx.lineTo((p[i]-left)/unit,(p[i+1]-top)/unit);
    ctx.strokeStyle=isNight?(f.group==="water"?"#40718c":f.z<=10?"#ad906a":f.z===12?"#747d88":"#546476"):(f.group==="water"?"#98c3d4":f.z<=10?"#a3b3c3":f.z===12?"#bdc8d3":"#d3dae2");
    ctx.lineWidth=f.group==="water"?(f.type==="river"?3:1.2):coords.z>=15?(f.z<=12?7:3.5)*Math.min(5,Math.max(1,1/unit)):f.z<=10?2.3:1.35;ctx.stroke();
    if(f.group==="roads" && coords.z>=15){
      ctx.strokeStyle=isNight?(f.z<=12?"#536078":"#46566c"):(f.z<=12?"#d0d8df":"#edf1f4");ctx.lineWidth=(f.z<=12?4:2)*Math.min(5,Math.max(1,1/unit));ctx.stroke();
    }
    if(isNight&&coords.z>=15&&f.group==="roads"&&f.z<=12)drawRoadLights(ctx,p,left,top,unit);
    if(coords.z>=15&&f.group==="roads"&&f.name&&labels.length<4){
      const i=2*Math.floor(p.length/4),x=(p[i]-left)/unit,y=(p[i+1]-top)/unit;
      if(x>65&&x<191&&y>16&&y<240&&!labels.some(l=>Math.abs(l.y-y)<25||l.name===f.name))labels.push({x,y,name:f.name});
    }
  }
  houses.sort((a,b)=>a.ymax-b.ymax || a.xmin-b.xmin);
  for(const house of houses)drawWinterHouse(ctx,house,left,top,unit);
  if(isNight&&coords.z>=12)lightLandmarkSnow(ctx,left,top,unit);
  ctx.font="11px Segoe UI, sans-serif";ctx.textAlign="center";ctx.lineWidth=3;ctx.strokeStyle=isNight?"#1b293c":"#f5f8fc";ctx.fillStyle=isNight?"#edf4ff":"#435356";
  for(const l of labels){ctx.strokeText(l.name,l.x,l.y);ctx.fillText(l.name,l.x,l.y);}
  return tile;
}});
const winterMap=new DistrictLayer({noWrap:true,bounds:bounds.pad(.04)}).addTo(map);
const district=winterMap;
// Дома грузим не в первом кадре, а через паузу: сначала человек видит карту
// и технику, потом дорисовываются кварталы. Так ожидание не блокирует экран.
let buildingsTimer=null;
function scheduleBuildings(){clearTimeout(buildingsTimer);buildingsTimer=setTimeout(ensureBuildings,700);}
map.on("zoomend",scheduleBuildings);
scheduleBuildings();
const imagery=L.layerGroup([satellite,labels]);
function updateMapView(){
  const night=viewMode==="night"||(viewMode==="auto"&&kolomnaNight(Date.now()));
  const changed=isNight!==night;
  isNight=night;map.getContainer().classList.toggle("night-view",night);
  edge.setStyle({color:night?"#8bd7c7":"#168477"});
  if(viewMode==="satellite"){winterMap.remove();imagery.addTo(map);}
  else{imagery.remove();winterMap.addTo(map);if(changed)winterMap.redraw();}
  viewSelector.options[0].textContent=viewMode==="auto"?"Авто · сейчас "+(night?"ночь":"день"):"Авто · день и ночь";
}
viewSelector.onchange=()=>{
  viewMode=viewSelector.value;
  try{localStorage.setItem("kolomna.map.view",viewMode);}catch{}
  updateMapView();
};
updateMapView();
function syncSun(){if(viewMode==="auto"&&!document.hidden && isNight!==kolomnaNight(Date.now()))updateMapView();}
setInterval(syncSun,30000);document.addEventListener("visibilitychange",syncSun);window.addEventListener("pageshow",syncSun);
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
function locate(name){
  const place=geo.places.find(p=>normalize(p[0])===normalize(name));
  if(place)map.setView([place[2],place[3]],14);
  return Boolean(place);
}
byId("whole").onclick=whole;byId("city").onclick=()=>locate("Коломна");byId("ozery").onclick=()=>locate("Озёры");
