"""Dispatch route estimates on a directed OSM road graph, with local restrictions."""
from collections import defaultdict
from datetime import datetime, timedelta
from functools import lru_cache
import gzip
import heapq
import json
from pathlib import Path
from typing import Literal
from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from operations import MSK, database, distance, router
from district import inside

SPEED={"motorway":55,"trunk":50,"primary":35,"secondary":30,"tertiary":27,"residential":18,"unclassified":18,"living_street":10}
@lru_cache(maxsize=1)
def graph():
    with gzip.open(Path(__file__).with_name("dispatch-roads.json.gz"),"rt",encoding="utf8") as f:
        points,ways=json.load(f)
    points={int(i):p for i,p in points.items()}
    edges=defaultdict(list);names=set();bridges=set()
    for name,road,oneway,movable,ids in ways:
        if name:names.add(name)
        if movable and name:bridges.add(name)
        for a,b in zip(ids,ids[1:]):
            if a==b:continue
            m=distance(*points[a],*points[b])
            if not m:continue
            edge=(m,name,road,movable)
            edges[a].append((b,*edge))
            if not oneway:edges[b].append((a,*edge))
    return points,edges,names,bridges

def rules_schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS traffic_rules(name TEXT, start REAL, finish REAL, mode TEXT, note TEXT,
                    PRIMARY KEY(name,start))""")

class Rule(BaseModel):
    name:str=Field(min_length=1,max_length=200)
    start:AwareDatetime
    finish:AwareDatetime
    mode:Literal["closed","slow","open"]
    note:str=Field(min_length=2,max_length=200)

@router.put("/traffic")
def set_rule(r:Rule):
    if r.finish<=r.start or r.name not in graph()[2]:raise HTTPException(422,"Проверьте название и период ограничения.")
    with database() as db:
        rules_schema(db);db.execute("BEGIN IMMEDIATE")
        a,b=r.start.timestamp(),r.finish.timestamp()
        if db.execute("SELECT 1 FROM traffic_rules WHERE name=? AND start<>? AND start<? AND finish>?",(r.name,a,b,a)).fetchone():
            raise HTTPException(409,"Для этой дороги уже есть правило на часть периода.")
        db.execute("INSERT OR REPLACE INTO traffic_rules VALUES(?,?,?,?,?)",(r.name,a,b,r.mode,r.note))
    return {"saved":True}
@router.get("/traffic")
def traffic():
    from operations import local
    with database() as db:
        rules_schema(db)
        rules=[dict(name=r["name"],start=local(r["start"]),finish=local(r["finish"]),mode=r["mode"],note=r["note"]) for r in db.execute("SELECT * FROM traffic_rules WHERE finish>? ORDER BY start",(datetime.now().timestamp(),))]
    return {"roads":sorted(graph()[2]),"movable_bridges":sorted(graph()[3]),"rules":rules}

class Trip(BaseModel):
    origin:tuple[float,float]
    destination:tuple[float,float]
    depart:AwareDatetime

def peak(t):
    return t.weekday()<5 and (7<=t.hour<10 or 17<=t.hour<20)

@router.post("/route")
def route(request:Trip):
    points,edges,_,_=graph()
    endpoints=[]
    for lat,lon in (request.origin,request.destination):
        if not inside(lat,lon):raise HTTPException(422,"Точка находится за границей округа.")
        n=min(points,key=lambda i:(points[i][0]-lat)**2+((points[i][1]-lon)*.57)**2)
        if distance(lat,lon,*points[n])>100:raise HTTPException(422,"Укажите точку ближе к автомобильной дороге (до 100 м).")
        endpoints.append(n)
    start,end=endpoints
    if start==end:raise HTTPException(422,"Обе точки соответствуют одному узлу дороги.")
    depart=request.depart.timestamp()
    with database() as db:
        rules_schema(db)
        regulations=defaultdict(list)
        for r in db.execute("SELECT * FROM traffic_rules WHERE finish>? AND start<?",(depart,depart+86400)):
            regulations[r["name"]].append(r)
    # Precompute local rush-hour boundaries once per journey.
    midnight=request.depart.astimezone(MSK).replace(hour=0,minute=0,second=0,microsecond=0)
    rush_windows=[]
    for offset in range(3):
        day=midnight+timedelta(days=offset)
        if day.weekday()<5:
            rush_windows.extend((day.replace(hour=a).timestamp(),day.replace(hour=b).timestamp()) for a,b in ((7,10),(17,20)))
    rush=peak(request.depart.astimezone(MSK))
    costs={start:0};previous={};queue=[(0,start)]
    while queue:
        elapsed,n=heapq.heappop(queue)
        if elapsed!=costs[n]:continue
        if n==end:break
        for dest,m,name,road,movable in edges.get(n,()):
            rules=regulations.get(name,())
            enter=depart+elapsed
            windows=rush_windows if road in ("primary","secondary","trunk","tertiary") else ()
            slow=[(r["start"],r["finish"]) for r in rules if r["mode"]=="slow"]
            remaining=m
            leave=enter
            while remaining>0:
                speed=SPEED[road]/3.6
                if any(a<=leave<b for a,b in windows):speed*=.65
                if any(a<=leave<b for a,b in slow):speed*=.5
                expected=leave+remaining/speed
                change=min((t for group in (windows,slow) for interval in group for t in interval if leave<t<expected),default=None)
                if change is None:
                    leave=expected
                    break
                remaining-=(change-leave)*speed
                leave=change
            base=leave-enter
            if any(r["mode"]=="closed" and r["start"]<leave and r["finish"]>enter for r in rules):continue
            if movable and not any(r["mode"]=="open" and r["start"]<=enter and r["finish"]>=leave for r in rules):continue
            cost=elapsed+base
            if cost<costs.get(dest,float("inf")):
                costs[dest]=cost;previous[dest]=(n,m,name);heapq.heappush(queue,(cost,dest))
    if end not in previous:raise HTTPException(422,"Проезд по доступным дорогам не найден. Проверьте точки и ограничения.")
    path=[end];names=[];length=0
    while path[-1]!=start:
        n,m,name=previous[path[-1]];path.append(n);length+=m
        if name and (not names or names[-1]!=name):names.append(name)
    return {"points":[points[n] for n in reversed(path)],"streets":names[::-1],"km":round(length/1000,2),
            "minutes":max(1,round(costs[end]/60)),"peak":rush,"timezone":"Europe/Moscow"}
