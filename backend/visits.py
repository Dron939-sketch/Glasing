"""Private volunteer visits and dispatcher review. Public ranking contains only approved work."""
from typing import Literal
from io import BytesIO
from PIL import Image
from uuid import UUID, uuid5, NAMESPACE_URL
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from dispatch import authorize, database
from tickets import clean_photo
from district import inside

router = APIRouter()


class Start(BaseModel):
    person: UUID
    name: str = Field(min_length=1, max_length=60, pattern=r"\S")
    site: str = Field(min_length=2, max_length=120, pattern=r"\S")
    lat: float
    lon: float


class Proof(BaseModel):
    publish_portrait: bool = False
    portrait: str = Field(min_length=4, max_length=4194304)
    territory: str = Field(min_length=4, max_length=4194304)
    area: int = Field(gt=0, le=1000000)


class Review(BaseModel):
    decision: Literal["approved", "revise"]
    note: str = Field(default="", max_length=300)


@router.put("/api/volunteer/{secret}/start")
def start(secret: UUID, data: Start):
    if not inside(data.lat, data.lon):
        raise HTTPException(422, "Выберите участок внутри округа")
    person = str(uuid5(NAMESPACE_URL, "glasing/volunteer/" + str(data.person)))
    values = (person, data.name.strip(), data.site.strip(), data.lat, data.lon)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT person,name,site,lat,lon FROM visits WHERE secret=?", (str(secret),)).fetchone()
        if old and tuple(old) != values:
            raise HTTPException(409, "Участок уже выбран")
        if not old:
            db.execute("INSERT INTO visits(secret,person,name,site,lat,lon) VALUES(?,?,?,?,?,?)", (str(secret), *values))
    return {"saved": True}


@router.get("/api/volunteer/{secret}")
def status(secret: UUID):
    with database() as db:
        row = db.execute("SELECT name,site,state,note,area,EXISTS(SELECT 1 FROM portrait_permissions p WHERE p.visit=visits.id) publish_portrait FROM visits WHERE secret=?", (str(secret),)).fetchone()
    if not row:
        raise HTTPException(404)
    return dict(row)


@router.put("/api/volunteer/{secret}/proof")
def submit(secret: UUID, proof: Proof):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id,state FROM visits WHERE secret=?", (str(secret),)).fetchone()
        if not row:
            raise HTTPException(404)
        if row["state"] in ("pending","approved"):
            return {"saved": True}
        a, b = clean_photo(proof.portrait), clean_photo(proof.territory)
        if a == b:
            raise HTTPException(422, "Нужны два разных снимка")
        db.execute("DELETE FROM portrait_permissions WHERE visit=?", (row["id"],))
        if proof.publish_portrait:
            db.execute("INSERT INTO portrait_permissions VALUES(?)", (row["id"],))
        db.execute("""UPDATE visits SET portrait=?,territory=?,area=?,state='pending',note=''
                      WHERE secret=? AND state IN ('active','revise')""",(a,b,proof.area,str(secret)))
    return {"saved": True}


@router.delete("/api/volunteer/{secret}/portrait")
def withdraw(secret: UUID):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        visit=db.execute("SELECT id FROM visits WHERE secret=?", (str(secret),)).fetchone()
        if not visit:
            raise HTTPException(404)
        db.execute("DELETE FROM portrait_permissions WHERE visit=?", (visit["id"],))
        db.execute("DELETE FROM public_portraits WHERE visit=?", (visit["id"],))
    return {"saved": True}


@router.get("/api/public/volunteers/{person}/portrait")
def public_portrait(person: UUID):
    with database() as db:
        row=db.execute("SELECT image FROM public_portraits WHERE person=?", (str(person),)).fetchone()
    if not row:
        raise HTTPException(404)
    return Response(row[0], media_type="image/jpeg", headers={"Cache-Control":"no-store"})


@router.get("/api/admin/visits", dependencies=[Depends(authorize)])
def queue():
    with database() as db:
        return {"items":[dict(r) for r in db.execute("SELECT id,name,site,lat,lon,area,state FROM visits WHERE state IN ('pending','active') ORDER BY state DESC,id")]}


@router.get("/api/admin/visits/{number}/photo/{kind}", dependencies=[Depends(authorize)])
def photo(number: int, kind: Literal["portrait","territory"]):
    with database() as db:
        row=db.execute(f"SELECT {kind} FROM visits WHERE id=?", (number,)).fetchone()
    if not row or not row[0]:
        raise HTTPException(404)
    return Response(row[0], media_type="image/jpeg", headers={"Cache-Control":"private, no-store"})


@router.put("/api/admin/visits/{number}", dependencies=[Depends(authorize)])
def review(number: int, data: Review):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        v=db.execute("SELECT * FROM visits WHERE id=?", (number,)).fetchone()
        if not v:
            raise HTTPException(404)
        if v["state"] == data.decision:
            return {"saved": True}
        if v["state"] != "pending":
            raise HTTPException(409, "Отчёт уже изменён")
        if data.decision == "approved":
            db.execute("""INSERT INTO units(id,kind,name,lat,lon) VALUES(?,'volunteer',?,?,?)
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,lat=excluded.lat,lon=excluded.lon""",
                (v["person"], v["name"], v["lat"], v["lon"]))
            db.execute("INSERT INTO jobs VALUES(?,?,?,?)", (str(uuid5(NAMESPACE_URL,"glasing/job/"+v["secret"])),v["person"],v["site"],v["area"]))
            if db.execute("SELECT 1 FROM portrait_permissions WHERE visit=?", (number,)).fetchone():
                with Image.open(BytesIO(v["portrait"])) as img:
                    img.thumbnail((480,480))
                    output=BytesIO()
                    img.save(output, format="JPEG", quality=85)
                db.execute("DELETE FROM portrait_permissions WHERE visit IN (SELECT visit FROM public_portraits WHERE person=?)", (v["person"],))
                db.execute("INSERT OR REPLACE INTO public_portraits VALUES (?,?,?)", (v["person"],number,output.getvalue()))
        elif not data.note.strip():
            raise HTTPException(422, "Укажите, что нужно исправить")
        if data.decision=="revise":
            db.execute("DELETE FROM portrait_permissions WHERE visit=?", (number,))
        db.execute("UPDATE visits SET state=?,note=?,portrait=NULL,territory=NULL WHERE id=?", (data.decision,data.note.strip(),number))
    return {"saved": True}
