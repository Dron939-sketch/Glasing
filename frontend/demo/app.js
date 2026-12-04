"use strict";
// Сценарий демонстрации привязан к одному участку и времени снимка.
const stop = "Остановка «У школы»";
const headings = {
  stop: [stop, "Подход со стороны дворов"],
  truck: ["Машина № 07", "Снегоуборочная техника · улица Ленина"],
  issue: ["Обращение о снеге", stop + " · подход со стороны дворов"],
  camera: ["Камера у остановки", stop + " · обзор посадочной площадки"],
  crew: ["Бригада № 3", "Ручная уборка · район школы"]
};
const picture = '<svg viewBox="18 1107 904 334" aria-label="Демонстрационный кадр остановки в 09:42"><image href="assets/demo-scene.jpg" width="941" height="1672"/><rect x="398" y="1220" width="143" height="75" rx="18" fill="#192d39"/><text x="470" y="1267" text-anchor="middle" fill="white" font-size="26">Кадр</text></svg>';
const cameraButton = '<button class="camera" data-action="photo" aria-label="Открыть демоснимок остановки">' + picture + '</button>';
let confirmed = false;
try { confirmed = localStorage.getItem("kolomna.demo.school-stop.confirmed") === "yes"; } catch {}
let place = "stop";
let scale = 1;
const el = id => document.getElementById(id);
function row(text, action) { return '<button class="row" data-action="'+action+'">'+text+' <span>›</span></button>'; }
function status(text) { return '<div class="status">'+text+'</div>'; }
function confirmButton() {
  return '<button class="primary" data-action="confirm" '+(confirmed ? 'disabled' : '')+'>'+(confirmed ? 'Вы подтвердили · демо' : 'Подтвердить проблему')+'</button>';
}
function render(next) {
  place = next;
  [el("title").textContent, el("subtitle").textContent] = headings[next];
  const views = {
    stop: status("В плане · 10:00–12:00")+'<div class="load"><div class="meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><span>В районе заняты 4 из 5 бригад</span></div>'+cameraButton+row("Обращение о снеге · на проверке","issue")+confirmButton()+row("Назначена бригада № 3","crew"),
    truck: status("Последний сигнал · 09:42")+'<ul class="facts"><li>Маршрут по плану: ул. Гагарина → ул. Ленина</li><li>Отмечен проезд по ул. Ленина в 09:42.</li><li>Сведения о положении отвала отсутствуют.</li></ul>'+row("Посмотреть остановку","stop"),
    issue: status("На проверке у диспетчера")+'<ul class="facts"><li>09:25 · Получено сообщение о снеге на подходе со дворов.</li><li>09:35 · Диспетчер уточняет объём работ.</li><li>Следующее обновление по плану в 10:00.</li></ul>'+confirmButton()+row("К остановке","stop"),
    camera: status("Демонстрационный снимок · 09:42")+'<p class="note">Камера показывает посадочную площадку. Подход со дворов находится за пределами кадра.</p>'+cameraButton+row("К остановке","stop"),
    crew: status("Назначена на 10:00–12:00")+'<ul class="facts"><li>Участок: подход со дворов к остановке.</li><li>Вид работ: ручная расчистка прохода.</li><li>Начало работ ожидает отметки бригадира.</li></ul>'+row("К остановке","stop")
  };
  el("body").innerHTML=views[next];
  document.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mode===(["stop","crew"].includes(next)?"truck":next)));
}
function popup(html) {
  el("detailBody").innerHTML=html;
  el("detail").showModal();
}
document.addEventListener("click",event=>{
  const b=event.target.closest("[data-place],[data-mode],[data-action]");
  if (!b) return;
  const choice=b.dataset.place || b.dataset.mode || b.dataset.action;
  if (Object.hasOwn(headings,choice)) return render(choice);
  if (choice==="photo") popup('<h3>Остановка «У школы»</h3><p>Демоснимок · 09:42</p>'+picture);
  if (choice==="confirm" && !confirmed) {
    confirmed=true;
    try {localStorage.setItem("kolomna.demo.school-stop.confirmed","yes");} catch {}
    render(place);
    popup('<h3>Подтверждение отмечено</h3><p>Это демонстрация. Отметка видна только в этом браузере. В диспетчерскую сообщение не отправлялось.</p>');
  }
});
document.querySelectorAll(".pin").forEach(pin=>pin.addEventListener("keydown",event=>{
  if (event.key==="Enter" || event.key===" ") {event.preventDefault();render(pin.dataset.place);}
}));
function zoom(change) {
  scale=Math.max(1,Math.min(2,scale+change));
  el("scene").setAttribute("transform","translate(410 220) scale("+scale+") translate(-410 -220)");
  el("minus").disabled=scale===1;el("plus").disabled=scale===2;
}
el("plus").onclick=()=>zoom(.25);el("minus").onclick=()=>zoom(-.25);
el("close").onclick=()=>el("detail").close();
zoom(0);render(place);
