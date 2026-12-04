# Архитектура

## Принцип: факт и план — разные вещи

Ни одно открытое решение не показывает **план** уборки. Traccar и аналоги знают, где машина и где она была — то есть **факт**. План («в четверг улица Ленина, 10:00–12:00, бригада №3») — внутренние данные города, и его надо вести отдельно.

Поэтому карта жителя — это **два слоя**:

| Слой | Источник | Что отвечает |
|---|---|---|
| План | свой backend | «когда уберут мою улицу» |
| Факт | Traccar | «где техника сейчас» |
| История | Traccar | «когда убирали мою улицу» |

Обещание проверяется: житель видит план и видит, что на самом деле приехало.

## Компоненты

```
Трекеры (GT06 / Teltonika / Wialon IPS)
        │
        ▼
   Traccar:5013 ── приём, история позиций
        │
        ├── Traccar REST API (/api/positions, /api/reports)
        │
        ▼
   PostgreSQL
        ├── схема traccar (позиции, устройства)
        └── схема uborka (план, бригады, жалобы, улицы)
        │
        ▼
   FastAPI backend:8000
        ├── GET /api/public/map      — всё для карты одним запросом
        ├── GET /api/public/street   — история по адресу
        ├── POST /api/public/report  — жалоба жителя
        └── admin: план, бригады, ответы на жалобы
        │
        ▼
   Frontend:8080 — Leaflet, без сборки, один HTML
```

### Почему Traccar, а не свой приём

Приём GPS — не «написать код», а «отладить протоколы». Traccar поддерживает hundreds моделей трекеров. Своими руками — годы. Здесь берём зрелое.

### Почему Leaflet, а не готовая админка Traccar

Интерфейс Traccar говорит «device-7, 42 км/ч». Жителю нужно «снегоуборщик на улице Ленина, план 10:00–12:00». Это другой продукт.

## Модель данных (схема uborka)

```sql
-- Улица — единица уборки
CREATE TABLE street (
    id          serial PRIMARY KEY,
    name        text NOT NULL,
    district    text,
    geom        geometry(LineString, 4326)
);

-- План на дату
CREATE TABLE plan_entry (
    id          serial PRIMARY KEY,
    street_id   int REFERENCES street(id),
    date        date NOT NULL,
    time_from   time,
    time_to     time,
    brigade_id  int,
    status      text DEFAULT 'planned'   -- planned | in_progress | done | failed
);

-- Бригада
CREATE TABLE brigade (
    id       serial PRIMARY KEY,
    name     text,
    kind     text,          -- snowplow | loader | hand
    active   boolean DEFAULT true
);

-- Жалоба жителя
CREATE TABLE complaint (
    id          serial PRIMARY KEY,
    created_at  timestamptz DEFAULT now(),
    street_id   int REFERENCES street(id),
    lat         double precision,
    lon         double precision,
    text        text,
    photo_url   text,
    status      text DEFAULT 'new'   -- new | checking | answered | closed
);
```

## API

### Публичный (без авторизации)

```
GET  /api/public/map?bbox=...
     → { vehicles: [...], plan: [...], brigades: {...}, warnings: [...] }

GET  /api/public/street?name=ул. Ленина
     → { plan: [...], history: [...] }   — когда убирали, по факту

POST /api/public/report
     { lat, lon, street, text } → { id, status: "new" }
```

### Админ (токен)

```
GET  /api/admin/plan?date=2026-12-05
POST /api/admin/plan
PUT  /api/admin/plan/{id}/status
GET  /api/admin/complaints?status=new
```

## Демо-режим

`DATA_MODE=demo` — карта работает без трекеров и без Traccar: позиции машин генерируются по маршрутам улиц, план берётся из seed-данных. Это нужно, чтобы показывать продукт до подключения техники.

`DATA_MODE=live` — данные из Traccar.

## Безопасность

- Публичный API отдаёт **только** позиции техники и план. Персональных данных нет.
- Трекеры не публикуются: только те, что помечены «на линии».
- Жалобы принимаются без регистрации, но с rate-limit по IP.
- Админ — токен в заголовке `X-Admin-Token`.
