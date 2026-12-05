"use strict";
/* Привязка маршрутов к дорогам.

   В geography.js лежит геометрия всех дорог округа (21 тысяча линий OSM).
   Здесь строим две вещи:
     1) сеточный индекс отрезков — чтобы притянуть точку к ближайшей дороге;
     2) индекс вершин по дорогам — чтобы проложить путь между двумя точками
        по самим дорогам, а не напрямую через кварталы.

   Так машина едет по улице: между её точками вставляются промежуточные
   вершины дороги, поэтому линия повторяет изгибы проезжей части.

   Загружается ПОСЛЕ map.js: map.js раскрыл дельта-кодировку точек в
   абсолютные координаты зума 16, здесь читаем их как есть. */

const ROAD_CELL = 0.0025;          // ≈ 275 м по широте — ячейка сетки отрезков
const VERTEX_KEY = 5;              // 5 знаков ≈ 1,1 м — допуск совпадения вершин
const MAX_SNAP_M = 90;             // дальше этого точку к дороге не тянем

const roadGrid = new Map();        // ячейка -> отрезки
const ROAD_LINES = [];             // [ [lat,lon], ... ]
const VERTEX = new Map();          // "lat,lon" -> [{line, idx}]

function roadCellKey(lat, lon) {
  return Math.floor(lat / ROAD_CELL) + "," + Math.floor(lon / ROAD_CELL);
}
function vertexKey(lat, lon) {
  return lat.toFixed(VERTEX_KEY) + "," + lon.toFixed(VERTEX_KEY);
}

(function buildRoadIndex() {
  const geo = window.KOLOMNA_ATLAS;
  if (!geo || !Array.isArray(geo.roads)) return;

  for (const entry of geo.roads) {
    const points = entry[2];
    if (!points || points.length < 4) continue;

    const line = [];
    for (let i = 0; i < points.length; i += 2) {
      const ll = map.unproject(L.point(points[i], points[i + 1]), 16);
      line.push([ll.lat, ll.lng]);
    }
    const lineIndex = ROAD_LINES.push(line) - 1;

    for (let i = 0; i < line.length; i++) {
      const key = vertexKey(line[i][0], line[i][1]);
      let bucket = VERTEX.get(key);
      if (!bucket) { bucket = []; VERTEX.set(key, bucket); }
      bucket.push({ line: lineIndex, idx: i });
    }

    for (let i = 0; i + 1 < line.length; i++) {
      const seg = { aLat: line[i][0], aLon: line[i][1], bLat: line[i + 1][0], bLon: line[i + 1][1] };
      const minLat = Math.min(seg.aLat, seg.bLat), maxLat = Math.max(seg.aLat, seg.bLat);
      const minLon = Math.min(seg.aLon, seg.bLon), maxLon = Math.max(seg.aLon, seg.bLon);
      for (let la = minLat; la <= maxLat + ROAD_CELL; la += ROAD_CELL) {
        for (let lo = minLon; lo <= maxLon + ROAD_CELL; lo += ROAD_CELL) {
          const key = roadCellKey(la, lo);
          let bucket = roadGrid.get(key);
          if (!bucket) { bucket = []; roadGrid.set(key, bucket); }
          bucket.push(seg);
        }
      }
    }
  }
})();

/* Метры между двумя точками — плоская аппроксимация, для города достаточно. */
function metersBetween(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * 111320;
  const dLon = (lon2 - lon1) * 111320 * Math.cos(lat1 * Math.PI / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

/* Ближайшая точка на отрезке. */
function nearestOnSegment(lat, lon, seg) {
  const cos = Math.cos(lat * Math.PI / 180);
  const x = lon * 111320 * cos, y = lat * 111320;
  const ax = seg.aLon * 111320 * cos, ay = seg.aLat * 111320;
  const bx = seg.bLon * 111320 * cos, by = seg.bLat * 111320;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = ax + dx * t, py = ay + dy * t;
  return {
    lat: seg.aLat + (seg.bLat - seg.aLat) * t,
    lon: seg.aLon + (seg.bLon - seg.aLon) * t,
    dist: Math.sqrt((x - px) * (x - px) + (y - py) * (y - py))
  };
}

/* Точка на ближайшей дороге. */
function snapToRoad(lat, lon, maxDist) {
  const limit = maxDist === undefined ? MAX_SNAP_M : maxDist;
  let best = null;
  for (let ring = 0; ring <= 3 && !best; ring++) {
    for (let dLat = -ring; dLat <= ring; dLat++) {
      for (let dLon = -ring; dLon <= ring; dLon++) {
        if (ring > 0 && Math.abs(dLat) !== ring && Math.abs(dLon) !== ring) continue;
        const bucket = roadGrid.get(roadCellKey(lat + dLat * ROAD_CELL, lon + dLon * ROAD_CELL));
        if (!bucket) continue;
        for (const seg of bucket) {
          const hit = nearestOnSegment(lat, lon, seg);
          if (hit.dist <= limit && (!best || hit.dist < best.dist)) best = hit;
        }
      }
    }
  }
  if (best) return { lat: best.lat, lon: best.lon, snapped: true, dist: best.dist };
  return { lat: lat, lon: lon, snapped: false, dist: Infinity };
}

/* Вершины дорог рядом с точкой (в пределах нескольких метров). */
function verticesNear(lat, lon) {
  const found = [];
  for (const dLat of [0, -1, 1]) {
    for (const dLon of [0, -1, 1]) {
      const bucket = VERTEX.get(vertexKey(lat + dLat * 1e-5, lon + dLon * 1e-5));
      if (bucket) found.push(...bucket);
    }
  }
  return found;
}

/* Кусок линии между двумя вершинами одной дороги. */
function sliceLine(lineIndex, from, to) {
  const pts = ROAD_LINES[lineIndex];
  const step = from <= to ? 1 : -1;
  const out = [];
  for (let i = from + step; i !== to; i += step) out.push(pts[i]);
  return out;
}

/* Путь по дорогам между двумя точками: если обе лежат на одной дороге,
   берём её вершины между ними — линия повторяет изгибы улицы. Если точки на
   разных дорогах (перекрёсток), оставляем прямой стык: он и так короткий. */
function pathAlongRoads(a, b) {
  const A = verticesNear(a[0], a[1]);
  const B = verticesNear(b[0], b[1]);
  if (!A.length || !B.length) return [];

  let best = null;
  for (const va of A) {
    for (const vb of B) {
      if (va.line !== vb.line || va.idx === vb.idx) continue;
      const size = Math.abs(va.idx - vb.idx);
      if (size > 1200) continue;              // не тянем путь через полгорода
      if (!best || size < best.size) best = { va, vb, size };
    }
  }
  return best ? sliceLine(best.va.line, best.va.idx, best.vb.idx) : [];
}

/* Проецируем маршрут на дороги и вставляем промежуточные вершины:
   получается ломаная, которая идёт по проезжей части, а не по прямой. */
function snapRoute(points, maxDist) {
  const limit = maxDist === undefined ? 120 : maxDist;
  const snapped = [];
  for (const pair of points) {
    const lat = Array.isArray(pair) ? pair[0] : pair.lat;
    const lon = Array.isArray(pair) ? pair[1] : pair.lng;
    const hit = snapToRoad(lat, lon, limit);
    snapped.push([hit.lat, hit.lon]);
  }

  const out = [];
  for (let i = 0; i < snapped.length; i++) {
    const cur = snapped[i];
    if (out.length) {
      const prev = out[out.length - 1];
      const gap = metersBetween(prev[0], prev[1], cur[0], cur[1]);
      if (gap > 8 && gap < 2000) {
        const bridge = pathAlongRoads(prev, cur);
        for (const p of bridge) {
          if (metersBetween(out[out.length - 1][0], out[out.length - 1][1], p[0], p[1]) > 2) out.push(p);
        }
      }
    }
    if (!out.length || metersBetween(out[out.length - 1][0], out[out.length - 1][1], cur[0], cur[1]) > 2) {
      out.push(cur);
    }
  }
  if (out.length < 2) return points.map(p => Array.isArray(p) ? p.slice() : [p.lat, p.lng]);
  return out;
}
