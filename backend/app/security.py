from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Account, AuthSession

PBKDF2_ITERATIONS = 260_000
SESSION_DAYS = 30


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt, expected = stored.split("$", 3)
    except ValueError:
        return False
    if algorithm != "pbkdf2_sha256":
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iterations)
    )
    return hmac.compare_digest(digest.hex(), expected)


def create_session(db: Session, account: Account) -> AuthSession:
    session = AuthSession(
        token=secrets.token_urlsafe(48),
        account_id=account.id,
        expires_at=datetime.utcnow() + timedelta(days=SESSION_DAYS),
    )
    db.add(session)
    return session


def resolve_session(db: Session, token: str) -> Account | None:
    if not token:
        return None
    session = db.query(AuthSession).filter_by(token=token).first()
    if not session or session.expires_at <= datetime.utcnow():
        return None
    account = db.get(Account, session.account_id)
    if not account or not account.is_active:
        return None
    return account


def bearer_token(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    return ""


def get_current_account(request: Request, db: Session = Depends(get_db)) -> Account:
    account_id = getattr(request.state, "account_id", None)
    if not account_id:
        raise HTTPException(status_code=401, detail="يلزم تسجيل الدخول")
    account = db.get(Account, account_id)
    if not account or not account.is_active:
        raise HTTPException(status_code=401, detail="انتهت صلاحية الجلسة")
    return account


def require_admin(account: Account = Depends(get_current_account)) -> Account:
    if account.role != "admin":
        raise HTTPException(status_code=403, detail="هذه الصفحة مخصصة لمدير المنصة")
    return account
