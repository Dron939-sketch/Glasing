"use strict";
if(!document.body.classList.contains("picking"))startShift();
function startShift(){
  const selector=byId("shift-unit"), panel=byId("shift-trip");
  const jobs=shiftRoutes.map((route,index)=>{
    const coords=route.points.map(p=>L.latLng(p)),distance=[0];
    for(let i=1;i<coords.length;i++)distance.push(distance[i-1]+coords[i-1].distanceTo(coords[i]));
    const name=(route.walk?"Бригада ":"КамАЗ ")+String(route.number).padStart(2,"0");
    selector.add(new Option(name+(route.walk?" · 3 человека":""),String(index)));
    const color=route.walk?"#934caa":"#007c74";
    const path=L.polyline(coords,{color,weight:3,opacity:.52,dashArray:route.walk?"4 5":null}).addTo(fleetPreview);
    const html=route.walk?"<span>👷</span>":'<img src="kamaz.svg" alt="">';
    const marker=L.marker(coords[0],{title:name,icon:L.divIcon({className:"shift-icon",html:html+"<b>"+(route.walk?"Б":"К")+route.number+"</b>",iconSize:[38,32],iconAnchor:[19,16]})}).addTo(fleetPreview);
    function choose(){selector.value=String(index);selectTrip();}
    path.on("click",choose);marker.on("click",choose);
    return {route,coords,distance,name,path,marker,speed:route.walk?.78:3.3};
  });
  const area=L.latLngBounds(jobs.flatMap(job=>job.coords));
  function tick(){
    const now=Date.now()/1000;
    for(const [i,job] of jobs.entries()){
      const {coords,distance,speed,route}=job,total=distance[distance.length-1];
      const phase=(now*speed+i*139)%(2*total),forward=phase<total;
      const traveled=forward?phase:2*total-phase;
      let j=1;while(j<distance.length-1 && distance[j]<traveled)j++;
      const fraction=(traveled-distance[j-1])/(distance[j]-distance[j-1]),a=coords[j-1],b=coords[j];
      const position=L.latLng(a.lat+(b.lat-a.lat)*fraction,a.lng+(b.lng-a.lng)*fraction);
      job.marker.setLatLng(position);
      if(selector.value===String(i)){
        const remaining=forward?total-traveled:traveled;
        panel.textContent=job.name+(route.walk?" · пешком, 3 лопаты":" · снегоочиститель")+
          "\nОткуда: "+(forward?route.start:route.end)+"\nКуда: "+(forward?route.end:route.start)+
          "\nСейчас: "+position.lat.toFixed(5)+", "+position.lng.toFixed(5)+
          "\nОсталось "+Math.round(remaining)+" м · около "+Math.ceil(remaining/speed/60)+" мин";
      }
    }
  }
  function selectTrip(){
    const chosen=selector.value;
    for(const [i,job] of jobs.entries()){
      const focus=chosen===String(i);
      job.path.setStyle({weight:focus?6:3,opacity:chosen===""?.52:focus?.95:.15});
      job.marker.setOpacity(chosen===""||focus?1:.44);
      if(focus){job.path.bringToFront();job.marker.setZIndexOffset(1000);}else job.marker.setZIndexOffset(0);
    }
    const bounds=chosen===""?area:jobs[Number(chosen)].path.getBounds();
    map.fitBounds(bounds,{padding:[40,55],maxZoom:17,animate:false});
    panel.textContent=chosen===""?"Выберите машину или бригаду, чтобы увидеть направление, положение и время до конца участка.":"";
    tick();
  }
  selector.onchange=selectTrip;selectTrip();setInterval(tick,2000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();});
  const mode=byId("weather-mode"),info=byId("weather-info"),load=byId("workload");
  let latest=null;
  function weather(){
    const samples={dry:[-8,0,0],snow:[-4,73,.12],heavy:[-7,75,.5]};
    const example=mode.value!=="auto";
    if(!example && (!latest || Math.abs(Date.now()-latest.time*1000)>7200000)){
      info.textContent="Текущая погода недоступна. Можно выбрать демонстрационный сценарий.";load.textContent="Расчётная загрузка по погоде недоступна.";return;
    }
    const [temp,code,snow]=example?samples[mode.value]:[latest.temperature_2m,latest.weather_code,latest.snowfall];
    const snowy=snow>0||[71,73,75,77,85,86].includes(code), icy=[56,57,66,67].includes(code);
    let condition=({0:"ясно",1:"преимущественно ясно",2:"переменная облачность",3:"пасмурно",45:"туман",48:"изморозь"})[code]||"осадки";
    if(snowy)condition=[75,86].includes(code)?"сильный снег":"снег";
    else if(icy)condition="переохлаждённые осадки";else if(code>=95)condition="гроза";else if(code>=51&&code<=57)condition="морось";else if(code>=61&&code<=82)condition="дождь";
    const pct=snowy?([75,86].includes(code)||snow>=.4?95:75):icy?80:temp<=0&&code>=51?60:35;
    info.textContent=(example?"Демопогода":"По модели Open-Meteo на "+new Date(latest.time*1000).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"})+" МСК")+" · "+temp+" °C · "+condition+" · "+(snowy?"идёт снег":"снега нет");
    load.textContent="Расчётная загрузка смены: "+pct+"% · "+(pct>=90?"пиковая":pct>=70?"повышенная":pct>=50?"средняя":"обычная");
  }
  async function updateWeather(){
    try{
      const res=await fetch("https://api.open-meteo.com/v1/forecast?latitude=55.09&longitude=38.77&current=temperature_2m,weather_code,snowfall&timeformat=unixtime",{signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error();
      const data=(await res.json()).current;
      if([data.time,data.temperature_2m,data.weather_code,data.snowfall].every(Number.isFinite))latest=data;
    }catch{/* Leave a recent estimate visible until it expires. */}
    weather();
  }
  mode.onchange=weather;updateWeather();setInterval(updateWeather,900000);
}
