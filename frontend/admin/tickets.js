"use strict";
let offset=0;
const states={new:"Новая",working:"В работе",closed:"Закрыта"};
const mailStates={none:"",pending:"Ожидает отправки",sending:"Отправляется",sent:"Письмо принято почтовым сервером",failed:"Письмо не отправлено"};
async function adminCall(path,options={}){
  const res=await fetch("/api/admin/tickets"+path,{...options,cache:"no-store",headers:{Authorization:"Bearer "+el("key").value,"Content-Type":"application/json"}});
  if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(typeof error.detail==="string"?error.detail:"Проверьте данные и соединение.");}
  return res.json();
}
function node(tag,text){const item=document.createElement(tag);item.textContent=text;return item;}
function asBase64(file){
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=()=>reject(Error("Ошибка чтения фото"));reader.readAsDataURL(file);});
}
function ticketCard(t){
  const card=document.createElement("article");card.className="entry";
  card.append(node("h3","№"+t.id+" · "+states[t.status]),node("p",[t.street,t.address].filter(Boolean).join(" · ")+" · "+t.created+" UTC"),node("p",t.text),node("p",t.email));
  card.append(node("p","Подтвердили проблему: "+t.confirmations+" · ожидают отправки писем подписчикам: "+t.outstanding));
  if(t.lat!=null && t.lon!=null)card.append(node("p","Координаты участка: "+t.lat.toFixed(5)+", "+t.lon.toFixed(5)));
  if(t.reply)card.append(node("p","Последний ответ: "+t.reply+(t.has_photo?" · фото приложено":"")),node("p",mailStates[t.mail]));
  const feedback=node("p","");
  if(t.outstanding || ["failed","pending","sending"].includes(t.mail)){
    const retry=node("button","Повторить отправку письма");card.append(retry);
    retry.onclick=async()=>{retry.disabled=true;try{await adminCall("/"+t.id+"/retry?version="+t.version,{method:"POST"});await inbox();}catch(err){feedback.textContent=err.message;}finally{retry.disabled=false;}};
  }
  const form=document.createElement("form"),state=document.createElement("select"),reply=document.createElement("textarea"),photo=document.createElement("input");
  state.append(new Option("В работе","working"),new Option("Закрыта","closed"));state.value=t.status==="closed"?"closed":"working";
  reply.required=true;reply.maxLength=3000;photo.type="file";photo.accept="image/jpeg,image/png,image/webp";
  const team=document.createElement("input"),due=document.createElement("input"),reason=document.createElement("input");
  team.maxLength=100;reason.maxLength=300;due.type="datetime-local";
  team.value=t.team||"";due.value=t.due||"";reason.value=t.reason||"";
  for(const [title,input] of [["Статус",state],["Бригада или служба (видно жителям)",team],["Срок уборки по Москве",due],["Публичный комментарий / причина переноса",reason],["Ответ жителю",reply],["Фотоотчёт к этому ответу (до 3 МБ)",photo]]){const label=node("label",title);label.append(input);form.append(label);}
  const send=node("button","Сохранить и отправить на email");form.append(send);
  form.onsubmit=async e=>{e.preventDefault();send.disabled=true;try{
    const file=photo.files[0];if(file && file.size>3*1024*1024)throw Error("Выберите файл до 3 МБ");
    await adminCall("/"+t.id,{method:"PUT",body:JSON.stringify({team:team.value,due:due.value,reason:reason.value,text:reply.value,status:state.value,photo:file?await asBase64(file):"",version:t.version})});
    await inbox();
  }catch(err){feedback.textContent=err.message;}finally{send.disabled=false;}};
  card.append(form,feedback);return card;
}
async function inbox(){
  try{
    const data=await adminCall("?offset="+offset);
    el("counts").textContent="Всего "+data.total+" · Новые "+data.counts.new+" · В работе "+data.counts.working+" · Закрытые "+data.counts.closed;
    el("tickets").replaceChildren(...data.items.map(ticketCard));el("prev").hidden=offset===0;el("next").hidden=offset+25>=data.total;
  }catch(err){el("tickets").replaceChildren();el("counts").textContent=err.message;}
}
el("load-tickets").onclick=()=>{offset=0;inbox();};el("prev").onclick=()=>{offset=Math.max(0,offset-25);inbox();};el("next").onclick=()=>{offset+=25;inbox();};
