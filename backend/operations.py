"""Private shift records and measured productivity. Instants are stored as UTC seconds."""
import base64
import json
import math
import os
from datetime import datetime, timezone, timedelta
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from dispatch import authorize, database

router = APIRouter(prefix="/api/admin/operations", dependencies=[Depends(authorize)])
MSK = timezone(timedelta(hours=3), "МСК")
def local(t):
    return datetime.fromtimestamp(t, MSK).isoformat() if t is not None else None

def distance(a,b,c,d):
    dy,dx=math.radians(c-a),math.radians(d-b)
    h=math.sin(dy/2)**2+math.cos(math.radians(a))*math.cos(math.radians(c))*math.sin(dx/2)**2
    return 12742000*math.asin(math.sqrt(min(1,h)))

def schema(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS driver_shifts(id TEXT PRIMARY KEY, driver TEXT NOT NULL, device INTEGER NOT NULL,
      start REAL NOT NULL, finish REAL NOT NULL, area REAL, synced REAL);
    CREATE TABLE IF NOT EXISTS driver_fixes(shift TEXT REFERENCES driver_shifts(id), stamp REAL,lat REAL,lon REAL,
      PRIMARY KEY(shift,stamp));
    CREATE INDEX IF NOT EXISTS driver_shift_dates ON driver_shifts(start,finish);
    """)
class Shift(BaseModel):
    driver: str=Field(min_length=1,max_length=100,pattern=r"\S")
    device: int=Field(gt=0)
    start: AwareDatetime
    finish: AwareDatetime
    area: float|None=Field(default=None,ge=0,le=10000000)

@router.put("/shifts/{identity}")
def save_shift(identity:UUID, shift:Shift):
    start,end=shift.start.timestamp(),shift.finish.timestamp()
    if not 0<end-start<=86400 or end>datetime.now().timestamp()+60:
        raise HTTPException(422,"Введите завершённую смену продолжительностью до 24 часов.")
    driver=shift.driver.strip()
    with database() as db:
        schema(db);db.execute("BEGIN IMMEDIATE")
        existing=db.execute("SELECT driver,device,start,finish FROM driver_shifts WHERE id=?",(str(identity),)).fetchone()
        if existing and tuple(existing)!=(driver,shift.device,start,end):
            raise HTTPException(409,"Идентификатор уже относится к другой смене.")
        if db.execute("SELECT 1 FROM driver_shifts WHERE id<>? AND (device=? OR driver=?) AND start<? AND finish>?",
                      (str(identity),shift.device,driver,end,start)).fetchone():
            raise HTTPException(409,"Смена пересекается с другой сменой этого водителя или машины.")
        db.execute("""INSERT INTO driver_shifts(id,driver,device,start,finish,area) VALUES(?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET area=excluded.area""",(str(identity),driver,shift.device,start,end,shift.area))
    return {"id":str(identity),"gps_configured":all(os.getenv(k) for k in ("TRACCAR_URL","TRACCAR_USER","TRACCAR_PASSWORD"))}

def load_positions(device,start,end):
    base=os.environ.get("TRACCAR_URL","").rstrip("/")
    user,password=os.environ.get("TRACCAR_USER"),os.environ.get("TRACCAR_PASSWORD")
    if not all((base,user,password)):raise HTTPException(503,"Источник GPS Traccar не настроен.")
    auth=base64.b64encode(f"{user}:{password}".encode()).decode()
    args={"deviceId":device,"from":local(start),"to":local(end),"limit":1000}
    fixes={}
    for offset in range(0,100000,1000):
        req=Request(base+"/api/positions?"+urlencode(dict(args,offset=offset)),headers={"Authorization":"Basic "+auth})
        try:
            with urlopen(req,timeout=12) as response: rows=json.load(response)
            if not isinstance(rows,list):raise ValueError()
            for p in rows:
                if p.get("deviceId")!=device or not p.get("valid"):continue
                stamp=datetime.fromisoformat(p["fixTime"].replace("Z","+00:00"))
                lat,lon=float(p["latitude"]),float(p["longitude"])
                if stamp.utcoffset() is not None and start<=stamp.timestamp()<=end and -90<=lat<=90 and -180<=lon<=180:
                    fixes[stamp.timestamp()]=(lat,lon)
        except (OSError,ValueError,TypeError,KeyError) as exc:
            raise HTTPException(502,"Не удалось загрузить историю GPS. Прежние измерения сохранены.") from exc
        if len(rows)<1000:return fixes
    raise HTTPException(502,"Источник вернул слишком много точек для одной смены.")

@router.post("/shifts/{identity}/sync")
def sync(identity:UUID):
    key=str(identity)
    with database() as db:
        schema(db);s=db.execute("SELECT * FROM driver_shifts WHERE id=?",(key,)).fetchone()
    if not s:raise HTTPException(404,"Смена не найдена.")
    fixes=load_positions(s["device"],s["start"],s["finish"])
    with database() as db:
        db.executemany("INSERT OR REPLACE INTO driver_fixes VALUES(?,?,?,?)",[(key,t,*pt) for t,pt in fixes.items()])
        db.execute("UPDATE driver_shifts SET synced=? WHERE id=?",(datetime.now().timestamp(),key))
    return {"received":len(fixes)}

def measures(s,points):
    moving=observed=meters=0.
    peak_moving=0.0
    first=last=None
    for a,b in zip(points,points[1:]):
        dt=b[0]-a[0]
        if not 0<dt<=300:continue
        m=distance(a[1],a[2],b[1],b[2]);speed=m/dt*3.6
        if speed>100:continue
        observed+=dt
        if speed>=2:
            moving+=dt;meters+=m
            day=datetime.fromtimestamp(a[0],MSK).replace(hour=0,minute=0,second=0,microsecond=0)
            if day.weekday()<5:
                for lo,hi in ((7,10),(17,20)):
                    peak_moving+=max(0,min(b[0],day.replace(hour=hi).timestamp())-max(a[0],day.replace(hour=lo).timestamp()))
            if first is None:first=a[0]
            last=b[0]
    duration=s["finish"]-s["start"]
    return dict(id=s["id"],driver=s["driver"],device=s["device"],start=local(s["start"]),finish=local(s["finish"]),
                first_movement=local(first),last_movement=local(last),duration_seconds=duration,
                peak_moving_seconds=peak_moving,samples=len(points),observed_seconds=observed,moving_seconds=moving,stationary_seconds=observed-moving,
                unknown_seconds=duration-observed,km=round(meters/1000,3) if observed else None,
                moving_kmh=round(meters*3.6/moving,2) if moving else None,
                area_m2=s["area"],m2_per_shift_hour=round(s["area"]*3600/duration,1) if s["area"] is not None else None)
@router.get("/shifts")
def shifts(driver:str=""):
    with database() as db:
        schema(db)
        rows=db.execute("SELECT * FROM driver_shifts WHERE (?='' OR driver=?) ORDER BY start DESC LIMIT 250",(driver,driver)).fetchall()
        items=[measures(s,db.execute("SELECT stamp,lat,lon FROM driver_fixes WHERE shift=? ORDER BY stamp",(s["id"],)).fetchall()) for s in rows]
    groups={}
    for item in items:
        group=groups.setdefault(item["driver"],dict(shifts=0,km=0,moving=0,area=0,confirmed_seconds=0))
        group["shifts"]+=1
        group["km"]+=item["km"] or 0
        group["moving"]+=item["moving_seconds"]
        if item["area_m2"] is not None:
            group["area"]+=item["area_m2"]
            group["confirmed_seconds"]+=item["duration_seconds"]
    drivers=[dict(driver=name,shifts=g["shifts"],
                  moving_kmh=round(g["km"]*3600/g["moving"],2) if g["moving"] else None,
                  m2_per_shift_hour=round(g["area"]*3600/g["confirmed_seconds"],1) if g["confirmed_seconds"] else None)
             for name,g in groups.items()]
    return {"timezone":"Europe/Moscow","items":items,"drivers":drivers}
