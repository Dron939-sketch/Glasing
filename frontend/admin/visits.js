const visitsBox=el("visit-list");
let previewUrls=[];
async function visitAdmin(path,options={}){
  const response=await fetch("/api/admin/visits"+path,{cache:"no-store",...options,headers:{Authorization:"Bearer "+el("key").value,"Content-Type":"application/json"}});
  if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(typeof error.detail==="string"?error.detail:"Ошибка загрузки отчёта");}
  return response;
}
async function loadVisits(){
  const {items}=await (await visitAdmin("")).json();
  previewUrls.forEach(url=>URL.revokeObjectURL(url));previewUrls=[];
  visitsBox.replaceChildren();
  if(!items.length)visitsBox.textContent="Активных работ и отчётов на проверке нет.";
  for(const v of items){
    const section=document.createElement("article");section.className="entry";
    section.append(node("h3",v.site+" · "+v.name),node("p",v.state==="active"?"Уборка начата":"На проверке · "+v.area+" м²"),node("p",v.lat.toFixed(5)+", "+v.lon.toFixed(5)));
    visitsBox.append(section);if(v.state==="active")continue;
    const inspect=node("button","Посмотреть два снимка");section.append(inspect);
    inspect.onclick=async()=>{
      inspect.disabled=true;
      try{
        const photos=[];
        for(const [kind,title] of [["portrait","Волонтёр на участке"],["territory","Очищенная территория"]]){
          const url=URL.createObjectURL(await (await visitAdmin("/"+v.id+"/photo/"+kind)).blob());previewUrls.push(url);
          const img=new Image();img.src=url;img.alt=title;img.style.maxWidth="100%";photos.push(node("p",title),img);
        }
        section.append(...photos);
        const note=document.createElement("textarea");note.placeholder="Что исправить, если возвращаете отчёт";
        section.append(note);
        for(const [decision,title] of [["approved","Подтвердить площадь"],["revise","Вернуть на уточнение"]]){
          const action=node("button",title);section.append(action);
          action.onclick=async()=>{action.disabled=true;try{await visitAdmin("/"+v.id,{method:"PUT",body:JSON.stringify({decision,note:note.value})});await loadVisits();}catch(e){el("status").textContent=e.message;}finally{action.disabled=false;}};
        }
      }catch(e){inspect.disabled=false;el("status").textContent=e.message;}
    };
  }
}
el("visit-load").onclick=()=>loadVisits().catch(e=>el("status").textContent=e.message);
