"""Users + per-user platform tokens in SQLite. Tokens are Fernet-encrypted at rest."""
import os
import sqlite3
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

DB = Path(__file__).parent / "data.db"
_f = Fernet(os.environ["APP_SECRET"].encode())


def _db():
    c = sqlite3.connect(DB)
    c.execute("create table if not exists users(id integer primary key, name text unique not null)")
    c.execute("create table if not exists tokens(user_id int, vertical text, access text, refresh text,"
              " primary key(user_id, vertical))")
    c.execute("create table if not exists kv(k text primary key, v text)")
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
