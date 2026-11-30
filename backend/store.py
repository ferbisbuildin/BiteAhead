"""Users, profiles, activity events and per-user platform tokens in SQLite. Tokens are Fernet-encrypted at rest."""
import os
import sqlite3
import time
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

import config  # noqa: F401  loads .env (APP_SECRET, Scrapingdog key) when imported outside app.py

DB = Path(__file__).parent / "data.db"
_f = Fernet(os.environ["APP_SECRET"].encode())


def _db():
    c = sqlite3.connect(DB)
    c.execute("create table if not exists users(id integer primary key, name text unique not null)")
    c.execute("create table if not exists tokens(user_id int, vertical text, access text, refresh text,"
              " primary key(user_id, vertical))")
    c.execute("create table if not exists kv(k text primary key, v text)")
    c.execute("create table if not exists profiles(user_id integer primary key, diet text default 'any', budget integer)")
    # what the user searched, opened and ordered: the input for learning and the budget meter
    c.execute("create table if not exists events(id integer primary key, user_id int, ts real, kind text,"
              " platform text, item text, restaurant text, amount real)")
    return c


def user_id(name):
    with _db() as c:
        c.execute("insert or ignore into users(name) values(?)", (name,))
        return c.execute("select id from users where name=?", (name,)).fetchone()[0]


def save_token(uid, vertical, access, refresh=""):
    with _db() as c:
        c.execute("insert or replace into tokens values(?,?,?,?)",
                  (uid, vertical, _f.encrypt(access.encode()).decode(), _f.encrypt((refresh or "").encode()).decode()))


def get_token(uid, vertical):
    with _db() as c:
        row = c.execute("select access, refresh from tokens where user_id=? and vertical=?", (uid, vertical)).fetchone()
    if not row:
        return None, None
    try:
        return _f.decrypt(row[0].encode()).decode(), _f.decrypt(row[1].encode()).decode()
    except InvalidToken:  # APP_SECRET changed: treat as not connected
        return None, None


def kv(k, v=None):
    with _db() as c:
        if v is not None:
            c.execute("insert or replace into kv values(?,?)", (k, v))
            return v
        row = c.execute("select v from kv where k=?", (k,)).fetchone()
        return row[0] if row else None


def sign(uid):
    return _f.encrypt(str(uid).encode()).decode()


def unsign(cookie):
    try:
        return int(_f.decrypt(cookie.encode()).decode())
    except (InvalidToken, ValueError, AttributeError):
        return None


def profile(uid, diet=None, budget=None, save=False):
    """Read the profile, or with save=True replace it. budget is ₹ per month, None = no budget."""
    with _db() as c:
        if save:
            c.execute("insert or replace into profiles values(?,?,?)", (uid, diet or "any", budget))
        row = c.execute("select diet, budget from profiles where user_id=?", (uid,)).fetchone()
    return {"diet": row[0], "budget": row[1]} if row else {"diet": "any", "budget": None}


def log(uid, kind, platform="", item="", restaurant="", amount=None):
    with _db() as c:
        c.execute("insert into events(user_id, ts, kind, platform, item, restaurant, amount) values(?,?,?,?,?,?,?)",
                  (uid, time.time(), kind, platform or "", (item or "")[:120], (restaurant or "")[:120], amount))


def events(uid, days=90):
    with _db() as c:
        return c.execute("select ts, kind, platform, item, restaurant, amount from events where user_id=? and ts>?"
                         " order by ts desc", (uid, time.time() - days * 86400)).fetchall()


def month_spend(uid):
    start = time.mktime(time.localtime()[:2] + (1, 0, 0, 0, 0, 0, -1))  # 1st of this month, local time
    with _db() as c:
        return c.execute("select coalesce(sum(amount), 0) from events where user_id=? and kind='order' and ts>=?",
                         (uid, start)).fetchone()[0]
