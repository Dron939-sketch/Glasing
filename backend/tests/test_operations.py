from uuid import uuid4
from datetime import datetime,timezone
import pytest
from fastapi.testclient import TestClient
import os,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from main import app
import operations,routing

@pytest.fixture
def api(tmp_path,monkeypatch):
    monkeypatch.setenv("DISPATCH_DB",str(tmp_path/"test.db"))
    monkeypatch.setenv("DISPATCH_ADMIN_KEY","test-ops")
    return TestClient(app,headers={"Authorization":"Bearer test-ops"})

def test_shift(api,monkeypatch):
    ident=str(uuid4());url="/api/admin/operations/shifts"
    s=dict(driver="Иван",device=42,start="2025-01-13T06:59:00+03:00",finish="2025-01-13T07:59:00+03:00",area=1200)
    assert api.put(f"{url}/{ident}",json=s).is_success
    assert api.put(f"{url}/{ident}",json=s).is_success
    assert api.put(f"{url}/{uuid4()}",json=s).status_code==409
    start=datetime.fromisoformat(s["start"]).timestamp()
    monkeypatch.setattr(operations,"load_positions",lambda *_:{start:(55.,38.),start+120:(55.001,38.),start+180:(55.001,38.),start+3600:(55.01,38.)})
    for _ in range(2):assert api.post(f"{url}/{ident}/sync").is_success
    r=api.get(url).json()["items"][0]
    assert r["samples"]==4 and r["moving_seconds"]==120 and r["peak_moving_seconds"]==60
    assert r["unknown_seconds"]==3420 and r["m2_per_shift_hour"]==1200
    assert r["moving_kmh"]==3.34 and r["stationary_seconds"]==60
    assert api.put(f"{url}/{uuid4()}",json={**s,"start":"2025-01-13T06:59:00"}).status_code==422
    assert TestClient(app).get(url).status_code==403

def test_bridge_and_congestion(api,monkeypatch):
    pts={1:(55.09,38.77),2:(55.091,38.77),3:(55.09,38.771)}
    edges={1:[(2,50,"Мост","primary",True),(3,200,"Объезд","secondary",False)],3:[(2,200,"Объезд","secondary",False)]}
    monkeypatch.setattr(routing,"graph",lambda:(pts,edges,{"Мост","Объезд"},{"Мост"}))
    base="/api/admin/operations";trip=dict(origin=pts[1],destination=pts[2],depart="2026-12-07T05:00:00Z")
    one=api.post(base+"/route",json=trip).json()
    assert one["peak"] and one["streets"]==["Объезд"]
    rule=dict(name="Мост",start="2026-12-07T07:00:00+03:00",finish="2026-12-07T10:00:00+03:00",mode="open",note="Проверка")
    assert api.put(base+"/traffic",json=rule).is_success
    assert api.post(base+"/route",json=trip).json()["streets"]==["Мост"]
    assert api.put(base+"/traffic",json={**rule,"mode":"closed"}).is_success
    assert api.put(base+"/traffic",json={**rule,"name":"Объезд","mode":"closed"}).is_success
    assert api.post(base+"/route",json=trip).status_code==422
    assert api.post(base+"/route",json={**trip,"depart":"2026-12-06T08:00:00+03:00"}).json()["peak"] is False

def test_real_graph(api):
    r=api.post("/api/admin/operations/route",json=dict(origin=[55.09,38.77],destination=[55.095,38.765],depart="2026-12-07T09:00:00+03:00"))
    assert r.is_success,r.text
    assert len(r.json()["points"])>2 and r.json()["km"]>0
