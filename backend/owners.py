"""Своя техника жителей: заявка, проверка диспетчером, выход на линию.

Житель с трактором, мини-погрузчиком или снегоуборщиком подаёт заявку по
личной ссылке (секрет в адресе, как у волонтёров). Диспетчер видит телефон
и описание техники и решает, подключать ли её. Подключённая техника
появляется на карте только пока владелец сам «на линии»: телефон передаёт
положение раз в полминуты, пока открыта страница. Есть свой GPS-трекер —
владелец указывает его в заявке, диспетчер заводит его в Traccar.

Публично видны только псевдоним, тип техники и последнее положение.
Телефон, описание, трекер и заметки — только диспетчеру. Владелец может
удалить заявку со всеми данными по своей ссылке.
"""
import time
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from dispatch import authorize, database
from district import inside

router = APIRouter()

KINDS = {
    "tractor": "Трактор с отвалом",
    "loader": "Мини-погрузчик",
    "pickup": "Пикап или внедорожник с отвалом",
    "snowblower": "Снегоуборщик",
    "quad": "Квадроцикл с отвалом",
    "other": "Другая техника",
}
# Положение старше этого не показываем: владелец закрыл страницу или потерял связь.
ONLINE_SECONDS = 10 * 60
# Чаще не пишем: точность карты от этого не растёт, а база и сеть — тратятся.
MIN_PING_SECONDS = 15

class Apply(BaseModel):
    kind: Literal["tractor", "loader", "pickup", "snowblower", "quad", "other"]
    name: str = Field(min_length=2, max_length=40, pattern=r"\S")
    machine: str = Field(min_length=2, max_length=200, pattern=r"\S")
    phone: str = Field(min_length=5, max_length=30, pattern=r"^[0-9+()\- ]+$")
    area: str = Field(min_length=2, max_length=200, pattern=r"\S")
    tracker: str = Field(default="", max_length=120)
    consent: bool


class Position(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Decision(BaseModel):
    decision: Literal["approved", "rejected", "paused"]
    note: str = Field(default="", max_length=300)


def _row(db, secret: UUID):
    row = db.execute("SELECT * FROM owner_machines WHERE secret=?", (str(secret),)).fetchone()
    if not row:
        raise HTTPException(404, "Заявка не найдена. Проверьте личную ссылку.")
    return row


@router.put("/api/owner/{secret}/apply")
def apply(secret: UUID, data: Apply):
    if not data.consent:
        raise HTTPException(422, "Нужно согласие на передачу телефона диспетчеру")
    values = (data.kind, data.name.strip(), data.machine.strip(), data.phone.strip(),
              data.area.strip(), data.tracker.strip())
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT state FROM owner_machines WHERE secret=?", (str(secret),)).fetchone()
        if old and old["state"] != "rejected":
            # Повтор той же отправки (двойной клик, обрыв связи) — не ошибка.
            db.execute("""UPDATE owner_machines SET kind=?,name=?,machine=?,phone=?,area=?,tracker=?
                          WHERE secret=? AND state='pending'""", (*values, str(secret)))
            return {"saved": True}
        if old:
            # После отказа житель может исправить заявку и подать снова.
            db.execute("""UPDATE owner_machines SET kind=?,name=?,machine=?,phone=?,area=?,tracker=?,
                          state='pending',note='' WHERE secret=?""", (*values, str(secret)))
        else:
            db.execute("""INSERT INTO owner_machines(secret,created,kind,name,machine,phone,area,tracker)
                          VALUES(?,?,?,?,?,?,?,?)""", (str(secret), time.time(), *values))
    return {"saved": True}


@router.get("/api/owner/{secret}")
def status(secret: UUID):
    with database() as db:
        row = _row(db, secret)
    online = bool(row["online"]) and time.time() - row["seen"] < ONLINE_SECONDS
    return {"kind": row["kind"], "kind_title": KINDS[row["kind"]], "name": row["name"],
            "machine": row["machine"], "area": row["area"], "tracker": row["tracker"],
            "state": row["state"], "note": row["note"], "online": online,
            "seen": row["seen"] or None}


@router.put("/api/owner/{secret}/position")
def position(secret: UUID, data: Position):
    if not inside(data.lat, data.lon):
        raise HTTPException(422, "Вы за пределами округа — на карте не показываем")
    now = time.time()
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = _row(db, secret)
        if row["state"] != "approved":
            raise HTTPException(409, "Диспетчер ещё не подключил вашу технику")
        if row["online"] and now - row["seen"] < MIN_PING_SECONDS:
            return {"saved": False}
        db.execute("UPDATE owner_machines SET lat=?,lon=?,seen=?,online=1 WHERE id=?",
                   (round(data.lat, 6), round(data.lon, 6), now, row["id"]))
    return {"saved": True}


@router.delete("/api/owner/{secret}/position")
def offline(secret: UUID):
    with database() as db:
        _row(db, secret)
        db.execute("UPDATE owner_machines SET online=0 WHERE secret=?", (str(secret),))
    return {"saved": True}


@router.delete("/api/owner/{secret}")
def withdraw(secret: UUID):
    """Владелец удаляет заявку — вместе с телефоном и положением."""
    with database() as db:
        _row(db, secret)
        db.execute("DELETE FROM owner_machines WHERE secret=?", (str(secret),))
    return {"deleted": True}


@router.get("/api/public/owners")
def public_owners():
    """Только подключённая техника на линии: псевдоним, тип, положение."""
    since = time.time() - ONLINE_SECONDS
    with database() as db:
        rows = db.execute("""SELECT id,kind,name,lat,lon,seen FROM owner_machines
                             WHERE state='approved' AND online=1 AND seen>=? AND lat IS NOT NULL
                             ORDER BY id""", (since,)).fetchall()
    return {"items": [{"id": r["id"], "kind": r["kind"], "kind_title": KINDS[r["kind"]],
                       "name": r["name"], "lat": r["lat"], "lon": r["lon"],
                       "minutes_ago": int((time.time() - r["seen"]) // 60)} for r in rows]}


@router.get("/api/admin/owners", dependencies=[Depends(authorize)])
def queue():
    now = time.time()
    with database() as db:
        rows = db.execute("""SELECT id,created,kind,name,machine,phone,area,tracker,state,note,lat,lon,seen,online
                             FROM owner_machines WHERE state!='rejected'
                             ORDER BY CASE state WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, id""").fetchall()
    items = []
    for r in rows:
        item = dict(r)
        item["kind_title"] = KINDS[r["kind"]]
        item["online"] = bool(r["online"]) and now - r["seen"] < ONLINE_SECONDS
        items.append(item)
    return {"items": items}


@router.put("/api/admin/owners/{number}", dependencies=[Depends(authorize)])
def decide(number: int, data: Decision):
    if data.decision == "rejected" and not data.note.strip():
        raise HTTPException(422, "Напишите владельцу, почему техника не подключена")
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id FROM owner_machines WHERE id=?", (number,)).fetchone()
        if not row:
            raise HTTPException(404)
        # Пауза и отказ снимают технику с карты сразу, не дожидаясь владельца.
        db.execute("""UPDATE owner_machines SET state=?,note=?,
                      online=CASE WHEN ?='approved' THEN online ELSE 0 END WHERE id=?""",
                   (data.decision, data.note.strip(), data.decision, number))
    return {"saved": True}
