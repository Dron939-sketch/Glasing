# -*- coding: utf-8 -*-
"""Базовые тесты публичного API.

Проверяем то, что легко сломать незаметно: публичные ответы, отказ без токена,
ограничение частоты и отдачу статики. Тесты поднимают приложение на временной
базе, поэтому не трогают рабочие данные.
"""

import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# До импорта приложения: своя база и демо-режим, без внешних сервисов.
_tmp = tempfile.mkdtemp(prefix="uborka-test-")
os.environ["DISPATCH_DB"] = str(Path(_tmp) / "dispatch.sqlite3")
os.environ["DATA_MODE"] = "demo"
os.environ["DISPATCH_ADMIN_KEY"] = "test-key"

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as test_client:
        yield test_client


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200


def test_public_map_returns_demo(client):
    response = client.get("/api/public/map")
    assert response.status_code == 200
    data = response.json()
    assert data["mode"] == "demo"
    assert isinstance(data["vehicles"], list)


def test_public_summary(client):
    response = client.get("/api/public/summary")
    assert response.status_code == 200
    assert "streets_total" in response.json()


def test_public_dispatch_list(client):
    response = client.get("/api/public/dispatch")
    assert response.status_code == 200
    assert isinstance(response.json().get("items"), list)


def test_admin_requires_token(client):
    response = client.get("/api/admin/tickets")
    assert response.status_code in (401, 403)


def test_admin_accepts_token(client):
    response = client.get(
        "/api/admin/tickets",
        headers={"Authorization": "Bearer test-key"},
    )
    assert response.status_code == 200


def test_report_rejects_empty(client):
    response = client.post("/api/public/report", json={})
    assert response.status_code == 422


def test_map_static_is_served(client):
    response = client.get("/atlas/index.html")
    assert response.status_code == 200
    assert "Уборка" in response.text or "Коломна" in response.text


def test_rate_limit_blocks_flood():
    from limits import make_limiter

    limiter = make_limiter(limit=3, window_seconds=60)
    assert limiter("1.2.3.4") is True
    assert limiter("1.2.3.4") is True
    assert limiter("1.2.3.4") is True
    assert limiter("1.2.3.4") is False, "четвёртый запрос должен быть отклонён"
    assert limiter("5.6.7.8") is True, "другой адрес не страдает"


def test_rate_limit_window_expires():
    import time

    from limits import make_limiter

    limiter = make_limiter(limit=1, window_seconds=0.2)
    assert limiter("a") is True
    assert limiter("a") is False
    time.sleep(0.25)
    assert limiter("a") is True, "после окна счётчик должен обнулиться"


class _Req:
    """Минимальный запрос для client_key: заголовки и адрес соединения."""

    def __init__(self, headers=None, host="10.0.0.1"):
        self.headers = {k.lower(): v for k, v in (headers or {}).items()}
        self.client = type("C", (), {"host": host})()


def test_client_key_uses_proxy_address():
    from limits import client_key

    # Прокси Amvera дописывает настоящий адрес в конец X-Forwarded-For.
    assert client_key(_Req({"X-Forwarded-For": "203.0.113.7"})) == "203.0.113.7"
    # Левые элементы житель может подставить сам — их не берём.
    assert client_key(_Req({"X-Forwarded-For": "1.1.1.1, 203.0.113.7"})) == "203.0.113.7"
    assert client_key(_Req({"X-Real-IP": "198.51.100.2"})) == "198.51.100.2"
    assert client_key(_Req()) == "10.0.0.1"


def test_rate_limit_is_per_resident_behind_proxy(client):
    # Все запросы приходят с адреса прокси; жители различаются заголовком.
    main.WRITE_LIMIT.reset()
    try:
        for _ in range(20):
            client.post("/api/public/report", json={}, headers={"X-Forwarded-For": "203.0.113.1"})
        blocked = client.post("/api/public/report", json={}, headers={"X-Forwarded-For": "203.0.113.1"})
        other = client.post("/api/public/report", json={}, headers={"X-Forwarded-For": "203.0.113.2"})
        assert blocked.status_code == 429
        assert other.status_code != 429, "лимит одного жителя не должен закрывать запись другим"
    finally:
        main.WRITE_LIMIT.reset()


def test_follow_site_is_rate_limited(client):
    # Подписка шлёт письмо на введённый адрес — без лимита это рассылка спама.
    main.WRITE_LIMIT.reset()
    try:
        codes = [client.post("/api/public/sites/999999/follow", json={"email": f"a{i}@example.com"},
                             headers={"X-Forwarded-For": "203.0.113.9"}).status_code for i in range(21)]
        assert codes[-1] == 429
        assert 429 not in codes[:20]
    finally:
        main.WRITE_LIMIT.reset()


def test_map_page_is_revalidated(client):
    # Страница ссылается на all.js?v=…; закешированная на неделю, она неделю
    # держала бы жителей на старой версии карты.
    for path in ("/atlas/", "/atlas/index.html"):
        response = client.get(path, headers={"Accept-Encoding": "gzip"})
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-cache", path
