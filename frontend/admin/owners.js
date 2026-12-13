"use strict";
/* Своя техника жителей: заявки, звонок владельцу, подключение к карте. */
const ownersBox=el("owner-list");
async function ownerAdmin(path,options={}){
  const response=await fetch("/api/admin/owners"+path,{cache:"no-store",...options,headers:{Authorization:"Bearer "+el("key").value,"Content-Type":"application/json"}});
  if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(typeof error.detail==="string"?error.detail:"Ошибка загрузки заявок");}
  return response.json();
}
const OWNER_STATES={pending:"Новая заявка",approved:"Подключена",paused:"На паузе"};
async function loadOwnerRequests(){
  const {items}=await ownerAdmin("");
  ownersBox.replaceChildren();
  if(!items.length){ownersBox.textContent="Заявок на подключение техники нет.";return;}
  for(const o of items){
    const card=document.createElement("article");card.className="entry";
    const phone=document.createElement("a");phone.href="tel:"+o.phone.replace(/[^0-9+]/g,"");phone.textContent=o.phone;
    const call=node("p","Телефон: ");call.append(phone);
    card.append(
      node("h3",o.kind_title+" · «"+o.name+"»"),
      node("p",(OWNER_STATES[o.state]||o.state)+(o.state==="approved"?(o.online?" · на линии":" · не на линии"):"")),
      node("p","Техника: "+o.machine),node("p","Где готов помогать: "+o.area),call);
    if(o.tracker)card.append(node("p","GPS-трекер: "+o.tracker+" — заведите его в Traccar"));
    if(o.online&&o.lat!=null)card.append(node("p","Последняя отметка: "+o.lat.toFixed(5)+", "+o.lon.toFixed(5)));
    if(o.note)card.append(node("p","Заметка владельцу: "+o.note));
    const note=document.createElement("textarea");note.maxLength=300;note.placeholder="Сообщение владельцу: участок, условия или причина отказа";
    card.append(note);
    const actions=[["approved","Подключить"],["paused","Пауза"],["rejected","Отказать"]].filter(([d])=>d!==o.state);
    for(const [decision,title] of actions){
      const b=node("button",title);card.append(b);
      b.onclick=async()=>{b.disabled=true;
        try{await ownerAdmin("/"+o.id,{method:"PUT",body:JSON.stringify({decision,note:note.value})});await loadOwnerRequests();}
        catch(e){el("status").textContent=e.message;}finally{b.disabled=false;}};
    }
    ownersBox.append(card);
  }
}
el("owner-load").onclick=()=>loadOwnerRequests().catch(e=>el("status").textContent=e.message);
