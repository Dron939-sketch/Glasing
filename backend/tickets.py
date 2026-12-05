"""Resident tickets, private receipt links and dispatcher correspondence."""
import base64
import io
import os
import smtplib
import ssl
import time
from email.message import EmailMessage
from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from PIL import Image, UnidentifiedImageError

from district import inside
from dispatch import authorize, database

router = APIRouter()
Status = Literal["new", "working", "closed"]


class Request(BaseModel):
    receipt: UUID
    email: EmailStr
    address: str = Field(default="", max_length=150)
    street: str = Field(max_length=150)
    text: str = Field(min_length=3, max_length=2000, pattern=r"\S")
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)


class Answer(BaseModel):
    status: Literal["working", "closed"]
    text: str = Field(min_length=1, max_length=3000, pattern=r"\S")
    photo: str = Field(default="", max_length=4200000)
    version: int = Field(ge=0)
    team: str = Field(default="", max_length=100)
    due: str = Field(default="", max_length=16, pattern=r"^(|\d{4}-\d{2}-\d{2}T\d{2}:\d{2})$")
    reason: str = Field(default="", max_length=300)


@router.post("/api/public/report")
def create_ticket(req: Request):
    if req.lat is None or req.lon is None or not inside(req.lat, req.lon):
        raise HTTPException(422, "Выберите участок внутри округа")
    key = str(req.receipt)
    values = (str(req.email), req.street.strip(), req.text.strip(), req.lat, req.lon)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT * FROM tickets WHERE receipt=?", (key,)).fetchone()
        if old and tuple(old[k] for k in ("email","street","text","lat","lon")) != values:
            raise HTTPException(409, "Заявка с этим кодом уже зарегистрирована")
        if old:
            number = old["id"]
        else:
            number = db.execute("INSERT INTO tickets(receipt,email,street,text,lat,lon) VALUES(?,?,?,?,?,?)",
                                (key, *values)).lastrowid
        if req.address.strip():
            db.execute("INSERT OR IGNORE INTO ticket_addresses VALUES(?,?)", (number, req.address.strip()))
    return {"id": number, "receipt": key}


@router.get("/api/public/ticket/{receipt}")
def ticket(receipt: UUID):
    with database() as db:
        row = db.execute("""SELECT id,status,reply,photo IS NOT NULL AS has_photo FROM tickets
                            WHERE receipt=?""", (str(receipt),)).fetchone()
    if not row:
        raise HTTPException(404, "Заявка не найдена")
    return dict(row)


@router.get("/api/public/ticket/{receipt}/photo")
def ticket_photo(receipt: UUID):
    with database() as db:
        row = db.execute("SELECT photo FROM tickets WHERE receipt=?", (str(receipt),)).fetchone()
    if not row or not row[0]:
        raise HTTPException(404)
    return Response(row[0], media_type="image/jpeg", headers={"Cache-Control":"private, no-store"})


@router.get("/api/admin/tickets", dependencies=[Depends(authorize)])
def inbox(offset: int = Query(0, ge=0)):
    with database() as db:
        db.execute("BEGIN")
        counts = {s: 0 for s in ("new","working","closed")}
        counts.update(dict(db.execute("SELECT status,COUNT(*) FROM tickets GROUP BY status")))
        rows = db.execute("""SELECT id,created,closed_at,email,street,team,due,reason,
            1+(SELECT COUNT(*) FROM site_followers WHERE ticket=tickets.id AND active=1 AND confirms=1 AND email!=tickets.email COLLATE NOCASE) confirmations,
            (SELECT COUNT(*) FROM site_mail m JOIN site_followers f ON f.token=m.token WHERE f.ticket=tickets.id AND m.state!='sent') outstanding,(SELECT address FROM ticket_addresses WHERE ticket=tickets.id) address,text,lat,lon,status,reply,version,mail,
                           photo IS NOT NULL AS has_photo FROM tickets LEFT JOIN site_plans ON ticket=id ORDER BY id DESC LIMIT 25 OFFSET ?""",
                          (offset,)).fetchall()
    return {"total":sum(counts.values()), "counts":counts, "items":[dict(r) for r in rows]}


def clean_photo(encoded):
    if not encoded:
        return None
    try:
        with Image.open(io.BytesIO(base64.b64decode(encoded, validate=True))) as im:
            if im.format not in ("JPEG","PNG","WEBP") or im.width * im.height > 16000000:
                raise ValueError()
            from PIL import ImageOps
            im = ImageOps.exif_transpose(im)
            im.thumbnail((1800,1800))
            out = io.BytesIO()
            im.convert("RGB").save(out, "JPEG", quality=85)
            return out.getvalue()
    except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise HTTPException(422, "Требуется изображение JPEG, PNG или WebP до 3 МБ и 16 Мп")


def send_email(message, host):
    secure = os.getenv("SMTP_SECURITY","starttls")
    context = ssl.create_default_context()
    if secure == "ssl":
        client = smtplib.SMTP_SSL(host,int(os.getenv("SMTP_PORT","465")),timeout=20,context=context)
    elif secure == "starttls":
        client = smtplib.SMTP(host,int(os.getenv("SMTP_PORT","587")),timeout=20)
    else:
        raise ValueError("SMTP_SECURITY")
    with client:
        if secure == "starttls":
            client.starttls(context=context)
        if os.getenv("SMTP_USER"):
            client.login(os.environ["SMTP_USER"],os.environ["SMTP_PASSWORD"])
        client.send_message(message)


def deliver(number, version):
    with database() as db:
        changed = db.execute("""UPDATE tickets SET mail='sending',attempt=?
            WHERE id=? AND version=? AND (mail IN ('pending','failed') OR
            (mail='sending' AND attempt<?))""", (time.time(),number,version,time.time()-600))
        if not changed.rowcount:
            raise HTTPException(409, "Обновите очередь перед повторной отправкой")
        row = db.execute("SELECT email,reply,status,photo,team,due,reason FROM tickets LEFT JOIN site_plans ON ticket=id WHERE id=?", (number,)).fetchone()
    try:
        host, sender = os.environ["SMTP_HOST"], os.environ["SMTP_FROM"]
        message = EmailMessage()
        message["From"], message["To"] = sender, row["email"]
        message["Subject"] = f"Уборка рядом · ответ по заявке №{number}"
        status = "В работе" if row["status"] == "working" else "Закрыта"
        message.set_content(f"Заявка №{number} · {status}\n{plan_text(row)}\n{row['reply']}")
        if row["photo"]:
            message.add_attachment(row["photo"], maintype="image", subtype="jpeg", filename=f"otchet-{number}.jpg")
        send_email(message, host)
        state = "sent"
    except (KeyError, ValueError, OSError, smtplib.SMTPException):
        state = "failed"
    with database() as db:
        db.execute("UPDATE tickets SET mail=? WHERE id=? AND version=?", (state,number,version))
    return {"mail": state}


@router.put("/api/admin/tickets/{number}", dependencies=[Depends(authorize)])
def answer(number: int, response: Answer, background: BackgroundTasks):
    if response.due:
        try:
            datetime.fromisoformat(response.due)
        except ValueError:
            raise HTTPException(422,"Проверьте дату срока")
    photo = clean_photo(response.photo)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        previous=db.execute("SELECT due FROM site_plans WHERE ticket=?", (number,)).fetchone()
        if previous and previous["due"] and previous["due"]!=response.due and not response.reason.strip():
            raise HTTPException(422,"Укажите причину изменения срока")
        if response.version:
            db.execute("""INSERT OR IGNORE INTO site_history(ticket,version,changed,status,team,due,reason,has_photo)
                SELECT t.id,t.version,u.changed,t.status,COALESCE(p.team,''),COALESCE(p.due,''),
                       COALESCE(p.reason,''),t.photo IS NOT NULL
                FROM tickets t JOIN site_updates u ON u.ticket=t.id LEFT JOIN site_plans p ON p.ticket=t.id
                WHERE t.id=? AND t.version=?""",(number,response.version))
        changed = db.execute("""UPDATE tickets SET status=?,reply=?,photo=?,version=version+1,mail='pending',
            closed_at=CASE WHEN ?='closed' THEN COALESCE(closed_at,CURRENT_TIMESTAMP) ELSE closed_at END
            WHERE id=? AND version=? AND (mail!='sending' OR attempt<?)""",
            (response.status,response.text.strip(),photo,response.status,number,response.version,time.time()-600))
        if not changed.rowcount:
            raise HTTPException(409,"Заявка обновилась. Проверьте очередь")
        db.execute("INSERT OR REPLACE INTO site_updates VALUES(?,CURRENT_TIMESTAMP)", (number,))
        db.execute("INSERT OR REPLACE INTO site_plans VALUES(?,?,?,?)",(number,response.team.strip(),response.due,response.reason.strip()))
        db.execute("""INSERT INTO site_history(ticket,version,status,team,due,reason,has_photo)
            VALUES(?,?,?,?,?,?,?)""",(number,response.version+1,response.status,response.team.strip(),
                                      response.due,response.reason.strip(),int(bool(photo))))
        public_status="В работе" if response.status=="working" else "Уборка закрыта"
        body=f"Участок №{number} · {public_status}\n"+plan_text(response.model_dump())
        db.execute("""INSERT INTO site_mail(token,version,body) SELECT token,?,? FROM site_followers
                    WHERE ticket=? AND active=1 AND email!=(SELECT email FROM tickets WHERE id=?) COLLATE NOCASE""",
                   (response.version+1,body,number,number))
    from sites_service import deliver_followers
    result=deliver(number,response.version+1)
    background.add_task(deliver_followers,number)
    return result


@router.post("/api/admin/tickets/{number}/retry", dependencies=[Depends(authorize)])
def retry(number: int, version: int, background: BackgroundTasks):
    from sites_service import deliver_followers
    with database() as db:
        row=db.execute("SELECT mail FROM tickets WHERE id=? AND version=?", (number,version)).fetchone()
    if not row:
        raise HTTPException(409,"Обновите очередь")
    result={"mail":"sent"} if row["mail"]=="sent" else deliver(number,version)
    background.add_task(deliver_followers,number)
    return result

def plan_text(plan):
    return "\n".join(value for value in (
        "Исполнитель: "+plan["team"] if plan["team"] else "",
        "Срок (МСК): "+plan["due"].replace("T"," ") if plan["due"] else "",
        "Комментарий диспетчера: "+plan["reason"] if plan["reason"] else ""
    ) if value)
