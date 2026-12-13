# -*- coding: utf-8 -*-
"""Своя техника жителей: заявка → проверка диспетчером → на линии → карта.

Главное, что проверяем: на публичной карте нет телефона и описания техники,
неподтверждённая техника не может передавать положение, а снятая с линии —
исчезает с карты.
"""

import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

if "DISPATCH_DB" not in os.environ:
    _tmp = tempfile.mkdtemp(prefix="uborka-test-")
    os.environ["DISPATCH_DB"] = str(Path(_tmp) / "dispatch.sqlite3")
os.environ.setdefault("DATA_MODE", "demo")
os.environ.setdefault("DISPATCH_ADMIN_KEY", "test-key")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

ADMIN = {"Authorization": "Bearer " + os.environ["DISPATCH_ADMIN_KEY"]}
KOLOMNA = {"lat": 55.09, "lon": 38.77}
APPLICATION = {"kind": "tractor", "name": "Сосед Петрович", "machine": "МТЗ-82 с отвалом",
               "phone": "+7 900 000-00-00", "area": "Колычёво, улица Мира", "tracker": "",
               "consent": True}


@pytest.fixture()
def client():
    main.WRITE_LIMIT.reset()
    with TestClient(main.app) as test_client:
        yield test_client
    main.WRITE_LIMIT.reset()


def _admin_id(client, secret_name):
    items = client.get("/api/admin/owners", headers=ADMIN).json()["items"]
    return next(i["id"] for i in items if i["name"] == secret_name)


def test_full_flow_and_privacy(client):
    secret = str(uuid4())
    app = dict(APPLICATION, name="Петрович " + secret[:4])
    assert client.put(f"/api/owner/{secret}/apply", json=app).status_code == 200
    assert client.get(f"/api/owner/{secret}").json()["state"] == "pending"

    # До подтверждения положение не принимаем.
    assert client.put(f"/api/owner/{secret}/position", json=KOLOMNA).status_code == 409

    number = _admin_id(client, app["name"])
    queue = client.get("/api/admin/owners", headers=ADMIN).json()["items"]
    mine = next(i for i in queue if i["id"] == number)
    assert mine["phone"] == app["phone"], "диспетчеру нужен телефон"

    assert client.put(f"/api/admin/owners/{number}", json={"decision": "approved"}, headers=ADMIN).status_code == 200
    assert client.put(f"/api/owner/{secret}/position", json=KOLOMNA).json() == {"saved": True}
    # Повтор чаще 15 секунд не пишется, но и не ошибка.
    assert client.put(f"/api/owner/{secret}/position", json=KOLOMNA).json() == {"saved": False}

    public = client.get("/api/public/owners").json()["items"]
    shown = next(i for i in public if i["name"] == app["name"])
    assert shown["kind"] == "tractor"
    for private in ("phone", "machine", "tracker", "area", "secret", "note"):
        assert private not in shown, private
    assert app["phone"] not in str(public)

    # Сошёл с линии — пропал с карты.
    assert client.delete(f"/api/owner/{secret}/position").status_code == 200
    assert all(i["name"] != app["name"] for i in client.get("/api/public/owners").json()["items"])

    # Удалил заявку — данных нет.
    assert client.delete(f"/api/owner/{secret}").status_code == 200
    assert client.get(f"/api/owner/{secret}").status_code == 404
    assert all(i["id"] != number for i in client.get("/api/admin/owners", headers=ADMIN).json()["items"])


def test_pause_takes_machine_off_map(client):
    secret = str(uuid4())
    app = dict(APPLICATION, name="Пауза " + secret[:4])
    client.put(f"/api/owner/{secret}/apply", json=app)
    number = _admin_id(client, app["name"])
    client.put(f"/api/admin/owners/{number}", json={"decision": "approved"}, headers=ADMIN)
    client.put(f"/api/owner/{secret}/position", json=KOLOMNA)
    assert any(i["name"] == app["name"] for i in client.get("/api/public/owners").json()["items"])
    client.put(f"/api/admin/owners/{number}", json={"decision": "paused", "note": "Ждём документы"}, headers=ADMIN)
    assert all(i["name"] != app["name"] for i in client.get("/api/public/owners").json()["items"])
    assert client.put(f"/api/owner/{secret}/position", json=KOLOMNA).status_code == 409


def test_rejection_needs_reason_and_allows_new_application(client):
    secret = str(uuid4())
    app = dict(APPLICATION, name="Отказ " + secret[:4])
    client.put(f"/api/owner/{secret}/apply", json=app)
    number = _admin_id(client, app["name"])
    assert client.put(f"/api/admin/owners/{number}", json={"decision": "rejected"}, headers=ADMIN).status_code == 422
    client.put(f"/api/admin/owners/{number}", json={"decision": "rejected", "note": "Нет отвала"}, headers=ADMIN)
    status = client.get(f"/api/owner/{secret}").json()
    assert status["state"] == "rejected" and status["note"] == "Нет отвала"
    client.put(f"/api/owner/{secret}/apply", json=dict(app, machine="МТЗ-82, отвал поставил"))
    assert client.get(f"/api/owner/{secret}").json()["state"] == "pending"


def test_validation(client):
    secret = str(uuid4())
    assert client.put(f"/api/owner/{secret}/apply", json=dict(APPLICATION, consent=False)).status_code == 422
    assert client.put(f"/api/owner/{secret}/apply", json=dict(APPLICATION, phone="позвоните мне")).status_code == 422
    assert client.put(f"/api/owner/{secret}/apply", json=dict(APPLICATION, kind="tank")).status_code == 422
    assert client.put("/api/owner/not-a-uuid/apply", json=APPLICATION).status_code == 422
    assert client.get("/api/admin/owners").status_code in (401, 403)


def test_position_outside_district_rejected(client):
    secret = str(uuid4())
    app = dict(APPLICATION, name="Москва " + secret[:4])
    client.put(f"/api/owner/{secret}/apply", json=app)
    number = _admin_id(client, app["name"])
    client.put(f"/api/admin/owners/{number}", json={"decision": "approved"}, headers=ADMIN)
    assert client.put(f"/api/owner/{secret}/position", json={"lat": 55.75, "lon": 37.6}).status_code == 422


def test_position_pings_are_not_counted_by_write_limit(client):
    secret = str(uuid4())
    app = dict(APPLICATION, name="Линия " + secret[:4])
    client.put(f"/api/owner/{secret}/apply", json=app)
    number = _admin_id(client, app["name"])
    client.put(f"/api/admin/owners/{number}", json={"decision": "approved"}, headers=ADMIN)
    codes = {client.put(f"/api/owner/{secret}/position", json=KOLOMNA).status_code for _ in range(30)}
    assert codes == {200}

