"use strict";
const opsURL="/api/admin/operations";
async function operation(path,method="GET",data){
  const response=await fetch(opsURL+path,{method,cache:"no-store",headers:{"Content-Type":"application/json","Authorization":"Bearer "+el("key").value},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok)throw Error(typeof result.detail==="string"?result.detail:"Проверьте поля и время по Москве.");
  return result;
}
function handle(target,action){
  target.addEventListener(target.tagName==="FORM"?"submit":"click",async e=>{
    e.preventDefault();const btn=e.submitter||target;btn.disabled=true;
    try{await action();}catch(err){el("status").textContent=err.message;}finally{btn.disabled=false;}
  });
}
function paragraph(root,text){
  const p=document.createElement("p");p.textContent=text;root.append(p);
}
const moscow=v=>v+":00+03:00";
const clock=v=>v?v.slice(0,16).replace("T"," "):"нет данных";
const mins=v=>Math.round(v/60);
let shiftIdentity=crypto.randomUUID();
async function listShifts(){
  const data=await operation("/shifts?driver="+encodeURIComponent(el("driver-filter").value.trim()));
  const box=el("driver-list");box.replaceChildren();
  if(!data.items.length)paragraph(box,"Сохранённых смен по этому запросу нет.");
  if(data.drivers.length)paragraph(box,"Сводка по показанным сменам (до 250 последних):");
  for(const g of data.drivers){
    const speed=g.moving_kmh===null?"нет скорости GPS":g.moving_kmh+" км/ч в движении";
    const pace=g.m2_per_shift_hour===null?"площадь не подтверждена":g.m2_per_shift_hour+" м²/ч по сменам с подтверждённой площадью";
    paragraph(box,g.driver+" · смен: "+g.shifts+" · "+speed+" · "+pace);
  }
  for(const s of data.items){
    const row=document.createElement("details"),title=document.createElement("summary");
    title.textContent=s.driver+" · машина "+s.device+" · "+clock(s.start)+" — "+clock(s.finish)+" МСК";row.append(title);
    paragraph(row,"Первое и последнее движение по GPS: "+clock(s.first_movement)+" / "+clock(s.last_movement));
    paragraph(row,"Пробег: "+(s.km??"—")+" км · средняя скорость в движении: "+(s.moving_kmh??"—")+" км/ч");
    paragraph(row,"Движение: "+mins(s.moving_seconds)+" мин · стоянка: "+mins(s.stationary_seconds)+" мин · без измерений: "+mins(s.unknown_seconds)+" мин");
    paragraph(row,"Из времени движения в расчётные часы пик: "+mins(s.peak_moving_seconds)+" мин.");
    paragraph(row,"Подтверждено: "+(s.area_m2??"—")+" м² · производительность за час смены: "+(s.m2_per_shift_hour??"—")+" м²/ч");
    const sync=document.createElement("button");sync.textContent="Загрузить GPS за смену";row.append(sync);
    handle(sync,async()=>{const r=await operation("/shifts/"+s.id+"/sync","POST");await listShifts();el("status").textContent="Получено точек GPS: "+r.received;});
    box.append(row);
  }
}
handle(el("driver-load"),listShifts);
handle(el("driver-shift"),async()=>{
  const f=new FormData(el("driver-shift"));const saved=await operation("/shifts/"+shiftIdentity,"PUT",{driver:f.get("driver"),device:Number(f.get("device")),start:moscow(f.get("start")),finish:moscow(f.get("finish")),area:f.get("area")===""?null:Number(f.get("area"))});
  shiftIdentity=crypto.randomUUID();el("status").textContent="Смена сохранена.";
  if(saved.gps_configured){
    try{const r=await operation("/shifts/"+saved.id+"/sync","POST");el("status").textContent="Смена сохранена. Получено точек GPS: "+r.received;}
    catch(err){el("status").textContent="Смена сохранена. "+err.message;}
  }
  await listShifts();
});
const endpoints={};const routeMap=el("route-map");
function clearPath(){
  el("route-result").textContent="";
  routeMap.contentWindow.postMessage({type:"dispatch-route",points:[]},location.origin);
}
window.addEventListener("message",e=>{
  if(e.origin!==location.origin||e.source!==routeMap.contentWindow||e.data?.type!=="work-site")return;
  clearPath();const slot=el("route-point").value;endpoints[slot]=[Number(e.data.lat),Number(e.data.lon)];
  if(slot==="origin")el("route-point").value="destination";
  el("route-selection").textContent=["origin","destination"].map((k,i)=>(i?"Куда: ":"Откуда: ")+(endpoints[k]?.join(", ")||"выберите точку")).join(" · ");
});
el("driver-route").elements.depart.addEventListener("input",clearPath);
handle(el("driver-route"),async()=>{
  clearPath();
  if(!endpoints.origin||!endpoints.destination)throw Error("Выберите обе точки на карте.");
  const r=await operation("/route","POST",{...endpoints,depart:moscow(el("driver-route").elements.depart.value)});
  el("route-result").textContent=r.km+" км · около "+r.minutes+" мин · "+(r.peak?"час пик":"вне расчётного часа пик")+" · "+r.streets.join(" → ");
  routeMap.contentWindow.postMessage({type:"dispatch-route",points:r.points},location.origin);
});
async function loadTraffic(){
  const r=await operation("/traffic"),options=el("road-options");options.replaceChildren(...r.roads.map(n=>new Option(n,n)));
  const box=el("traffic-list");box.replaceChildren();paragraph(box,"Требуют подтверждения: "+r.movable_bridges.join(", "));
  for(const item of r.rules)paragraph(box,item.name+" · "+({open:"проезд подтверждён",slow:"затор",closed:"закрыто"})[item.mode]+" · "+clock(item.start)+" — "+clock(item.finish)+" МСК · "+item.note);
}
handle(el("traffic-load"),loadTraffic);
handle(el("traffic-rule"),async()=>{
  const f=Object.fromEntries(new FormData(el("traffic-rule")));
  await operation("/traffic","PUT",{...f,start:moscow(f.start),finish:moscow(f.finish)});clearPath();await loadTraffic();el("status").textContent="Правило сохранено. Маршрут можно пересчитать.";
});
