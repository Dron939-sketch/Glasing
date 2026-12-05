/* Уборка рядом — публичная карта.
 * Работает в двух режимах:
 *   demo — данные встроены ниже, Treccar не нужен;
 *   live — данные из /api/public/map (backend + Traccar).
 */
(function () {
  'use strict';

  // ---------- константы ----------
  var KOLOMNA = [55.0794, 38.7783];
  var API = '/api/public';

  // ---------- демо-данные ----------
  // Улицы, план и техника. В live-режиме это приходит с сервера.
  var DEMO = {
    mode: 'demo',
    city: 'Коломна',
    vehicles: [
      { id: 'v1', kind: 'snowplow', name: 'Снегоуборщик №3', lat: 55.0812, lon: 38.7801, heading: 240, speed: 12, status: 'working', brigade: 3 },
      { id: 'v2', kind: 'loader',   name: 'Погрузчик №7',   lat: 55.0771, lon: 38.7745, heading: 80,  speed: 4,  status: 'loading', brigade: 4 },
      { id: 'v3', kind: 'snowplow', name: 'Снегоуборщик №12', lat: 55.0833, lon: 38.7855, heading: 15, speed: 9,  status: 'working', brigade: 1 }
    ],
    streets: [
      {
        id: 'st1', name: 'ул. Ленина', district: 'Центр',
        coords: [[55.0808, 38.7790], [55.0812, 38.7815]],
        plan: { date: '2026-12-05', from: '10:00', to: '12:00', brigade: 3, status: 'in_progress' },
        history: [
          { date: '2026-12-04', time: '07:20', brigade: '№3', done: true },
          { date: '2026-12-02', time: '06:50', brigade: '№5', done: true },
          { date: '2026-11-30', time: '19:10', brigade: '№2', done: false, note: 'перенесено' }
        ]
      },
      {
        id: 'st2', name: 'ул. Гагарина', district: 'Центр',
        coords: [[55.0790, 38.7755], [55.0801, 38.7767]],
        plan: { date: '2026-12-05', from: '13:00', to: '15:00', brigade: 1, status: 'planned' },
        history: [
          { date: '2026-12-03', time: '16:40', brigade: '№1', done: true }
        ]
      },
      {
        id: 'st3', name: 'ул. Октябрьской Революции', district: 'Заречье',
        coords: [[55.0760, 38.7700], [55.0778, 38.7722]],
        plan: { date: '2026-12-05', from: '08:00', to: '09:30', brigade: 4, status: 'planned' },
        history: [
          { date: '2026-12-03', time: '08:15', brigade: '№4', done: true },
          { date: '2026-12-01', time: '07:05', brigade: '№4', done: true }
        ]
      }
    ],
    brigades: { total: 5, busy: 4 }
  };

  // ---------- состояние ----------
  var map = null;
  var layers = { vehicles: null, plan: null };
  var markers = {};
  var data = null;
  var selectedStreet = null;
  var motionTimer = null;

  // ---------- утилиты ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function vehicleIcon(v) {
    var glyph = v.kind === 'loader' ? '🏗' : '🚜';
    return L.divIcon({
      className: '',
      html: '<div class="veh veh-' + esc(v.status) + '" data-id="' + esc(v.id) + '">' + glyph + '</div>',
      iconSize: [44, 44], iconAnchor: [22, 22]
    });
  }

  // ---------- карта ----------
  // Мульти-подложка: спутник и схема переключаются, не теряя маркеры.
  // Спутник получает «зимний» фильтр — он летний, а нужен снежный город.
  function initMap() {
    map = L.map('map', { zoomControl: true, attributionControl: false }).setView(KOLOMNA, 14);

    var satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, className: 'winter-tiles' }
    );
    var scheme = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { maxZoom: 19 }
    );
    var labels = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
      { maxZoom: 19, opacity: 0.9 }
    );

    satellite.addTo(map);
    labels.addTo(map);

    L.control.layers(
      { 'Спутник (зима)': satellite, 'Схема': scheme },
      { 'Подписи улиц': labels },
      { position: 'topright', collapsed: false }
    ).addTo(map);

    layers.vehicles = L.layerGroup().addTo(map);
    layers.plan = L.layerGroup().addTo(map);
  }

  function draw(data) {
    layers.vehicles.clearLayers();
    layers.plan.clearLayers();
    markers = {};

    // план уборки — линия улицы
    data.streets.forEach(function (st) {
      var status = st.plan ? st.plan.status : 'none';
      var color = status === 'in_progress' ? '#0a7d5f' : status === 'planned' ? '#3a86ff' : '#98a7b5';
      var line = L.polyline(st.coords, { color: color, weight: 8, opacity: 0.75, lineCap: 'round' });
      line.on('click', function () { selectStreet(st); });
      line.bindTooltip(st.name, { sticky: true });
      line.addTo(layers.plan);
      st._layer = line;
    });

    // техника + след: за машиной тянется полоса «здесь убрано».
    // В live-режиме точки приходят из Traccar, в демо — двигаются сами.
    data.vehicles.forEach(function (v) {
      var m = L.marker([v.lat, v.lon], { icon: vehicleIcon(v) });
      m.bindTooltip(v.name + ' · ' + (v.status === 'working' ? 'на маршруте' : 'погрузка'), { direction: 'top' });
      m.addTo(layers.vehicles);
      markers[v.id] = m;
      v._trail = v._trail || [[v.lat, v.lon]];
      v._line = L.polyline(v._trail, {
        color: '#0a7d5f', weight: 5, opacity: 0.45, lineCap: 'round'
      }).addTo(layers.vehicles);
    });

    // бригады: сколько занято и какой процент парка на линии
    if (data.brigades) {
      $('brigades').hidden = false;
      $('brigRow').innerHTML = '';
      for (var i = 0; i < data.brigades.total; i++) {
        var d = document.createElement('div');
        d.className = 'brig' + (i >= data.brigades.busy ? ' free' : '');
        $('brigRow').appendChild(d);
      }
      $('brigText').textContent = 'Заняты ' + data.brigades.busy + ' из ' + data.brigades.total + ' бригад';
    }

    // пропущенные дворы: план был, факта нет — красная точка «!».
    // Это не жалоба, а факт: обещали и не пришли.
    (data.streets || []).forEach(function (st) {
      if (!st.plan) return;
      var hit = (st.history || []).find(function (h) { return h.date === st.plan.date && !h.done; });
      if (hit) {
        L.marker(st.coords[0], {
          icon: L.divIcon({
            className: '',
            html: '<div class="missed-pin">!</div>',
            iconSize: [26, 26], iconAnchor: [13, 13]
          })
        }).bindTooltip('Пропущено: ' + st.name, { direction: 'top' }).addTo(layers.plan);
      }
    });
  }

  // ---------- движение (демо) ----------
  // Каждые 2 секунды машина сдвигается по маршруту, хвост растёт.
  // В live-режиме это заменяется данными Traccar: интервал просто не нужен.
  var MOVE_MS = 2000;
  function startMotion() {
    if (motionTimer) clearInterval(motionTimer);
    motionTimer = setInterval(function () {
      if (!data || data.mode !== 'demo') return;
      data.vehicles.forEach(function (v) {
        var st = (data.streets || []).find(function (s) { return s.plan && s.plan.brigade === v.brigade; });
        var pts = st ? st.coords : [[v.lat, v.lon], [v.lat + 0.001, v.lon + 0.001]];
        var target = pts[Math.floor(Math.random() * pts.length)];
        v.lat += (target[0] - v.lat) * 0.30;
        v.lon += (target[1] - v.lon) * 0.30;
        v.heading = Math.atan2(target[1] - v.lon, target[0] - v.lat) * 180 / Math.PI;
        if (markers[v.id]) markers[v.id].setLatLng([v.lat, v.lon]);
        v._trail.push([v.lat, v.lon]);
        if (v._trail.length > 24) v._trail.shift();
        if (v._line) v._line.setLatLngs(v._trail);
      });
    }, MOVE_MS);
  }

  // ---------- карточка улицы ----------
  function selectStreet(st) {
    selectedStreet = st;
    if (st._layer) { st._layer.bringToFront(); }
    $('sheetEmpty').hidden = true;
    $('sheetBody').hidden = false;
    $('streetTitle').textContent = st.name;
    $('streetDesc').textContent = 'Район: ' + (st.district || '—');

    if (st.plan) {
      $('planBox').hidden = false;
      var s = st.plan.status === 'in_progress' ? 'сейчас идёт' : st.plan.status === 'planned' ? 'в плане' : st.plan.status;
      $('planText').textContent = s + ' · ' + st.plan.from + '–' + st.plan.to;
    } else {
      $('planBox').hidden = true;
    }

    var hist = st.history || [];

    // План против факта: обещали и не сделали — это видно, а не забыто.
    // Ищем в истории запись за дату плана; если её нет — план ещё не наступил.
    var planDate = st.plan ? st.plan.date : null;
    var factToday = planDate ? hist.find(function (h) { return h.date === planDate; }) : null;
    if ($('factBox')) {
      if (st.plan && factToday) {
        $('factBox').hidden = false;
        $('factText').textContent = factToday.done
          ? 'Убрано ' + factToday.time + ', бригада ' + factToday.brigade + ' — по плану'
          : 'Пропущено: ' + (factToday.note || 'не убрано') + ' — обещали ' + st.plan.from + '–' + st.plan.to;
        $('factText').className = factToday.done ? 'fact-ok' : 'fact-bad';
      } else if (st.plan && !factToday) {
        // факта ещё нет — честно говорим, чего ждём, а не молчим
        $('factBox').hidden = false;
        $('factText').textContent = st.plan.status === 'in_progress'
          ? 'Идёт сейчас: ' + st.plan.from + '–' + st.plan.to + ', бригада ' + st.plan.brigade
          : 'В плане на ' + st.plan.from + '–' + st.plan.to + ', бригада ' + st.plan.brigade;
        $('factText').className = 'fact-wait';
      } else {
        $('factBox').hidden = true;
      }
    }

    $('history').hidden = hist.length === 0;
    $('thanksBtn').hidden = hist.length === 0;
    if (hist.length && hist[0].done) {
      $('thanksBtn').hidden = false;
      $('thanksBtn').classList.toggle('done', !!thanked[st.name]);
      $('thanksBtn').textContent = thanked[st.name] ? 'Спасибо сказано' : 'Спасибо бригаде';
    }
    $('historyList').innerHTML = hist.map(function (h) {
      return '<li' + (h.done ? '' : ' class="missed"') + '>' +
        '<span class="h-date">' + esc(h.date) + ' · ' + esc(h.time) + '</span>' +
        '<span class="h-team">бригада ' + esc(h.brigade) + '</span>' +
        (h.done ? '<span class="h-ok">убрано</span>' : '<span class="h-no">' + esc(h.note || 'не убрано') + '</span>') +
        '</li>';
    }).join('');
  }

  // ---------- жалоба ----------
  function openReport() {
    $('reportModal').hidden = false;
    $('reportText').focus();
  }
  function closeReport() {
    $('reportModal').hidden = true;
    $('reportText').value = '';
  }
  function sendReport() {
    var text = $('reportText').value.trim();
    if (!text) { alert('Опишите проблему'); return; }
    var payload = {
      street: selectedStreet ? selectedStreet.name : null,
      text: text,
      lat: selectedStreet ? selectedStreet.coords[0][0] : null,
      lon: selectedStreet ? selectedStreet.coords[0][1] : null
    };
    if (data.mode === 'demo') {
      alert('Демо: жалоба отправлена, номер 24');
      closeReport();
      return;
    }
    fetch(API + '/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); })
      .then(function (resp) { alert('Жалоба принята, номер ' + (resp.id || '—')); closeReport(); })
      .catch(function () { alert('Не удалось отправить. Попробуйте позже.'); });
  }

  // ---------- загрузка ----------
  function load() {
    if (new URLSearchParams(location.search).get('mode') === 'demo') {
      boot(DEMO);
      return;
    }
    fetch(API + '/map')
      .then(function (r) { if (!r.ok) throw new Error('api'); return r.json(); })
      .then(function (d) { boot(d); })
      .catch(function () { boot(DEMO); });
  }

  function boot(d) {
    data = d;
    $('cityName').textContent = d.city || 'Коломна';
    $('modeBadge').textContent = d.mode === 'live' ? 'Онлайн' : 'Демо';
    draw(d);
    startMotion();
    // тревога по морозу: показываем предупреждение, если мороз крепкий
    if ($('frostAlert')) {
      $('frostAlert').hidden = !(d.weather && d.weather.temp <= -25);
      if (d.weather && d.weather.temp <= -25) {
        $('frostAlert').textContent = 'Мороз ' + d.weather.temp + '°C: где посыпали, где нет — на карте другим цветом.';
      }
    }
  }

  // ---------- адрес: «когда уберут мой двор» ----------
  function findAddress() {
    var q = ($('findAddr').value || '').trim().toLowerCase().replace('ё', 'е');
    if (!q) return;
    var found = (data.streets || []).find(function (s) {
      return s.name.toLowerCase().replace('ё', 'е').indexOf(q) !== -1;
    });
    if (!found) {
      alert('Такой улицы нет в плане. Проверьте название или сообщите о проблеме.');
      return;
    }
    map.setView(found.coords[0], 16);
    selectStreet(found);
  }

  // ---------- спасибо бригаде ----------
  var thanked = {};
  function toggleThanks() {
    if (!selectedStreet) return;
    var key = selectedStreet.name;
    thanked[key] = !thanked[key];
    var btn = $('thanksBtn');
    btn.classList.toggle('done', !!thanked[key]);
    btn.textContent = thanked[key] ? 'Спасибо сказано' : 'Спасибо бригаде';
  }

  // ---------- события ----------
  document.addEventListener('DOMContentLoaded', function () {
    initMap();
    load();

    $('findBtn').addEventListener('click', findAddress);
    $('findAddr').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') findAddress();
    });
    $('thanksBtn').addEventListener('click', toggleThanks);

    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        // вкладки «Жалобы» и «Камеры» — заглушки, показываем подсказку
        if (t.dataset.tab !== 'tech') {
          $('sheetEmpty').hidden = false;
          $('sheetBody').hidden = true;
          $('sheetEmpty').querySelector('.empty-title').textContent =
            t.dataset.tab === 'complaints' ? 'Жалобы жителей' : 'Камеры у остановок';
          $('sheetEmpty').querySelector('.empty-text').textContent =
            t.dataset.tab === 'complaints'
              ? 'Здесь будет список жалоб и статус их проверки.'
              : 'Здесь будет живая картинка с камер у остановок.';
        } else {
          $('sheetEmpty').querySelector('.empty-title').textContent = 'Выберите улицу на карте';
          $('sheetEmpty').querySelector('.empty-text').textContent =
            'Покажем план уборки, когда убирали в последний раз и что сейчас с техникой.';
          $('sheetEmpty').hidden = false;
          $('sheetBody').hidden = true;
        }
      });
    });

    $('reportBtn').addEventListener('click', openReport);
    $('reportCancel').addEventListener('click', closeReport);
    $('reportSend').addEventListener('click', sendReport);
    $('reportModal').addEventListener('click', function (e) {
      if (e.target === $('reportModal')) closeReport();
    });
  });
})();
