"use strict";
/* «Моё место» и легенда карты.

   Человек стоит во дворе и не понимает, где он на схеме. Кнопка находит
   положение, ставит метку и называет ближайшую улицу. Легенда объясняет,
   что означают значки и метки — без неё карта читается как ребус. */

let hereMarker = null;

/* Ближайшая улица к точке: перебираем вершины дорог, берём ближайшую с именем. */
function nearestStreetName(lat, lon) {
  const geo = window.KOLOMNA_ATLAS;
  if (!geo || !Array.isArray(geo.roads)) return "";
  const target = map.project(L.latLng(lat, lon), 16);
  let best = null;
  for (const entry of geo.roads) {
    const name = entry[1], points = entry[2];
    if (!name || !points) continue;
    for (let i = 0; i < points.length; i += 2) {
      const dx = points[i] - target.x, dy = points[i + 1] - target.y;
      const d = dx * dx + dy * dy;
      if (!best || d < best.d) best = { d: d, name: name };
    }
  }
  return best && best.d < 700 * 700 ? best.name : "";
}

function pointLandmark(point){
  let nearby=null;
  for(const [name,lat,lon] of winterDetail.stops){
    const meters=point.distanceTo([lat,lon]);
    if(meters<=80 && (!nearby||meters<nearby.meters))nearby={name,meters};
  }
  if(nearby)return "У остановки «"+nearby.name+"»";
  const street=nearestStreetName(point.lat,point.lng);
  return street?"Рядом с улицей · "+street:"";
}

function setGeoNote(text) {
  const note = byId("street-info");
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

function locateMe() {
  const button = byId("geo");
  const reset = function () {
    if (button) { button.disabled = false; button.textContent = "Моё место"; }
  };
  if (!navigator.geolocation) {
    setGeoNote("Браузер не умеет определять положение. Найдите улицу по названию.");
    return;
  }
  if (button) { button.disabled = true; button.textContent = "Ищем…"; }

  navigator.geolocation.getCurrentPosition(
    function (position) {
      const lat = position.coords.latitude, lon = position.coords.longitude;
      if(!inDistrict(lat,lon)){setGeoNote("Вы за границей округа. Введите адрес.");reset();return;}
      if (hereMarker) hereMarker.remove();
      hereMarker = L.marker([lat, lon], {
        icon: L.divIcon({ className: "here-pin", html: "", iconSize: [18, 18], iconAnchor: [9, 9] }),
        title: "Вы здесь"
      }).addTo(map);
      map.setView([lat, lon], 16);
      const street = nearestStreetName(lat, lon);
      selectPlace({title:street||"Рядом со мной",kind:"Местоположение",lat,lon});
      const accuracy = Math.round(position.coords.accuracy || 0);
      setGeoNote((street
        ? "Вы здесь · ближайшая улица: " + street
        : "Вы здесь · улицу определить не удалось") + " · точность ±" + accuracy + " м");
      reset();
    },
    function (error) {
      const reasons = {
        1: "Доступ к геолокации закрыт. Разрешите его в настройках браузера.",
        2: "Положение недоступно. Проверьте связь и GPS.",
        3: "Не успели определить положение. Попробуйте ещё раз."
      };
      setGeoNote(reasons[error.code] || "Не удалось определить положение.");
      reset();
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
  );
  // если браузер молчит совсем, кнопка не должна остаться заблокированной
  setTimeout(reset, 14000);
}

const legendDialog = byId("legend");
if (byId("geo")) byId("geo").onclick = locateMe;
if (byId("legend-open")) byId("legend-open").onclick = function () { legendDialog.showModal(); };
if (byId("legend-close")) byId("legend-close").onclick = function () { legendDialog.close(); };
