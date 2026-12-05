"""Resident tickets, private receipt links and dispatcher correspondence."""
import base64
import io
import os
import smtplib
import ssl
import time
from email.message import EmailMessage
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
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
        rows = db.execute("""SELECT id,created,email,street,(SELECT address FROM ticket_addresses WHERE ticket=tickets.id) address,text,lat,lon,status,reply,version,mail,
                           photo IS NOT NULL AS has_photo FROM tickets ORDER BY id DESC LIMIT 25 OFFSET ?""",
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


def deliver(number, version):
    with database() as db:
        changed = db.execute("""UPDATE tickets SET mail='sending',attempt=?
            WHERE id=? AND version=? AND (mail IN ('pending','failed') OR
            (mail='sending' AND attempt<?))""", (time.time(),number,version,time.time()-600))
        if not changed.rowcount:
            raise HTTPException(409, "Обновите очередь перед повторной отправкой")
        row = db.execute("SELECT email,reply,status,photo FROM tickets WHERE id=?", (number,)).fetchone()
    try:
        host, sender = os.environ["SMTP_HOST"], os.environ["SMTP_FROM"]
        message = EmailMessage()
        message["From"], message["To"] = sender, row["email"]
        message["Subject"] = f"Уборка рядом · ответ по заявке №{number}"
        status = "В работе" if row["status"] == "working" else "Закрыта"
        message.set_content(f"Заявка №{number} · {status}\n\n{row['reply']}")
        if row["photo"]:
            message.add_attachment(row["photo"], maintype="image", subtype="jpeg", filename=f"otchet-{number}.jpg")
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
        state = "sent"
    except (KeyError, ValueError, OSError, smtplib.SMTPException):
        state = "failed"
    with database() as db:
        db.execute("UPDATE tickets SET mail=? WHERE id=? AND version=?", (state,number,version))
    return {"mail": state}


@router.put("/api/admin/tickets/{number}", dependencies=[Depends(authorize)])
def answer(number: int, response: Answer):
    photo = clean_photo(response.photo)
    with database() as db:
        changed = db.execute("""UPDATE tickets SET status=?,reply=?,photo=?,version=version+1,mail='pending'
            WHERE id=? AND version=? AND (mail!='sending' OR attempt<?)""",
            (response.status,response.text.strip(),photo,number,response.version,time.time()-600))
        if not changed.rowcount:
            raise HTTPException(409,"Заявка обновилась. Проверьте очередь")
    return deliver(number,response.version+1)


@router.post("/api/admin/tickets/{number}/retry", dependencies=[Depends(authorize)])
def retry(number: int, version: int):
    return deliver(number,version)
