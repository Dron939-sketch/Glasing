"""Shared dispatch register. Only work sites and public display names are published."""
import os
import secrets
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()


def authorize(authorization: str = Header(default="")):
    key = os.getenv("DISPATCH_ADMIN_KEY", "")
    if not key:
        raise HTTPException(503, "Доступ диспетчера ещё не настроен")
    if not secrets.compare_digest(authorization.encode(), ("Bearer " + key).encode()):
        raise HTTPException(403, "Проверьте ключ диспетчера")


@contextmanager
def database():
    path = Path(os.getenv("DISPATCH_DB", "/data/dispatch.sqlite3"))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS portrait_permissions (
                visit INTEGER PRIMARY KEY REFERENCES visits(id)
            );
            CREATE TABLE IF NOT EXISTS public_portraits (
                person TEXT PRIMARY KEY, visit INTEGER UNIQUE NOT NULL REFERENCES visits(id), image BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS ticket_addresses (ticket INTEGER PRIMARY KEY REFERENCES tickets(id), address TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS site_updates(ticket INTEGER PRIMARY KEY REFERENCES tickets(id), changed TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS site_history(
                ticket INTEGER NOT NULL REFERENCES tickets(id), version INTEGER NOT NULL,
                changed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, status TEXT NOT NULL,
                team TEXT NOT NULL, due TEXT NOT NULL, reason TEXT NOT NULL, has_photo INTEGER NOT NULL,
                PRIMARY KEY(ticket,version));
            CREATE TABLE IF NOT EXISTS site_plans (
                ticket INTEGER PRIMARY KEY REFERENCES tickets(id), team TEXT NOT NULL, due TEXT NOT NULL, reason TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS site_followers (
                token TEXT PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets(id), email TEXT NOT NULL COLLATE NOCASE,
                active INTEGER DEFAULT 0, confirms INTEGER DEFAULT 0, requested REAL DEFAULT 0, UNIQUE(ticket,email)
            );
            CREATE TABLE IF NOT EXISTS site_mail (
                token TEXT NOT NULL REFERENCES site_followers(token) ON DELETE CASCADE, version INTEGER NOT NULL,
                body TEXT NOT NULL, state TEXT DEFAULT 'pending', attempt REAL DEFAULT 0, PRIMARY KEY(token,version)
            );
            CREATE TABLE IF NOT EXISTS visits (
                id INTEGER PRIMARY KEY, secret TEXT UNIQUE NOT NULL, person TEXT NOT NULL, name TEXT NOT NULL,
                site TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, state TEXT NOT NULL DEFAULT 'active',
                note TEXT DEFAULT '', area INTEGER, portrait BLOB, territory BLOB
            );
            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY, receipt TEXT UNIQUE NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP,
                email TEXT NOT NULL, street TEXT NOT NULL, text TEXT NOT NULL, lat REAL, lon REAL,
                status TEXT DEFAULT 'new', reply TEXT DEFAULT '', photo BLOB,
                version INTEGER DEFAULT 0, mail TEXT DEFAULT 'none', attempt REAL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS units (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
                lat REAL NOT NULL, lon REAL NOT NULL, brigade TEXT REFERENCES units(id)
            );
            CREATE TABLE IF NOT EXISTS unit_details (unit TEXT PRIMARY KEY REFERENCES units(id), state TEXT, note TEXT);
            CREATE TABLE IF NOT EXISTS owner_machines (
                id INTEGER PRIMARY KEY, secret TEXT UNIQUE NOT NULL, created REAL NOT NULL,
                kind TEXT NOT NULL, name TEXT NOT NULL, machine TEXT NOT NULL, phone TEXT NOT NULL,
                area TEXT NOT NULL, tracker TEXT NOT NULL DEFAULT '',
                state TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '',
                lat REAL, lon REAL, seen REAL NOT NULL DEFAULT 0, online INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, volunteer TEXT NOT NULL REFERENCES units(id),
                site TEXT NOT NULL, area INTEGER NOT NULL CHECK(area > 0)
            );
        """)
        # Время закрытия заявки нужно для срока ответа: без него медиана не считается.
        columns = {row["name"] for row in db.execute("PRAGMA table_info(tickets)")}
        if columns and "closed_at" not in columns:
            try:
                db.execute("ALTER TABLE tickets ADD COLUMN closed_at TEXT")
            except sqlite3.OperationalError as exc:
                # Два первых запроса к новой базе приходят одновременно: оба
                # не видят колонку, второй получает «duplicate column» и 500.
                if "duplicate column" not in str(exc):
                    raise
        with db:
            yield db
    finally:
        db.close()


class Unit(BaseModel):
    kind: Literal["kamaz", "loader", "brigade", "volunteer", "tipper", "brush", "spreader", "coordinator", "snow_site"]
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    brigade: UUID | None = None
    state: Literal["open","closed","queued","loading","complete"] | None = None
    note: str = Field(default="", max_length=240)


class Work(BaseModel):
    volunteer: UUID
    site: str = Field(min_length=1, max_length=120, pattern=r"\S")
    area: int = Field(gt=0, le=1000000)


@router.get("/api/public/dispatch")
def register():
    with database() as db:
        rows = db.execute("""
            SELECT u.*, d.state, d.note, EXISTS(SELECT 1 FROM public_portraits p WHERE p.person=u.id) has_portrait, COALESCE(SUM(j.area),0) area, COUNT(j.id) jobs
            FROM units u LEFT JOIN unit_details d ON d.unit=u.id LEFT JOIN jobs j ON j.volunteer=u.id GROUP BY u.id
            ORDER BY area DESC, u.name, u.id
        """).fetchall()
    return {"items": [dict(row) for row in rows]}


@router.put("/api/admin/units/{identity}", dependencies=[Depends(authorize)])
def save_unit(identity: UUID, unit: Unit):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        statuses = {"snow_site": ("queued", "loading", "complete"), "coordinator": ("open", "closed")}
        if unit.state not in statuses.get(unit.kind, (None,)):
            raise HTTPException(422, "Выберите статус участка или сбора")
        old = db.execute("SELECT kind FROM units WHERE id=?", (str(identity),)).fetchone()
        if old and old["kind"] != unit.kind:
            raise HTTPException(409, "Тип зарегистрированного объекта закреплён")
        brigade = str(unit.brigade) if unit.brigade else None
        if brigade and (unit.kind not in ("kamaz", "loader", "tipper", "brush", "spreader") or not db.execute(
            "SELECT 1 FROM units WHERE id=? AND kind='brigade'", (brigade,)
        ).fetchone()):
            raise HTTPException(422, "Выберите зарегистрированную бригаду")
        db.execute("""INSERT INTO units VALUES (?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,lat=excluded.lat,
            lon=excluded.lon,brigade=excluded.brigade""",
            (str(identity), unit.kind, unit.name.strip(), unit.lat, unit.lon, brigade))
        db.execute("INSERT OR REPLACE INTO unit_details(unit,state,note) VALUES (?,?,?)",
                   (str(identity), unit.state, unit.note.strip()))
    return {"saved": True}


@router.put("/api/admin/work/{identity}", dependencies=[Depends(authorize)])
def confirm_work(identity: UUID, work: Work):
    values = (str(work.volunteer), work.site.strip(), work.area)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM units WHERE id=? AND kind='volunteer'", values[:1]).fetchone():
            raise HTTPException(422, "Выберите зарегистрированного волонтёра")
        old = db.execute("SELECT volunteer,site,area FROM jobs WHERE id=?", (str(identity),)).fetchone()
        if old and tuple(old) != values:
            raise HTTPException(409, "Работа уже учтена с другими параметрами")
        if not old:
            db.execute("INSERT INTO jobs VALUES (?,?,?,?)", (str(identity), *values))
    return {"saved": True}
