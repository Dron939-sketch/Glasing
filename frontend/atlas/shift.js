"use strict";
if(!document.body.classList.contains("picking"))startShift();
function startShift(){
  const selector=byId("shift-unit"), panel=byId("shift-trip");

  const startTime=Date.now()/1000;
  const special=[
    {kind:"tipper",name:"Самосвал",task:"вывоз снега",prefix:"С"},
    {kind:"spreader",name:"Пескоразбрасыватель",task:"обработка покрытия",prefix:"П"}
  ];
  const jobs=shiftRoutes.map((route,index)=>{
    // build_shift.py already exports the vertices of the road-network path.
    const coords=route.points.map(p=>L.latLng(p)),distance=[0];
    const projected=coords.map(p=>map.project(p,16));
    for(let i=1;i<coords.length;i++)distance.push(distance[i-1]+coords[i-1].distanceTo(coords[i]));
    const role=special[index];
    const name=role?role.name+" №"+route.number:(route.walk?"Бригада ":"КамАЗ ")+String(route.number).padStart(2,"0");

    const color=route.walk?"#934caa":"#007c74";
    const path=L.polyline(coords,{color,weight:3,opacity:.52,dashArray:route.walk?"4 5":null}).addTo(fleetPreview);
    const html=route.walk?crewPictures(false):'<img src="'+(role?.kind||"kamaz")+'-winter.webp" alt="">';
    const marker=L.marker(coords[0],{title:name,icon:L.divIcon({className:"shift-icon",html:html+"<b>"+(role?.prefix||(route.walk?"Б":"К"))+route.number+"</b>",iconSize:[54,42],iconAnchor:[27,26]})}).addTo(fleetPreview);
    function choose(){if(!visibleJobs.includes(jobs[index]))setTerritory(route.locality||"Коломна");selector.value=String(index);selectTrip();}
    path.on("click",choose);marker.on("click",choose);
    const platforms=L.layerGroup();
    if(route.walk)route.platforms.forEach((p,k)=>{
      L.circleMarker(p,{bubblingMouseEvents:false,radius:6,color:"#fff",weight:2,fillColor:"#007a70",fillOpacity:1})
        .on("click",()=>{if(!placing&&!volunteerPicking)selectPlace({title:k?route.end:route.start,kind:"Остановка",lat:p[0],lon:p[1]});}).bindTooltip(k?route.end:route.start,{permanent:true,direction:"top"}).addTo(platforms);
    });
    return {factor:1,clock:startTime,phase:startTime+index*139,role,route,coords,projected,distance,name,path,marker,platforms,speed:route.walk?5:3.3};
  });
  let territory="", visibleJobs=jobs;
  const areaSelector=byId("sites-area");
  for(const name of [...new Set(geo.places.map(place=>place[0]))].sort((a,b)=>a.localeCompare(b,"ru"))){
    areaSelector.add(new Option(name,name));
  }
  areaSelector.onchange=()=>{setTerritory(areaSelector.value);if(territory)locate(territory);else whole();};
  function showLocalSites(){
    const place=geo.places.find(p=>p[0]===territory),group=byId("scope-sites");
    group.hidden=!place;
    if(!place)return;
    const center=L.latLng(place[2],place[3]);
    const nearby=sites.filter(site=>center.distanceTo([site.lat,site.lon])<=3000);
    byId("scope-sites-title").textContent=siteOffline?"Реестр участков временно недоступен":
      siteCheckTime?"В радиусе 3 км от центра · участков "+nearby.length:"Проверяем реестр участков…";
    byId("scope-site-links").replaceChildren(...nearby.map(site=>{
      const li=document.createElement("li");
      li.append(button("№"+site.id+" · "+site.street+" · "+siteStatus[site.status],()=>openSite(site)));
      return li;
    }));
  }
  document.addEventListener("sites-refreshed",showLocalSites);
  function setTerritory(name, frame=false){
    territory=name;
    byId("shift-panel").dataset.cover=name==="Озёры"?"ozery":name&&name!=="Коломна"?"district":"kolomna";
    visibleJobs=jobs.filter(job=>!name||(job.route.locality||"Коломна")===name);
    selector.replaceChildren(new Option(name?"Все маршруты территории":"Все машины и бригады",""));
    for(const job of visibleJobs){
      const label=[job.name,job.route.locality,job.route.walk?"3 человека":""].filter(Boolean).join(" · ");
      selector.add(new Option(label,String(jobs.indexOf(job))));
    }
    const crews=visibleJobs.filter(job=>job.route.walk).length;
    byId("metric-crews").textContent=crews;
    byId("metric-machines").textContent=visibleJobs.length-crews;
    byId("metric-people").textContent=crews*3;
    byId("shift-heading").textContent=name?name+" сегодня":"Смена на карте";
    selector.disabled=!visibleJobs.length;
    byId("scope-routes").hidden=!name||!visibleJobs.length;
    for(const [id,value] of [["whole",""],["city","Коломна"],["ozery","Озёры"]]){
      byId(id).setAttribute("aria-pressed",String(name===value));
    }
    try{localStorage.setItem("kolomna.shift.territory",name);}catch{}
    areaSelector.value=name;
    const routeList=byId("sites-route-links");routeList.replaceChildren();
    byId("sites-routes").querySelector("summary").textContent="Расчётные маршруты смены · "+visibleJobs.length;
    if(!visibleJobs.length)routeList.textContent="Для этой территории маршруты пока не назначены.";
    for(const job of visibleJobs){
      const row=document.createElement("li");
      row.append(button(job.name+" · "+job.route.start+" — "+job.route.end,()=>{
        navigateSection("map");selector.value=String(jobs.indexOf(job));selectTrip();byId("map").scrollIntoView({block:"center"});
      }));
      routeList.append(row);
    }
    renderSitesBoard();
    byId("scope-sites").open=false;showLocalSites();
    selectTrip(frame);updateWeather();
  }
  window.selectShiftTerritory=setTerritory;
  byId("scope-routes").onclick=()=>{selector.value="";selectTrip();byId("map").scrollIntoView({block:"center"});};
  for(const [id,name] of [["whole",""],["city","Коломна"],["ozery","Озёры"]]){
    byId(id).addEventListener("click",()=>setTerritory(name));
  }
  function tick(){
    const now=Date.now()/1000;
    for(const [i,job] of jobs.entries()){
      const {coords,distance,route}=job,total=distance[distance.length-1],speed=job.speed*job.factor;
      const drive=total/speed, service=route.walk?6*60:0, half=drive+service;
      const phase=(job.phase+now-job.clock)%(2*half),forward=phase<half;
      const elapsed=phase%half,cleaning=elapsed>=drive;
      const progress=Math.min(total,elapsed*speed);
      const traveled=forward?progress:total-progress;
      let j=1;while(j<distance.length-1 && distance[j]<traveled)j++;
      const fraction=(traveled-distance[j-1])/(distance[j]-distance[j-1]),a=coords[j-1],b=coords[j];
      const position=L.latLng(a.lat+(b.lat-a.lat)*fraction,a.lng+(b.lng-a.lng)*fraction);
      job.state=cleaning?"cleaning":"working";job.progress=total?Math.min(100,Math.round(progress/total*100)):0;
      if(cleaning)job.marker.setLatLng(route.platforms[forward?1:0]);else job.marker.setLatLng(position);
      if(route.walk && job.cleaning!==cleaning){
        const icon=job.marker.options.icon;
        icon.options.html=crewPictures(cleaning)+'<b>Б'+route.number+'</b>';
        icon.options.iconSize=[cleaning?82:54,42];
        icon.options.iconAnchor=[cleaning?41:27,32];
        job.marker.setIcon(icon);job.cleaning=cleaning;
      }
      if(selector.value===String(i)){
        const remaining=forward?total-traveled:traveled;
        const from=forward?route.start:route.end, to=forward?route.end:route.start;
        const minutes=Math.ceil((cleaning?half-elapsed:remaining/speed)/60);
        byId("trip-label").textContent=job.name+(route.walk?" · 3 человека":"")+" · расчёт";
        byId("trip-main").textContent=cleaning?"Расчищает остановку «"+to+"»":(route.walk?"Едет к остановке «"+to+"»":"Следует к участку · "+to);
        byId("trip-time").textContent=cleaning?"До выезда — "+minutes+" мин": "Расчётное прибытие — через "+minutes+" мин · "+Math.round(remaining)+" м";
        const point=job.marker.getLatLng(),clock=new Date(now*1000).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"});
        byId("trip-data").textContent=from+" → "+to+"\n"+(cleaning?"Следующая остановка · "+from:
          (job.role?.task||(route.walk?"Переезд на Газели":"Механизированная уборка"))+" · "+job.progress+"% пути")+
          "\nРасчётное положение в "+clock+" МСК · "+point.lat.toFixed(5)+", "+point.lng.toFixed(5);

      }
    }
    const crews=visibleJobs.filter(job=>job.route.walk).length;
    const cleaning=visibleJobs.filter(job=>job.cleaning).length;
    const onSite=cleaning*3,travelling=(crews-cleaning)*3;
    const work=onSite===3?"3 человека расчищают":onSite+" рабочих расчищают";
    const travel=travelling===3?"трое едут":travelling+" рабочих едут";
    const activity=!visibleJobs.length?"Для этой территории расчётные маршруты пока не назначены.":!crews?"На территории запланирована механизированная уборка.":onSite&&travelling?work+" остановки, ещё "+travel+" на следующий участок.":
      onSite?"Все бригады сейчас расчищают остановки.":"Все бригады сейчас в пути к остановкам.";
    if(byId("shift-count").textContent!==activity)byId("shift-count").textContent=activity;

  }
  function selectTrip(frame=true){
    const chosen=selector.value;
    for(const [i,job] of jobs.entries()){
      const focus=chosen===String(i);
      if(focus && job.route.walk)fleetPreview.addLayer(job.platforms);else fleetPreview.removeLayer(job.platforms);
      job.path.setStyle({weight:focus?6:3,opacity:chosen===""?.24:focus?.95:.12});
      job.marker.setOpacity(chosen===""||focus?1:.44);
      if(focus){job.path.bringToFront();job.marker.setZIndexOffset(1000);}else job.marker.setZIndexOffset(0);
    }
    if(frame && visibleJobs.length){
      const bounds=chosen===""?L.latLngBounds(visibleJobs.flatMap(job=>job.coords)):jobs[Number(chosen)].path.getBounds();
      map.fitBounds(bounds,{padding:[40,55],maxZoom:17,animate:false});
    }
    clusterOverview();
    panel.hidden=!visibleJobs.length;
    byId("trip-label").textContent="";
    byId("trip-main").textContent=chosen===""?"Выберите машину или бригаду":"";
    byId("trip-time").textContent="";
    byId("trip-details").hidden=chosen==="";
    byId("trip-details").open=false;
    byId("trip-data").textContent="";
    const scene=byId("crew-scene"),showScene=chosen!==""&&jobs[Number(chosen)].route.walk;
    const caption=byId("crew-caption");
    if(showScene){
      const route=jobs[Number(chosen)].route;
      const src=route.number===1?"crew-stop.webp":"crew-scene-"+route.number+".webp";
      if(scene.getAttribute("src")!==src)scene.src=src;
      scene.alt="Зимняя иллюстрация к маршруту бригады "+route.number;
      caption.textContent="Иллюстрация · бригада "+route.number+" · "+route.start+" — "+route.end;
    }
    scene.hidden=!showScene;caption.hidden=!showScene;
    tick();
  }
  // Predict visits on the same out-and-back clock that drives the map markers.
  window.nextShiftVisit=function(lat,lon,stopOnly=false,now=Date.now()/1000){
    const place=L.latLng(lat,lon),point=map.project(place,16);
    let earliest=null;
    for(const job of jobs){
      if(job.role || (stopOnly&&!job.route.walk))continue;
      const speed=job.speed*job.factor, total=job.distance.at(-1),drive=total/speed;
      const dwell=job.route.walk?360:0,half=drive+dwell,cycle=2*half;
      if(!(drive>0))continue;
      const phase=(job.phase+now-job.clock)%cycle;
      function consider(arrival,meters){
        const since=(phase-arrival+cycle)%cycle;
        const active=dwell>0&&since<dwell;
        const wait=active?0:(arrival-phase+cycle)%cycle;
        if(!earliest||wait<earliest.wait)earliest={wait,active,meters:Math.round(meters),name:job.name,at:(now+wait)*1000};
      }
      if(job.route.walk){
        job.route.platforms.forEach((platform,index)=>{
          const meters=place.distanceTo(platform);
          if(meters<=15)consider(index===1?drive:half+drive,meters);
        });
      }else{
        let closest=Infinity,along=0;
        for(let i=1;i<job.projected.length;i++){
          const a=job.projected[i-1],b=job.projected[i],length=a.distanceTo(b);
          if(!length)continue;
          const hit=L.LineUtil.closestPointOnSegment(point,a,b),gap=point.distanceTo(hit);
          if(gap>=closest)continue;
          closest=gap;
          along=job.distance[i-1]+a.distanceTo(hit)/length*(job.distance[i]-job.distance[i-1]);
        }
        const meters=closest*40075016.686*Math.cos(lat*Math.PI/180)/(256*2**16);
        if(meters<=15){consider(along/speed,meters);consider(half+(total-along)/speed,meters);}
      }
    }
    return earliest;
  };
  const clusters=L.layerGroup().addTo(map),hiddenMarkers=new Set();
  let clusterKey="";
  function clearOverview(){
    clusters.clearLayers();
    for(const m of hiddenMarkers){const el=m.getElement();if(el)el.style.visibility="";}
    hiddenMarkers.clear();
  }
  function clusterOverview(){
    if(map.getZoom()>13||selector.value!==""){
      if(clusterKey){clearOverview();clusterKey="";}
      return;
    }
    const groups=[];
    for(const layer of [fleetPreview,publicFleet,publicBrigades,publicVolunteers]){
      if(!map.hasLayer(layer))continue;
      layer.eachLayer(m=>{
        if(!(m instanceof L.Marker)||!m.getElement())return;
        const xy=map.latLngToLayerPoint(m.getLatLng());
        const group=groups.find(g=>g.xy.distanceTo(xy)<48);
        if(group)group.markers.push(m);else groups.push({xy,markers:[m]});
      });
    }
    const multi=groups.filter(group=>group.markers.length>1);
    const key=multi.map(g=>g.markers.map(m=>L.stamp(m)).join(",")).join("|");
    if(key===clusterKey){
      clusters.getLayers().forEach((marker,i)=>marker.setLatLng(L.latLngBounds(multi[i].markers.map(m=>m.getLatLng())).getCenter()));
      return;
    }
    clearOverview();clusterKey=key;
    for(const group of multi){
      for(const m of group.markers){m.getElement().style.visibility="hidden";hiddenMarkers.add(m);}
      const pos=L.latLngBounds(group.markers.map(m=>m.getLatLng())).getCenter();
      L.marker(pos,{title:"Приблизить объекты: "+group.markers.length,icon:L.divIcon({
        className:"shift-cluster",html:String(group.markers.length),iconSize:[34,34],iconAnchor:[17,17]
      })}).addTo(clusters).on("click",()=>map.setView(pos,14));
    }
  }
  map.on("zoomend",clusterOverview);
  selector.onchange=()=>selectTrip();
  let saved="";try{saved=localStorage.getItem("kolomna.shift.territory")||"";}catch{}
  if(saved&&!geo.places.some(p=>p[0]===saved))saved="";
  const info=byId("weather-info"),load=byId("load-value");
  let latest=null;
  function setWeatherSpeed(nextFactor){
    {
      const now=Date.now()/1000;
      for(const job of jobs){
        if((job.route.locality||"Коломна")!==(territory||"Коломна")||job.factor===nextFactor)continue;
        const distance=job.distance.at(-1),oldDrive=distance/(job.speed*job.factor),newDrive=distance/(job.speed*nextFactor);
        const service=job.route.walk?360:0,half=oldDrive+service,phase=(job.phase+now-job.clock)%(2*half);
        const elapsed=phase%half;
        job.phase=(phase>=half?newDrive+service:0)+(elapsed<oldDrive?elapsed*newDrive/oldDrive:newDrive+elapsed-oldDrive);
        job.clock=now;job.factor=nextFactor;
      }
      tick();
    }
  }
  function weather(){
    if(!latest || Math.abs(Date.now()-latest.time*1000)>7200000){
      setWeatherSpeed(1);
      byId("weather-icon").src="weather-unknown.webp";byId("shift-mode").textContent="Статус — уточняется";byId("shift-mode").className="shift-mode";
      info.textContent="Свежие данные о погоде пока недоступны.";byId("weather-temp").textContent="";byId("load-track").hidden=true;load.textContent="Нет данных";return;
    }
    const [temp,code,snow]=[latest.temperature_2m,latest.weather_code,latest.snowfall];
    const snowy=snow>0||[71,73,75,77,85,86].includes(code), icy=[56,57,66,67].includes(code);
    let condition=({0:"ясно",1:"преимущественно ясно",2:"переменная облачность",3:"пасмурно",45:"туман",48:"изморозь"})[code]||"осадки";
    if(snowy)condition=[75,86].includes(code)?"сильный снег":"снег";
    else if(icy)condition="переохлаждённые осадки";else if(code>=95)condition="гроза";else if(code>=51&&code<=57)condition="морось";else if(code>=61&&code<=82)condition="дождь";
    const place=geo.places.find(p=>p[0]===(territory||"Коломна"));
    const night=kolomnaNight(Date.now(),place[2],place[3]);
    let symbol="cloud";
    if(icy)symbol="ice";
    else if(snowy)symbol=[75,86].includes(code)||snow>=0.4?"heavy":"snow";
    else if(code===0)symbol=night?"moon":"sun";
    else if(code===1||code===2)symbol=night?"moon-cloud":"dry";
    else if(code===45||code===48)symbol="fog";
    else if(code>=95)symbol="storm";
    else if(code>=51&&code<=82)symbol="rain";
    byId("weather-icon").src="weather-"+symbol+".webp";
    const pct=snowy?([75,86].includes(code)||snow>=.4?95:75):icy?80:temp<=0&&code>=51?60:35;
    const modeBadge=byId("shift-mode");
    if(modeBadge){
      modeBadge.textContent=snowy
        ?"Статус — расчётный режим при снегопаде · приоритет остановкам и подходам"
        :(icy?"Статус — расчётный режим при гололёде · обработка покрытия":"Статус — плановый режим уборки");
      modeBadge.className="shift-mode "+(snowy?"emergency":"standard");
    }
    setWeatherSpeed(snowy?0.75:1);
    // Не перегружаем: показываем температуру, состояние и наличие снега.
    // Источник и время замера человеку не нужны — они только мешают.
    byId("weather-temp").textContent=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:1}).format(temp)+" °C";
    const observed=new Date(latest.time*1000).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"});
    info.textContent=condition+" · "+(snowy?"идёт снег":"без снегопада")+" · "+observed+" МСК";
    byId("load-track").hidden=false;byId("load-track").style.setProperty("--load",pct+"%");
    byId("load-track").classList.toggle("high",pct>=70);
    load.textContent=pct+"% · "+(pct>=90?"пиковая":pct>=70?"повышенная":pct>=50?"средняя":"обычная");
  }
  const weatherCache=new Map();
  let activeRequest=null,requestLocation="";
  async function updateWeather(){
    const name=territory||"Коломна",place=geo.places.find(p=>p[0]===name);
    if(!place)return;
    const cached=weatherCache.get(name);
    byId("weather-location").textContent=name==="Озёры"?"Погода в Озёрах":name==="Коломна"?"Погода в Коломне":"Погода · "+name;
    if(activeRequest && requestLocation===name)return;
    activeRequest?.abort();activeRequest=null;
    requestLocation=name;latest=cached?.data||null;weather();
    if(cached && Date.now()-cached.received<900000)return;
    if(!latest)info.textContent="Запрашиваем погоду…";
    const controller=new AbortController();activeRequest=controller;
    const timeout=setTimeout(()=>controller.abort(),8000);
    try{
      const url=new URL("https://api.open-meteo.com/v1/forecast");
      url.search=new URLSearchParams({latitude:place[2],longitude:place[3],current:"temperature_2m,weather_code,snowfall",timeformat:"unixtime"});
      const res=await fetch(url,{signal:controller.signal});
      if(!res.ok)throw Error();
      const data=(await res.json()).current;
      if(controller===activeRequest && [data.time,data.temperature_2m,data.weather_code,data.snowfall].every(Number.isFinite)){
        latest=data;weatherCache.set(name,{data,received:Date.now()});
      }
    }catch{/* Keep only observations belonging to the selected location. */}
    finally{clearTimeout(timeout);if(controller===activeRequest){activeRequest=null;weather();}}
  }
  setTerritory(saved,!saved);if(saved)locate(saved);setInterval(()=>{if(!document.hidden){tick();clusterOverview();}},2000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();});
  setInterval(updateWeather,900000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)updateWeather();});
}
