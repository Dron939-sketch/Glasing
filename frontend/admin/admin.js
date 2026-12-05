"use strict";
const el=id=>document.getElementById(id);
let units=[],unitId=crypto.randomUUID(),workId=crypto.randomUUID();
function choices(id,rows,placeholder){
  el(id).replaceChildren(new Option(placeholder,""),...rows.map(r=>new Option(r.name,r.id)));
}
function teamVisibility(){
  const kind=el("type").value;
  el("team-label").hidden=!["kamaz","loader","tipper","brush","spreader"].includes(kind);
  const statuses={coordinator:{open:"Сбор открыт",closed:"Сбор закрыт"},snow_site:{queued:"Ожидает вывоза",loading:"Идёт погрузка",complete:"Подтверждаю: участок очищен"}};
  el("state-label").hidden=!statuses[kind];
  el("unit-state").replaceChildren(...Object.entries(statuses[kind]||{}).map(([key,label])=>new Option(label,key)));
}
function edit(){
  const item=units.find(r=>r.id===el("record").value);
  unitId=item?.id || crypto.randomUUID();
  for(const [id,field] of [["name","name"],["lat","lat"],["lon","lon"],["team","brigade"]])el(id).value=item?.[field]??"";
  el("type").value=item?.kind??"kamaz";el("type").disabled=Boolean(item);teamVisibility();
  if(item?.state)el("unit-state").value=item.state;
  el("unit-note").value=item?.note||"";
}
async function refresh(){
  const response=await fetch("/api/public/dispatch",{cache:"no-store"});
  if(!response.ok)throw Error();
  units=(await response.json()).items;
  choices("record",units,"Новая карточка");choices("team",units.filter(r=>r.kind==="brigade"),"Без бригады");
  choices("worker",units.filter(r=>r.kind==="volunteer"),"Выберите волонтёра");edit();
}
async function save(event,path,data,after){
  event.preventDefault();
  if(!el("key").value){el("status").textContent="Введите ключ диспетчера";return;}
  const submit=event.target.querySelector("button");submit.disabled=true;
  try{
    const response=await fetch("/api/admin/"+path,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:"Bearer "+el("key").value},body:JSON.stringify(data)});
    if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(typeof error.detail==="string"?error.detail:"Не удалось сохранить. Проверьте поля и подключение API.");}
    after();el("status").textContent="Сохранено. Данные доступны на карте.";
    try{await refresh();}catch{el("status").textContent+=" Обновите страницу для загрузки списка.";}
  }catch(error){el("status").textContent=error.message;}finally{submit.disabled=false;}
}
el("record").onchange=edit;el("type").onchange=teamVisibility;
el("unit").onsubmit=e=>save(e,"units/"+unitId,{kind:el("type").value,name:el("name").value,lat:Number(el("lat").value),lon:Number(el("lon").value),note:el("unit-note").value,state:el("unit-state").value||null,brigade:el("team-label").hidden?null:el("team").value||null},edit);
el("work").onsubmit=e=>save(e,"work/"+workId,{volunteer:el("worker").value,site:el("site").value,area:Number(el("area").value)},()=>{workId=crypto.randomUUID();el("work").reset();});
refresh().catch(()=>{el("status").textContent="Серверный реестр недоступен. Проверьте подключение API.";});
window.addEventListener("message",event=>{
  if(event.origin!==location.origin || event.source!==document.querySelector("#picker iframe").contentWindow || event.data?.type!=="work-site")return;
  el("lat").value=event.data.lat;el("lon").value=event.data.lon;el("picker").open=false;
});
