"""
Уборка рядом — публичный API.

Два режима:
  demo — отдаёт встроенные данные, без Traccar и без Postgres;
  live — читает план из Postgres и позиции из Traccar.
"""
import os
from datetime import date, datetime
from typing import List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Источники для CORS: по умолчанию любые (карта публичная), но список можно
# сузить переменной CORS_ORIGINS через запятую.
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"]

DATA_MODE = os.getenv("DATA_MODE", "demo").lower()
TRACCAR_URL = os.getenv("TRACCAR_URL", "")
TRACCAR_USER = os.getenv("TRACCAR_USER", "admin")
TRACCAR_PASSWORD = os.getenv("TRACCAR_PASSWORD", "admin")

app = FastAPI(title="Уборка рядом", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Публичные ручки принимают фотографии до 4 МБ. Без ограничения один скрипт
# заполнит диск за минуты: 20 записей за 10 минут с одного адреса.
# Админские ручки не считаем — они закрыты токеном.
from limits import client_key, make_limiter  # noqa: E402

WRITE_LIMIT = make_limiter(limit=20, window_seconds=600)
# Подписка на участок и управление ею отправляют письма на введённый адрес:
# без лимита скрипт рассылал бы их с почты сервиса на чужие ящики.
LIMITED_PREFIXES = ("/api/public/report", "/api/volunteer/", "/api/owner/",
                    "/api/public/sites/", "/api/public/subscriptions/")
# Положение техники на линии приходит раз в полминуты — под общий лимит
# оно не подходит; частоту записи ограничивает сама ручка (owners.py).
UNLIMITED_SUFFIXES = ("/position",)


@app.middleware("http")
async def throttle_writes(request, call_next):
    path = request.url.path
    if (request.method in ("POST", "PUT", "PATCH", "DELETE") and path.startswith(LIMITED_PREFIXES)
            and not path.endswith(UNLIMITED_SUFFIXES)):
        if not WRITE_LIMIT(client_key(request)):
            from fastapi.responses import JSONResponse

            return JSONResponse(
                {"detail": "Слишком много запросов. Попробуйте через несколько минут."},
                status_code=429,
            )
    return await call_next(request)


# ---------- модели ----------
class Vehicle(BaseModel):
    id: str
    kind: str = "snowplow"
    name: str
    lat: float
    lon: float
    heading: float = 0
    speed: float = 0
    status: str = "working"


class PlanItem(BaseModel):
    date: str
    time_from: str = ""
    time_to: str = ""
    brigade: Optional[int] = None
    status: str = "planned"


class HistoryItem(BaseModel):
    date: str
    time: str = ""
    brigade: str = ""
    done: bool = True
    note: str = ""


class Street(BaseModel):
    id: str
    name: str
    district: str = ""
    coords: List[List[float]] = []
    plan: Optional[PlanItem] = None
    history: List[HistoryItem] = []


class Brigades(BaseModel):
    total: int = 5
    busy: int = 4
    # Процент загрузки — главный показатель для жителя: «работают все или
    # половина». Взято из CompassAVL: администрация показывает не только
    # где техника, но и насколько загружен парк.
    utilization_pct: int = 80


class Summary(BaseModel):
    """Публичная сводка «за сутки» — что видит житель на первом экране."""
    streets_total: int = 0
    streets_done: int = 0
    streets_planned: int = 0
    streets_missed: int = 0
    vehicles_on_line: int = 0
    complaints_open: int = 0


class MapData(BaseModel):
    mode: str = "demo"
    city: str = "Коломна"
    vehicles: List[Vehicle] = []
    streets: List[Street] = []
    brigades: Brigades = Brigades()
    summary: Optional[Summary] = None


# ---------- демо-данные ----------
DEMO = MapData(
    mode="demo",
    vehicles=[
        Vehicle(id="v1", kind="snowplow", name="Снегоуборщик №3", lat=55.0812, lon=38.7801, heading=240, speed=12),
        Vehicle(id="v2", kind="loader", name="Погрузчик №7", lat=55.0771, lon=38.7745, heading=80, speed=4, status="loading"),
        Vehicle(id="v3", kind="snowplow", name="Снегоуборщик №12", lat=55.0833, lon=38.7855, heading=15, speed=9),
    ],
    streets=[
        Street(
            id="st1", name="ул. Ленина", district="Центр",
            coords=[[55.0808, 38.7790], [55.0812, 38.7815]],
            plan=PlanItem(date="2026-12-05", time_from="10:00", time_to="12:00", brigade=3, status="in_progress"),
            history=[
                HistoryItem(date="2026-12-04", time="07:20", brigade="№3"),
                HistoryItem(date="2026-12-02", time="06:50", brigade="№5"),
                HistoryItem(date="2026-11-30", time="19:10", brigade="№2", done=False, note="перенесено"),
            ],
        ),
        Street(
            id="st2", name="ул. Гагарина", district="Центр",
            coords=[[55.0790, 38.7755], [55.0801, 38.7767]],
            plan=PlanItem(date="2026-12-05", time_from="13:00", time_to="15:00", brigade=1, status="planned"),
            history=[HistoryItem(date="2026-12-03", time="16:40", brigade="№1")],
        ),
        Street(
            id="st3", name="ул. Октябрьской Революции", district="Заречье",
            coords=[[55.0760, 38.7700], [55.0778, 38.7722]],
            plan=PlanItem(date="2026-12-05", time_from="08:00", time_to="09:30", brigade=4, status="planned"),
            history=[
                HistoryItem(date="2026-12-03", time="08:15", brigade="№4"),
                HistoryItem(date="2026-12-01", time="07:05", brigade="№4"),
            ],
        ),
    ],
    brigades=Brigades(total=5, busy=4, utilization_pct=80),
    summary=Summary(
        streets_total=3,
        streets_done=1,
        streets_planned=2,
        streets_missed=1,
        vehicles_on_line=3,
        complaints_open=1,
    ),
)




# ---------- публичный API ----------
@app.get("/health")
def health():
    return {"status": "ok", "mode": DATA_MODE, "time": datetime.now().isoformat()}


@app.get("/api/public/map", response_model=MapData)
def public_map():
    if DATA_MODE == "live":
        return _live_map()
    return DEMO


@app.get("/api/public/summary", response_model=Summary)
def public_summary():
    """Публичная сводка: сколько улиц в плане, сколько убрано, загрузка парка.
    Отдельным эндпоинтом, чтобы витрина могла обновлять цифры без карты.
    """
    if DATA_MODE == "live":
        # В live считаем по плану из БД; пока — демо-цифры.
        return DEMO.summary or Summary()
    return DEMO.summary or Summary()


@app.get("/api/public/street", response_model=Street)
def public_street(name: str):
    for s in (DEMO.streets if DATA_MODE != "live" else []):
        if name.lower() in s.name.lower():
            return s
    raise HTTPException(404, "street not found")


# ---------- live: Traccar ----------
def _live_map() -> MapData:
    """Позиции из Traccar + план из БД (пока заглушка, план — из DEMO)."""
    vehicles = DEMO.vehicles
    if TRACCAR_URL:
        try:
            import urllib.request
            import base64
            import json

            auth = base64.b64encode(f"{TRACCAR_USER}:{TRACCAR_PASSWORD}".encode()).decode()
            req = urllib.request.Request(
                TRACCAR_URL.rstrip("/") + "/api/positions",
                headers={"Authorization": "Basic " + auth},
            )
            raw = json.loads(urllib.request.urlopen(req, timeout=10).read().decode())
            vehicles = [
                Vehicle(
                    id=str(p.get("deviceId")),
                    kind="snowplow",
                    name=str(p.get("deviceId")),
                    lat=float(p["latitude"]),
                    lon=float(p["longitude"]),
                    heading=float(p.get("course", 0) or 0),
                    speed=float(p.get("speed", 0) or 0),
                )
                for p in raw
            ]
        except Exception:
            pass
    return MapData(
        mode="live",
        city=DEMO.city,
        vehicles=vehicles,
        streets=DEMO.streets,
        brigades=DEMO.brigades,
    )

from dispatch import router as dispatch_router
app.include_router(dispatch_router)
from tickets import router as tickets_router
app.include_router(tickets_router)
from sites_service import router as sites_router
app.include_router(sites_router)
from visits import router as visits_router
app.include_router(visits_router)
from owners import router as owners_router  # noqa: E402

app.include_router(owners_router)
from operations import router as operations_router
import routing  # Registers road planning on the private operations router.
app.include_router(operations_router)
from park import router as park_router
app.include_router(park_router)


# Single-container deployment serves the map and its API on the same origin.
from pathlib import Path
from fastapi.staticfiles import StaticFiles
web_root = Path(__file__).resolve().parent.parent / "frontend"
if web_root.is_dir():
    from fastapi.responses import RedirectResponse, FileResponse
    from fastapi import Request
    import mimetypes

    @app.get("/", include_in_schema=False)
    def resident_home():
        return RedirectResponse("/atlas/", status_code=307)

    def cache_control(name: str, default: str) -> str:
        """HTML — только с проверкой у сервера, остальное — по default.

        Страница несёт ссылку на all.js?v=…: если браузер неделю держит саму
        страницу, новая версия карты до жителя не доходит неделю, сколько бы
        раз ни менялся ?v. С no-cache браузер каждый раз спрашивает ETag и
        при неизменной странице получает короткий ответ 304.
        """
        return "no-cache" if name.endswith(".html") else default

    # Тяжёлые файлы отдаём заранее сжатыми: tools/precompress.py кладёт рядом
    # geography.js.gz. Сжатие на лету на слабом CPU стоило десятки секунд,
    # готовый .gz отдаётся как есть.
    @app.get("/atlas/{filename}", include_in_schema=False)
    def atlas_asset(filename: str, request: Request):
        if "/" in filename or "\\" in filename or filename.startswith("."):
            raise HTTPException(status_code=404)
        path = (web_root / "atlas" / filename).resolve()
        if not path.is_file() or web_root.resolve() not in path.parents:
            raise HTTPException(status_code=404)
        packed = path.with_name(path.name + ".gz")
        accepts_gzip = "gzip" in (request.headers.get("accept-encoding") or "").lower()
        media = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        headers = {"Vary": "Accept-Encoding"}
        if accepts_gzip and packed.is_file():
            headers["Content-Encoding"] = "gzip"
            headers["Cache-Control"] = cache_control(filename, "public, max-age=604800")
            return FileResponse(str(packed), media_type=media, headers=headers)
        headers["Cache-Control"] = cache_control(filename, "public, max-age=3600")
        return FileResponse(str(path), media_type=media, headers=headers)

    # Всё текстовое отдаём заранее сжатым: замер показал, что leaflet.js
    # (148 КБ), all.css и HTML уходили без сжатия — это лишние ~180 КБ на
    # первом экране. tools/precompress.py кладёт рядом .gz, здесь отдаём его.
    TEXT_SUFFIXES = (".js", ".css", ".html", ".json", ".svg")

    @app.middleware("http")
    async def serve_precompressed(request, call_next):
        if request.method != "GET":
            return await call_next(request)
        if "gzip" not in (request.headers.get("accept-encoding") or "").lower():
            return await call_next(request)
        path = request.url.path
        rel = path + "index.html" if path.endswith("/") else path
        if not rel.endswith(TEXT_SUFFIXES):
            return await call_next(request)
        try:
            candidate = (web_root / rel.lstrip("/")).resolve()
        except (OSError, ValueError):
            return await call_next(request)
        if candidate != web_root and web_root.resolve() not in candidate.parents:
            return await call_next(request)
        packed = candidate.with_name(candidate.name + ".gz")
        if not packed.is_file():
            return await call_next(request)
        media = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        return FileResponse(
            str(packed),
            media_type=media,
            headers={
                "Content-Encoding": "gzip",
                "Vary": "Accept-Encoding",
                "Cache-Control": cache_control(candidate.name, "public, max-age=604800"),
            },
        )

    app.mount("/", StaticFiles(directory=web_root, html=True), name="frontend")
