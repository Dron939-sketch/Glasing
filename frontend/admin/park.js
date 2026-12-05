"use strict";
/* Парк техники и бригад + аналитика по сменам.
   Ключ диспетчера берём из общего поля #key, чтобы не вводить его дважды. */
const pad = id => document.getElementById(id);
const KIND_NAME = { kamaz: "КамАЗ с отвалом", tipper: "Самосвал", spreader: "Пескоразбрасыватель",
  brush: "Трактор со щёткой", loader: "Погрузчик", gazelle: "Газель" };
const STATUS_NAME = { ready: "Готова", work: "В работе", repair: "Ремонт", reserve: "Резерв" };
const SHIFT_NAME = { day: "Дневная", night: "Ночная", round: "Круглосуточно" };
const BRIGADE_TYPE = { manual: "Ручная уборка", mechanized: "Механизированная" };

function key() { return pad("key") ? pad("key").value : ""; }

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key(), ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : "Не удалось выполнить запрос");
  return data;
}

function note(text) { if (pad("park-status")) pad("park-status").textContent = text; }

function option(value, label, selected) {
  const item = new Option(label, value);
  if (String(selected) === String(value)) item.selected = true;
  return item;
}

function fillSelects() {
  pad("f-kind").replaceChildren(...Object.entries(KIND_NAME).map(([k, v]) => option(k, v, "kamaz")));
  pad("f-status").replaceChildren(...Object.entries(STATUS_NAME).map(([k, v]) => option(k, v, "ready")));
  pad("f-shift").replaceChildren(...Object.entries(SHIFT_NAME).map(([k, v]) => option(k, v, "day")));
  pad("b-type").replaceChildren(...Object.entries(BRIGADE_TYPE).map(([k, v]) => option(k, v, "manual")));
  pad("b-status").replaceChildren(...Object.entries(STATUS_NAME).map(([k, v]) => option(k, v, "ready")));
  pad("b-shift").replaceChildren(...Object.entries(SHIFT_NAME).map(([k, v]) => option(k, v, "day")));
  pad("w-shift").replaceChildren(option("day", "Дневная"), option("night", "Ночная"));
  const today = new Date().toISOString().slice(0, 10);
  if (!pad("w-day").value) pad("w-day").value = today;
}

function renderPark(data) {
  const counts = data.counts;
  const kinds = Object.entries(counts.fleet_by_kind)
    .map(([k, n]) => (KIND_NAME[k] || k) + " — " + n).join(" · ") || "парк не заполнен";
  pad("park-summary").textContent =
    "Парк: " + counts.fleet_total + " машин (" + kinds + "). Готовность: " + counts.readiness_pct +
    "%. Бригад: " + counts.brigades_total + ", людей: " + counts.people_total + ".";

  const fleetRows = data.fleet.map(unit => {
    const row = document.createElement("tr");
    [unit.id, KIND_NAME[unit.kind] || unit.kind, unit.model || "—", unit.equipment || "—",
     unit.capacity_m3 ? unit.capacity_m3 + " м³" : "—", STATUS_NAME[unit.status] || unit.status,
     SHIFT_NAME[unit.shift] || unit.shift, unit.zone || "—"].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    const action = document.createElement("td");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Удалить";
    remove.onclick = async () => {
      if (!confirm("Удалить машину " + unit.id + " из парка?")) return;
      try { await api("/api/admin/park/fleet/" + encodeURIComponent(unit.id), { method: "DELETE" }); await loadPark(); note("Машина удалена"); }
      catch (error) { note(error.message); }
    };
    action.append(remove);
    row.append(action);
    return row;
  });
  pad("fleet-rows").replaceChildren(...fleetRows);

  const brigadeRows = data.brigades.map(brigade => {
    const row = document.createElement("tr");
    [brigade.id, brigade.number || "—", BRIGADE_TYPE[brigade.type] || brigade.type, String(brigade.people),
     brigade.leader || "—", brigade.zone || "—", SHIFT_NAME[brigade.shift] || brigade.shift,
     STATUS_NAME[brigade.status] || brigade.status].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    const action = document.createElement("td");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Удалить";
    remove.onclick = async () => {
      if (!confirm("Удалить бригаду " + brigade.id + "?")) return;
      try { await api("/api/admin/park/brigade/" + encodeURIComponent(brigade.id), { method: "DELETE" }); await loadPark(); note("Бригада удалена"); }
      catch (error) { note(error.message); }
    };
    action.append(remove);
    row.append(action);
    return row;
  });
  pad("brigade-rows").replaceChildren(...brigadeRows);

  const units = data.fleet.map(unit => option(unit.id, unit.id + " · " + (KIND_NAME[unit.kind] || unit.kind)));
  pad("w-unit").replaceChildren(...units);
}

function metric(label, value, hint) {
  const box = document.createElement("div");
  box.className = "metric";
  const title = document.createElement("span");
  title.textContent = label;
  const number = document.createElement("strong");
  number.textContent = value;
  box.append(title, number);
  if (hint) {
    const small = document.createElement("small");
    small.textContent = hint;
    box.append(small);
  }
  return box;
}

function renderAnalytics(data) {
  const work = data.work, tickets = data.tickets, fleet = data.fleet, brigades = data.brigades;
  const cards = [
    metric("Машин в парке", fleet.total, "готовность " + fleet.readiness_pct + "%"),
    metric("Бригад", brigades.total, brigades.people + " человек"),
    metric("Пробег, км", work.km_total, "за " + data.days + " дн."),
    metric("Площадь, м²", Math.round(work.area_total).toLocaleString("ru-RU"), "подтверждённая"),
    metric("Рейсов", work.trips_total, "вывоз и погрузка"),
    metric("Тонн", work.tons_total, "снег и песок"),
    metric("Заявок закрыто", tickets.closed_in_period, "всего в очереди " + tickets.total),
    metric("Срок ответа, ч", tickets.median_hours == null ? "—" : tickets.median_hours,
      tickets.on_time_share == null ? "нет данных по срокам" : "в срок " + tickets.on_time_share + "%"),
  ];
  pad("analytics-cards").replaceChildren(...cards);

  const kinds = work.by_kind.map(row => {
    const item = document.createElement("tr");
    [KIND_NAME[row.kind] || row.kind, String(row.fleet), String(row.units),
     Math.round(row.area).toLocaleString("ru-RU"), String(row.km || 0), row.area_per_unit.toLocaleString("ru-RU")].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      item.append(cell);
    });
    return item;
  });
  pad("analytics-kinds").replaceChildren(...kinds);

  const top = work.top_units.map(row => {
    const item = document.createElement("tr");
    [row.unit, Math.round(row.area).toLocaleString("ru-RU"), String(row.km || 0), String(row.entries)].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      item.append(cell);
    });
    return item;
  });
  pad("analytics-top").replaceChildren(...top);
}

async function loadPark() {
  try { renderPark(await api("/api/admin/park")); }
  catch (error) { note(error.message); }
}

async function loadAnalytics() {
  const days = pad("an-days") ? pad("an-days").value : 30;
  try { renderAnalytics(await api("/api/admin/analytics?days=" + encodeURIComponent(days))); }
  catch (error) { note(error.message); }
}

function wire() {
  if (!pad("fleet-form")) return;
  fillSelects();
  pad("fleet-form").onsubmit = async event => {
    event.preventDefault();
    try {
      await api("/api/admin/park/fleet", { method: "POST", body: JSON.stringify({
        id: pad("f-id").value.trim(), kind: pad("f-kind").value, model: pad("f-model").value.trim(),
        equipment: pad("f-equipment").value.trim(),
        capacity_m3: pad("f-capacity").value ? Number(pad("f-capacity").value) : null,
        status: pad("f-status").value, shift: pad("f-shift").value, zone: pad("f-zone").value.trim(),
        norm_kmh: pad("f-norm-kmh").value ? Number(pad("f-norm-kmh").value) : null,
        norm_m2h: pad("f-norm-m2h").value ? Number(pad("f-norm-m2h").value) : null,
      }) });
      note("Машина сохранена");
      await loadPark(); await loadAnalytics();
    } catch (error) { note(error.message); }
  };
  pad("brigade-form").onsubmit = async event => {
    event.preventDefault();
    try {
      await api("/api/admin/park/brigade", { method: "POST", body: JSON.stringify({
        id: pad("b-id").value.trim(), number: pad("b-number").value.trim(), type: pad("b-type").value,
        people: Number(pad("b-people").value), leader: pad("b-leader").value.trim(),
        zone: pad("b-zone").value.trim(), shift: pad("b-shift").value, status: pad("b-status").value,
      }) });
      note("Бригада сохранена");
      await loadPark(); await loadAnalytics();
    } catch (error) { note(error.message); }
  };
  pad("work-form").onsubmit = async event => {
    event.preventDefault();
    try {
      await api("/api/admin/park/work", { method: "POST", body: JSON.stringify({
        day: pad("w-day").value, shift: pad("w-shift").value, unit: pad("w-unit").value,
        km: Number(pad("w-km").value || 0), area_m2: Number(pad("w-area").value || 0),
        trips: Number(pad("w-trips").value || 0), tons: Number(pad("w-tons").value || 0),
      }) });
      note("Смена учтена");
      await loadAnalytics();
    } catch (error) { note(error.message); }
  };
  pad("park-load").onclick = () => loadPark();
  pad("analytics-load").onclick = () => loadAnalytics();
}

wire();
window.addEventListener("load", () => { if (key()) { loadPark(); loadAnalytics(); } });
pad("key") && pad("key").addEventListener("change", () => { loadPark(); loadAnalytics(); });
