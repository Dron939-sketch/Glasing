"use strict";
/* Поиск по улице.

   Главный вопрос жителя — не «где Коломна», а «когда уберут мою улицу».
   Строим индекс названий из геометрии дорог (те же данные, что рисует карта),
   чтобы искать по названию, подсвечивать улицу и показывать, чей маршрут
   проходит рядом.

   Индекс считается в координатах карты (пиксели зума 16) — так дешевле:
   пересчёт в широту/долготу делаем только для найденной улицы. */

const STREET_INDEX = new Map();
const streetHighlight = L.layerGroup().addTo(map);

function streetKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    // тип улицы и номер дома не помогают искать: «ул. Ленина, 24» = «ленина»
    .replace(/\b(улица|ул|переулок|пер|проспект|пр-т|проезд|шоссе|площадь|пл|бульвар|б-р|набережная|наб|тупик|микрорайон|мкр|дом|д)\b\.?/g, " ")
    .replace(/\d+[а-я]?(\s*\/\s*\d+)?/g, " ")
    .replace(/[.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

(function buildStreetIndex() {
  const geo = window.KOLOMNA_ATLAS;
  if (!geo || !Array.isArray(geo.roads)) return;
  for (const entry of geo.roads) {
    const name = entry[1];
    const points = entry[2];
    if (!name || !points || points.length < 4) continue;
    const key = streetKey(name);
    if (!key) continue;
    let item = STREET_INDEX.get(key);
    if (!item) {
      item = { name: name, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      STREET_INDEX.set(key, item);
    }
    // точки уже абсолютные: map.js раскрыл дельты при построении карты
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i], y = points[i + 1];
      if (x < item.minX) item.minX = x;
      if (x > item.maxX) item.maxX = x;
      if (y < item.minY) item.minY = y;
      if (y > item.maxY) item.maxY = y;
    }
  }
})();

/* Находим улицу: точное совпадение, затем начало, затем вхождение. */
function findStreet(query) {
  const q = streetKey(query);
  if (q.length < 2) return null;
  let startsWith = null, contains = null;
  for (const [key, item] of STREET_INDEX) {
    if (key === q) return item;
    if (!startsWith && key.startsWith(q)) startsWith = item;
    if (!contains && key.includes(q)) contains = item;
  }
  return startsWith || contains;
}

/* Рисуем найденную улицу поверх карты и показываем, что на ней сейчас. */
function showStreet(item, query) {
  streetHighlight.clearLayers();
  const found = [];
  for (const entry of (window.KOLOMNA_ATLAS.roads || [])) {
    if (!entry[1] || streetKey(entry[1]) !== streetKey(item.name)) continue;
    const points = entry[2], line = [];
    for (let i = 0; i < points.length; i += 2) {
      line.push(map.unproject(L.point(points[i], points[i + 1]), 16));
    }
    if (line.length > 1) {
      L.polyline(line, { color: "#0a7d5f", weight: 7, opacity: 0.85 }).addTo(streetHighlight);
      found.push(line);
    }
  }
  if (!found.length) return;

  const bounds = L.latLngBounds(found.flat());
  map.fitBounds(bounds, { padding: [30, 40], maxZoom: 17 });

  // Что здесь сейчас: ближайший маршрут смены. Считаем по всем точкам улицы,
  // а не по её центру — длинная улица может тянуться через весь город.
  let best = null;
  if (typeof shiftRoutes !== "undefined") {
    for (const route of shiftRoutes) {
      for (const p of route.points) {
        const point = L.latLng(p[0], p[1]);
        for (const line of found) {
          for (const streetPoint of line) {
            // грубая оценка на глаз: по градусам, для сравнения расстояний годится
            const dLat = streetPoint.lat - point.lat;
            const dLon = (streetPoint.lng - point.lng) * 0.57;
            const d = Math.sqrt(dLat * dLat + dLon * dLon) * 111320;
            if (!best || d < best.d) best = { d: d, route: route };
          }
        }
      }
    }
  }
  const note = byId("street-info");
  if (!note) return;
  note.hidden = false;
  const name = item.name;
  if (best && best.d < 600) {
    const kind = best.route.walk ? "Бригада ручной уборки" : "Снегоочиститель";
    note.textContent = name + " · рядом маршрут " + (best.route.walk ? "Б" : "К") + best.route.number + " (" + kind + ") · смена круглосуточная";
  } else {
    note.textContent = name + " · маршрут смены не проходит рядом. Сообщите о проблеме, если двор не убран.";
  }
  note.append(document.createElement("br"),button("Указать место на этой улице",()=>{
    volunteerPicking=false;
    editor(true);
    byId("report-address").value=name;
    byId("pick-hint").textContent="Укажите на карте место, где нужна уборка.";
  }));
}

/* Ищем и уточняем сообщение, если улицы нет в данных. */
function searchStreet(query) {
  const item = findStreet(query);
  const note = byId("street-info");
  if (!item) {
    if (note) {
      note.hidden = false;
      note.textContent = "Улицы «" + query + "» нет в данных OpenStreetMap округа. Проверьте название или отметьте место на карте.";
    }
    return false;
  }
  showStreet(item, query);
  return true;
}
