"""Парк техники и бригад: учёт, который потом даёт аналитику.

Данные заполняет диспетчер, а не житель. Набор полей выбран так, чтобы через
месяц можно было посчитать выработку по типам машин, готовность парка, загрузку
по сменам и зонам, а не просто «сколько чего числится».
"""
import os
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from dispatch import authorize, database as shared_database

router = APIRouter()

KINDS = ("kamaz", "tipper", "spreader", "brush", "loader", "gazelle")
def _ensure_shared():
    """Общая схема (заявки, техника на карте) создаётся в dispatch.py. Аналитика
    читает оттуда, поэтому перед запросом убеждаемся, что таблицы уже есть —
    даже если до этого ни одна карта не открывалась."""
    with shared_database():
        pass


@contextmanager
def database():
    path = Path(os.getenv("DISPATCH_DB", "/data/dispatch.sqlite3"))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS fleet (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, model TEXT DEFAULT '',
                equipment TEXT DEFAULT '', capacity_m3 REAL, status TEXT NOT NULL DEFAULT 'ready',
                shift TEXT NOT NULL DEFAULT 'day', zone TEXT DEFAULT '',
                norm_kmh REAL, norm_m2h REAL, since TEXT DEFAULT '', note TEXT DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS brigades (
                id TEXT PRIMARY KEY, number TEXT DEFAULT '', type TEXT NOT NULL DEFAULT 'manual',
                people INTEGER NOT NULL DEFAULT 3, leader TEXT DEFAULT '', zone TEXT DEFAULT '',
                shift TEXT NOT NULL DEFAULT 'day', status TEXT NOT NULL DEFAULT 'ready', note TEXT DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS work_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL,
                shift TEXT NOT NULL DEFAULT 'day', unit TEXT NOT NULL, kind TEXT NOT NULL,
                km REAL DEFAULT 0, area_m2 REAL DEFAULT 0, trips INTEGER DEFAULT 0, tons REAL DEFAULT 0,
                note TEXT DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS work_log_day ON work_log(day);
        """)

        with db:
            yield db
    finally:
        db.close()


class FleetUnit(BaseModel):
    id: str = Field(min_length=1, max_length=20, pattern=r"\S")
    kind: Literal["kamaz", "tipper", "spreader", "brush", "loader", "gazelle"]
    model: str = Field(default="", max_length=60)
    equipment: str = Field(default="", max_length=120)
    capacity_m3: float | None = Field(default=None, ge=0, le=60)
    status: Literal["ready", "work", "repair", "reserve"] = "ready"
    shift: Literal["day", "night", "round"] = "day"
    zone: str = Field(default="", max_length=40)
    norm_kmh: float | None = Field(default=None, ge=0, le=120)
    norm_m2h: float | None = Field(default=None, ge=0, le=100000)
    since: str = Field(default="", max_length=10)
    note: str = Field(default="", max_length=240)


class Brigade(BaseModel):
    id: str = Field(min_length=1, max_length=20, pattern=r"\S")
    number: str = Field(default="", max_length=20)
    type: Literal["manual", "mechanized"] = "manual"
    people: int = Field(default=3, ge=1, le=200)
    leader: str = Field(default="", max_length=80)
    zone: str = Field(default="", max_length=40)
    shift: Literal["day", "night", "round"] = "day"
    status: Literal["ready", "work", "repair", "reserve"] = "ready"
    note: str = Field(default="", max_length=240)


class WorkEntry(BaseModel):
    day: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    shift: Literal["day", "night"] = "day"
    unit: str = Field(min_length=1, max_length=20)
    km: float = Field(default=0, ge=0, le=2000)
    area_m2: float = Field(default=0, ge=0, le=2000000)
    trips: int = Field(default=0, ge=0, le=500)
    tons: float = Field(default=0, ge=0, le=5000)
    note: str = Field(default="", max_length=240)


@router.get("/api/admin/park", dependencies=[Depends(authorize)])
def park():
    _ensure_shared()
    with database() as db:
        fleet = [dict(row) for row in db.execute("SELECT * FROM fleet ORDER BY kind, id")]
        brigades = [dict(row) for row in db.execute("SELECT * FROM brigades ORDER BY id")]
    by_kind: dict[str, int] = {}
    by_status: dict[str, int] = {}
    for unit in fleet:
        by_kind[unit["kind"]] = by_kind.get(unit["kind"], 0) + 1
        by_status[unit["status"]] = by_status.get(unit["status"], 0) + 1
    total = len(fleet)
    available = by_status.get("ready", 0) + by_status.get("work", 0)
    return {
        "fleet": fleet,
        "brigades": brigades,
        "counts": {
            "fleet_total": total,
            "fleet_by_kind": by_kind,
            "fleet_by_status": by_status,
            "readiness_pct": round(available / total * 100) if total else 0,
            "brigades_total": len(brigades),
            "people_total": sum(int(b["people"]) for b in brigades),
        },
    }


@router.post("/api/admin/park/fleet", dependencies=[Depends(authorize)])
def save_fleet(unit: FleetUnit):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""INSERT INTO fleet(id,kind,model,equipment,capacity_m3,status,shift,zone,norm_kmh,norm_m2h,since,note)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,model=excluded.model,equipment=excluded.equipment,
            capacity_m3=excluded.capacity_m3,status=excluded.status,shift=excluded.shift,zone=excluded.zone,
            norm_kmh=excluded.norm_kmh,norm_m2h=excluded.norm_m2h,since=excluded.since,note=excluded.note""",
                   (unit.id.strip(), unit.kind, unit.model.strip(), unit.equipment.strip(), unit.capacity_m3,
                    unit.status, unit.shift, unit.zone.strip(), unit.norm_kmh, unit.norm_m2h,
                    unit.since.strip(), unit.note.strip()))
    return {"saved": True}


@router.delete("/api/admin/park/fleet/{identity}", dependencies=[Depends(authorize)])
def delete_fleet(identity: str):
    """Удаляем машину только без истории: иначе прошлые смены останутся в
    аналитике безымянными и цифры разъедутся с реальностью."""
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        entries = db.execute("SELECT COUNT(*) FROM work_log WHERE unit=?", (identity,)).fetchone()[0]
        if entries:
            raise HTTPException(409, "У машины есть учтённые смены (" + str(entries) + "). Сначала удалите историю")
        if not db.execute("DELETE FROM fleet WHERE id=?", (identity,)).rowcount:
            raise HTTPException(404, "Машина не найдена")
    return {"deleted": True}


@router.delete("/api/admin/park/work/{identity}", dependencies=[Depends(authorize)])
def delete_work(identity: str):
    """Убирает историю смен по одной единице — для ошибочно внесённых записей."""
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        removed = db.execute("DELETE FROM work_log WHERE unit=?", (identity,)).rowcount
    return {"deleted": removed}


@router.post("/api/admin/park/brigade", dependencies=[Depends(authorize)])
def save_brigade(brigade: Brigade):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""INSERT INTO brigades(id,number,type,people,leader,zone,shift,status,note)
            VALUES(?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET number=excluded.number,type=excluded.type,people=excluded.people,
            leader=excluded.leader,zone=excluded.zone,shift=excluded.shift,status=excluded.status,note=excluded.note""",
                   (brigade.id.strip(), brigade.number.strip(), brigade.type, brigade.people,
                    brigade.leader.strip(), brigade.zone.strip(), brigade.shift, brigade.status, brigade.note.strip()))
    return {"saved": True}


@router.delete("/api/admin/park/brigade/{identity}", dependencies=[Depends(authorize)])
def delete_brigade(identity: str):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("DELETE FROM brigades WHERE id=?", (identity,)).rowcount:
            raise HTTPException(404, "Бригада не найдена")
    return {"deleted": True}


@router.post("/api/admin/park/work", dependencies=[Depends(authorize)])
def save_work(entry: WorkEntry):
    _ensure_shared()
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        unit = db.execute("SELECT kind FROM fleet WHERE id=?", (entry.unit.strip(),)).fetchone()
        if not unit:
            raise HTTPException(422, "Сначала зарегистрируйте машину в парке")
        db.execute("INSERT INTO work_log(day,shift,unit,kind,km,area_m2,trips,tons,note) VALUES(?,?,?,?,?,?,?,?,?)",
                   (entry.day, entry.shift, entry.unit.strip(), unit["kind"], entry.km,
                    entry.area_m2, entry.trips, entry.tons, entry.note.strip()))
    return {"saved": True}


@router.get("/api/admin/analytics", dependencies=[Depends(authorize)])
def analytics(days: int = 30):
    _ensure_shared()
    days = max(1, min(365, days))
    since = (date.today() - timedelta(days=days - 1)).isoformat()
    with database() as db:
        fleet = [dict(row) for row in db.execute("SELECT * FROM fleet")]
        brigades = [dict(row) for row in db.execute("SELECT * FROM brigades")]

        by_day = [dict(row) for row in db.execute("""
            SELECT day, SUM(km) km, SUM(area_m2) area, SUM(trips) trips, SUM(tons) tons
            FROM work_log WHERE day>=? GROUP BY day ORDER BY day""", (since,))]

        by_kind = [dict(row) for row in db.execute("""
            SELECT kind, COUNT(DISTINCT unit) units, SUM(km) km, SUM(area_m2) area,
                   SUM(trips) trips, SUM(tons) tons
            FROM work_log WHERE day>=? GROUP BY kind""", (since,))]

        by_shift = [dict(row) for row in db.execute("""
            SELECT shift, SUM(km) km, SUM(area_m2) area, SUM(trips) trips
            FROM work_log WHERE day>=? GROUP BY shift""", (since,))]

        units_worked = db.execute(
            "SELECT COUNT(DISTINCT unit) FROM work_log WHERE day>=?", (since,)
        ).fetchone()[0]

        tickets = db.execute("""
            SELECT COUNT(*) total,
                   SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) new_count,
                   SUM(CASE WHEN status='working' THEN 1 ELSE 0 END) working,
                   SUM(CASE WHEN status='closed' THEN 1 ELSE 0 END) closed,
                   SUM(CASE WHEN closed_at IS NOT NULL AND closed_at>=? THEN 1 ELSE 0 END) closed_in_period
            FROM tickets""", (since,)).fetchone()

        closed_rows = db.execute("""
            SELECT t.created, t.closed_at, p.due FROM tickets t
            LEFT JOIN site_plans p ON p.ticket=t.id
            WHERE t.closed_at IS NOT NULL AND t.closed_at>=?""", (since,)).fetchall()

        visits = db.execute("""
            SELECT COUNT(*) n, COALESCE(SUM(area),0) area FROM visits WHERE state='approved'""").fetchone()

        top = [dict(row) for row in db.execute("""
            SELECT unit, SUM(area_m2) area, SUM(km) km, COUNT(*) entries
            FROM work_log WHERE day>=? GROUP BY unit ORDER BY area DESC LIMIT 8""", (since,))]

    hours = []
    on_time = 0
    for row in closed_rows:
        try:
            created = datetime.fromisoformat(str(row["created"]))
            closed = datetime.fromisoformat(str(row["closed_at"]))
            hours.append((closed - created).total_seconds() / 3600)
        except ValueError:
            continue
        due = row["due"]
        if due:
            try:
                if str(row["closed_at"])[:19] <= str(due)[:19]:
                    on_time += 1
            except (TypeError, ValueError):
                pass
    hours.sort()
    median = round(hours[len(hours) // 2], 1) if hours else None

    by_kind_norm = []
    norms = {unit["kind"]: unit for unit in fleet}
    for row in by_kind:
        fleet_of_kind = sum(1 for unit in fleet if unit["kind"] == row["kind"])
        by_kind_norm.append({
            **row,
            "fleet": fleet_of_kind,
            "area_per_unit": round((row["area"] or 0) / fleet_of_kind) if fleet_of_kind else 0,
            "area_per_shift": round((row["area"] or 0) / max(1, len(by_day))),
        })

    return {
        "days": days,
        "since": since,
        "fleet": {
            "total": len(fleet),
            "by_kind": _count(fleet, "kind"),
            "by_status": _count(fleet, "status"),
            "by_zone": _count(fleet, "zone"),
            "by_shift": _count(fleet, "shift"),
            "readiness_pct": round(
                sum(1 for unit in fleet if unit["status"] in ("ready", "work")) / len(fleet) * 100
            ) if fleet else 0,
        },
        "brigades": {
            "total": len(brigades),
            "people": sum(int(b["people"]) for b in brigades),
            "by_type": _count(brigades, "type"),
            "by_zone": _count(brigades, "zone"),
            "by_shift": _count(brigades, "shift"),
        },
        "work": {
            "by_day": by_day,
            "by_kind": by_kind_norm,
            "by_shift": by_shift,
            "units_worked": units_worked,
            "km_total": round(sum(row["km"] or 0 for row in by_day), 1),
            "area_total": round(sum(row["area"] or 0 for row in by_day)),
            "trips_total": sum(row["trips"] or 0 for row in by_day),
            "tons_total": round(sum(row["tons"] or 0 for row in by_day), 1),
            "top_units": top,
        },
        "tickets": {
            "total": tickets["total"] or 0,
            "new": tickets["new_count"] or 0,
            "working": tickets["working"] or 0,
            "closed": tickets["closed"] or 0,
            "closed_in_period": tickets["closed_in_period"] or 0,
            "median_hours": median,
            "on_time_share": round(on_time / len(closed_rows) * 100) if closed_rows else None,
        },
        "volunteers": {"approved": visits["n"] or 0, "area": visits["area"] or 0},
    }


def _count(rows, field):
    result: dict[str, int] = {}
    for row in rows:
        key = (row.get(field) or "—").strip() or "—"
        result[key] = result.get(key, 0) + 1
    return result
