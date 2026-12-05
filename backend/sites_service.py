"""Public cleanup cards, confirmed email subscriptions and individual delivery receipts."""
import os
import time
from email.message import EmailMessage
from smtplib import SMTPException
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
from dispatch import database
from tickets import send_email

router = APIRouter()
CATEGORIES = {"Завален пешеходный подход","Снег на остановке","Не расчищена дорога"}


class Follow(BaseModel):
    email: EmailStr
    confirms: bool = False


def mail(to, subject, body):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    send_email(message, os.environ["SMTP_HOST"])


def manage_link(token):
    base = os.getenv("PUBLIC_ATLAS_URL","https://glasing-ddd989.msk1.amvera.tech/atlas/")
    return base.rstrip("/")+"/#subscription="+token


@router.get("/api/public/sites")
def sites():
    with database() as db:
        rows = db.execute("""SELECT t.id,t.street,t.lat,t.lon,t.status,t.closed_at,p.team,p.due,p.reason,
            COALESCE(u.changed, CASE WHEN t.version=0 THEN t.created END) updated,
            1+(SELECT COUNT(*) FROM site_followers f WHERE f.ticket=t.id AND f.active=1 AND f.confirms=1
                AND f.email!=t.email COLLATE NOCASE) confirmations
            FROM tickets t LEFT JOIN site_plans p ON p.ticket=t.id LEFT JOIN site_updates u ON u.ticket=t.id
            WHERE t.lat IS NOT NULL AND t.lon IS NOT NULL AND (t.status!='closed' OR COALESCE(t.closed_at,t.created)>=datetime('now','-30 days'))
            ORDER BY t.id DESC""")
        return {"items":[{**dict(r),"street":r["street"] if r["street"] in CATEGORIES else "Уборка снега"} for r in rows]}


@router.get("/api/public/sites/{number}/history")
def history(number: int):
    with database() as db:
        ticket=db.execute("""SELECT t.created,t.status,t.version,u.changed,p.team,p.due,p.reason,
            t.photo IS NOT NULL AS has_photo FROM tickets t LEFT JOIN site_plans p ON p.ticket=t.id
            LEFT JOIN site_updates u ON u.ticket=t.id WHERE t.id=? AND t.lat IS NOT NULL AND t.lon IS NOT NULL
            AND (t.status!='closed' OR COALESCE(t.closed_at,t.created)>=datetime('now','-30 days'))""",(number,)).fetchone()
        if not ticket:
            raise HTTPException(404,"Участок не найден")
        events=[dict(changed=ticket["created"],status="new")]
        rows=db.execute("""SELECT changed,status,team,due,reason,has_photo FROM site_history
                           WHERE ticket=? ORDER BY version""",(number,))
        events.extend(dict(r) for r in rows)
        if len(events)==1 and ticket["version"]:
            events.append({k:ticket[k] for k in ("changed","status","team","due","reason","has_photo")})
        return {"events":events}


@router.post("/api/public/sites/{number}/follow")
def follow(number: int, data: Follow):
    email=str(data.email).strip()
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM tickets WHERE id=?", (number,)).fetchone():
            raise HTTPException(404,"Участок не найден")
        old=db.execute("SELECT * FROM site_followers WHERE ticket=? AND email=?", (number,email)).fetchone()
        if old and old["requested"]>time.time()-60:
            return {"requested":True}
        token=old["token"] if old else str(uuid4())
        db.execute("""INSERT INTO site_followers(token,ticket,email,requested) VALUES(?,?,?,?)
            ON CONFLICT(ticket,email) DO UPDATE SET requested=excluded.requested""",(token,number,email,time.time()))
    try:
        mail(email,f"Уборка рядом · участок №{number}",f"Откройте личную ссылку, чтобы подтвердить подписку или отключить её.\n{manage_link(token)}"+("&confirm=1" if data.confirms else ""))
    except (KeyError,ValueError,OSError,SMTPException):
        with database() as db:
            db.execute("UPDATE site_followers SET requested=0 WHERE token=?",(token,))
        raise HTTPException(503,"Письмо не отправлено. Попробуйте позже.")
    return {"requested":True}


class Activate(BaseModel):
    confirms: bool=False


@router.put("/api/public/subscriptions/{token}")
def activate(token: UUID, data: Activate):
    with database() as db:
        changed=db.execute("UPDATE site_followers SET active=1,confirms=MAX(confirms,?) WHERE token=?",(int(data.confirms),str(token)))
        if not changed.rowcount:
            raise HTTPException(404,"Ссылка недействительна")
    return {"active":True}


@router.delete("/api/public/subscriptions/{token}")
def unsubscribe(token: UUID):
    with database() as db:
        db.execute("DELETE FROM site_followers WHERE token=?",(str(token),))
    return {"active":False}


def deliver_followers(number):
    with database() as db:
        rows=db.execute("""SELECT m.token,m.version FROM site_mail m JOIN site_followers f ON f.token=m.token
          WHERE f.ticket=? AND f.active=1 AND m.state!='sent' ORDER BY m.version""",(number,)).fetchall()
    for token,version in rows:
        with database() as db:
            claimed=db.execute("""UPDATE site_mail SET state='sending',attempt=? WHERE token=? AND version=?
                AND (state IN ('pending','failed') OR (state='sending' AND attempt<?))""",(time.time(),token,version,time.time()-600))
            if not claimed.rowcount:
                continue
            row=db.execute("SELECT email,body FROM site_mail JOIN site_followers USING(token) WHERE token=? AND version=?",(token,version)).fetchone()
        try:
            mail(row["email"],f"Уборка рядом · новости участка №{number}",row["body"]+"\n\nУправление подпиской: "+manage_link(token))
            state="sent"
        except (KeyError,ValueError,OSError,SMTPException):
            state="failed"
        with database() as db:
            db.execute("UPDATE site_mail SET state=? WHERE token=? AND version=?",(state,token,version))
