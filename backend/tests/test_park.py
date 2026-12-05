# -*- coding: utf-8 -*-
"""Тесты парка техники и бригад.

Смысл: диспетчер наполняет парк и учитывает смены, а аналитика должна считать
метрики по этим данным — и не пускать без ключа.
"""

import os
import sys
import uuid
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

_tmp = tempfile.mkdtemp(prefix="uborka-park-")
os.environ["DISPATCH_DB"] = str(Path(_tmp) / "dispatch.sqlite3")
os.environ["DATA_MODE"] = "demo"
os.environ["DISPATCH_ADMIN_KEY"] = "test-key"

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

HEAD = {"Authorization": "Bearer test-key"}
DESK = "https://example.org"


def client():
    return TestClient(main.app, base_url=DESK)


def test_park_requires_key():
    with client() as api:
        assert api.get("/api/admin/park").status_code == 403
        assert api.get("/api/admin/analytics").status_code == 403


def test_fleet_and_brigade_counts():
    with client() as api:
        for identity, kind in (("К-07", "kamaz"), ("К-08", "kamaz"), ("С-01", "tipper"), ("Щ-02", "brush")):
            assert api.post("/api/admin/park/fleet", headers=HEAD, json={
                "id": identity, "kind": kind, "model": "тест", "status": "ready",
                "shift": "day", "zone": "Центр",
            }).status_code == 200
        assert api.post("/api/admin/park/fleet", headers=HEAD, json={
            "id": "К-09", "kind": "kamaz", "status": "repair",
        }).status_code == 200
        assert api.post("/api/admin/park/brigade", headers=HEAD, json={
            "id": "Б-1", "number": "1", "type": "manual", "people": 4, "zone": "Центр",
        }).status_code == 200
        assert api.post("/api/admin/park/brigade", headers=HEAD, json={
            "id": "Б-2", "number": "2", "type": "manual", "people": 3, "zone": "Озёры",
        }).status_code == 200

        data = api.get("/api/admin/park", headers=HEAD).json()
        counts = data["counts"]
        assert counts["fleet_total"] == 5
        assert counts["fleet_by_kind"]["kamaz"] == 3
        assert counts["brigades_total"] == 2
        assert counts["people_total"] == 7
        # одна машина в ремонте из пяти — готовность 80%
        assert counts["readiness_pct"] == 80


def test_work_log_and_analytics():
    with client() as api:
        entries = [
            {"day": "2026-12-05", "shift": "day", "unit": "К-07", "km": 42.5, "area_m2": 8000, "trips": 6, "tons": 12.5},
            {"day": "2026-12-05", "shift": "night", "unit": "К-08", "km": 30.0, "area_m2": 5000, "trips": 4, "tons": 9.0},
            {"day": "2026-12-06", "shift": "day", "unit": "К-07", "km": 20.0, "area_m2": 4000, "trips": 3, "tons": 6.0},
        ]
        for entry in entries:
            assert api.post("/api/admin/park/work", headers=HEAD, json=entry).status_code == 200

        # машина должна быть в парке
        assert api.post("/api/admin/park/work", headers=HEAD, json={
            "day": "2026-12-06", "unit": "НЕТ-1",
        }).status_code == 422

        report = api.get("/api/admin/analytics?days=365", headers=HEAD).json()
        work = report["work"]
        assert work["km_total"] == 92.5
        assert work["area_total"] == 17000
        assert work["trips_total"] == 13
        assert work["tons_total"] == 27.5
        assert work["units_worked"] == 2

        kamaz = next(row for row in work["by_kind"] if row["kind"] == "kamaz")
        assert kamaz["area"] == 17000
        assert kamaz["fleet"] == 3
        assert kamaz["area_per_unit"] > 0

        shifts = {row["shift"]: row for row in work["by_shift"]}
        assert shifts["day"]["km"] == 62.5
        assert shifts["night"]["km"] == 30.0

        assert report["fleet"]["readiness_pct"] == 80
        assert report["brigades"]["people"] == 7


def test_closed_ticket_sets_closed_at():
    """Срок ответа считается только если у закрытой заявки есть время закрытия."""
    with client() as api:
        ticket = api.post("/api/public/report", json={
            "receipt": str(uuid.uuid4()), "email": "test@example.org", "street": "улица Тестовая", "text": "Не убран двор у дома",
            "lat": 55.08, "lon": 38.78,
        })
        assert ticket.status_code == 200
        number = ticket.json()["id"]
        listed = api.get("/api/admin/tickets", headers=HEAD).json()
        item = next(row for row in listed["items"] if row["id"] == number)

        assert api.put(f"/api/admin/tickets/{number}", headers=HEAD, json={
            "status": "closed", "text": "Убрали", "version": item["version"],
            "email_to": item["email"],
        }).status_code == 200

        listed = api.get("/api/admin/tickets", headers=HEAD).json()
        item = next(row for row in listed["items"] if row["id"] == number)
        assert item.get("closed_at")


def test_fleet_delete_guard():
    """Машину с историей смен удалять нельзя — иначе аналитика поедет."""
    with client() as api:
        assert api.post("/api/admin/park/fleet", headers=HEAD, json={
            "id": "D-1", "kind": "loader", "status": "ready",
        }).status_code == 200
        assert api.post("/api/admin/park/work", headers=HEAD, json={
            "day": "2026-12-05", "shift": "day", "unit": "D-1", "km": 5.0,
        }).status_code == 200

        blocked = api.delete("/api/admin/park/fleet/D-1", headers=HEAD)
        assert blocked.status_code == 409

        cleared = api.delete("/api/admin/park/work/D-1", headers=HEAD)
        assert cleared.status_code == 200
        assert cleared.json()["deleted"] == 1

        assert api.delete("/api/admin/park/fleet/D-1", headers=HEAD).status_code == 200