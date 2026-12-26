import secrets
from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.audit import add_audit
from app.core.config import settings
from app.db import get_db
from app.models import Account, AuthSession, OtpCode, Patient, PasswordResetRequest
from app.security import (
    bearer_token,
    create_session,
    get_current_account,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


EMAIL_HINT = "أدخل بريدًا إلكترونيًا صحيحًا"


def normalize_email(value: str) -> str:
    email = (value or "").strip().lower()
    if "@" not in email or email.startswith("@") or email.endswith("@") or len(email) > 180:
        raise HTTPException(status_code=422, detail=EMAIL_HINT)
    return email


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=1, max_length=200)


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=3, max_length=180)
    note: str = Field(default="", max_length=500)


class ChangePasswordIn(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=200)
    newPassword: str = Field(min_length=6, max_length=200)


class OtpVerifyIn(BaseModel):
    challengeId: str = Field(min_length=8, max_length=120)
    code: str = Field(min_length=4, max_length=10)


def account_out(account: Account, db: Session) -> dict:
    patient_code = None
    patient_name = None
    if account.patient_id:
        patient = db.get(Patient, account.patient_id)
        if patient:
            patient_code = patient.patient_code
            patient_name = patient.name
    return {
        "id": account.id,
        "email": account.email,
        "name": account.name,
        "role": account.role,
        "isActive": account.is_active,
        "otpEnabled": account.otp_enabled,
        "patientId": account.patient_id,
        "patientCode": patient_code,
        "patientName": patient_name,
        "createdAt": account.created_at.isoformat() if account.created_at else None,
        "lastLoginAt": account.last_login_at.isoformat() if account.last_login_at else None,
    }


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else ""


def _issue_login_otp(db: Session, account: Account) -> OtpCode:
    """إنشاء رمز تحقق جديد وإبطال الرموز غير المستخدمة السابقة."""
    db.query(OtpCode).filter_by(account_id=account.id, purpose="login", used=False).update(
        {OtpCode.used: True}
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = OtpCode(
        token=secrets.token_urlsafe(32),
        account_id=account.id,
        code=code,
        purpose="login",
        destination=account.email,
        expires_at=datetime.utcnow() + timedelta(minutes=settings.otp_ttl_minutes),
    )
    db.add(challenge)
    db.commit()
    db.refresh(challenge)
    return challenge


@router.post("/login")
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)):
    email = normalize_email(payload.email)
    account = db.query(Account).filter_by(email=email).first()
    if not account or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="البريد الإلكتروني أو كلمة المرور غير صحيحة")
    if not account.is_active:
        raise HTTPException(status_code=403, detail="هذا الحساب موقوف، راجع مدير المنصة")

    if account.otp_enabled:
        challenge = _issue_login_otp(db, account)
        return {
            "otpRequired": True,
            "challengeId": challenge.token,
            "email": account.email,
            "expiresIn": settings.otp_ttl_minutes * 60,
            "devCode": challenge.code if settings.otp_demo_mode else None,
            "message": "أدخل رمز التحقق المرسل إلى بريدك لإكمال تسجيل الدخول.",
        }

    account.last_login_at = datetime.utcnow()
    session = create_session(db, account)
    db.commit()
    db.refresh(account)
    add_audit(
        db,
        account=account,
        action="تسجيل دخول",
        path="/api/auth/login",
        detail="دخول بكلمة المرور",
        ip=_client_ip(request),
    )
    return {"token": session.token, "account": account_out(account, db)}


@router.post("/otp/verify")
def verify_login_otp(payload: OtpVerifyIn, request: Request, db: Session = Depends(get_db)):
    """التحقق من رمز OTP وإصدار جلسة دخول عند النجاح."""
    challenge = (
        db.query(OtpCode)
        .filter_by(token=payload.challengeId.strip(), purpose="login")
        .first()
    )
    if not challenge or challenge.used or challenge.expires_at <= datetime.utcnow():
        raise HTTPException(
            status_code=400,
            detail="انتهت صلاحية رمز التحقق أو تم استخدامه، أعد تسجيل الدخول",
        )
    if challenge.attempts >= 5:
        raise HTTPException(
            status_code=429,
            detail="تجاوزت عدد المحاولات المسموح، أعد تسجيل الدخول للحصول على رمز جديد",
        )
    if not secrets.compare_digest(challenge.code, payload.code.strip()):
        challenge.attempts += 1
        db.commit()
        remaining = max(0, 4 - challenge.attempts)
        raise HTTPException(
            status_code=401,
            detail=f"رمز التحقق غير صحيح. المحاولات المتبقية: {remaining}",
        )

    account = db.get(Account, challenge.account_id)
    if not account or not account.is_active:
        raise HTTPException(status_code=403, detail="هذا الحساب موقوف، راجع مدير المنصة")

    challenge.used = True
    account.last_login_at = datetime.utcnow()
    session = create_session(db, account)
    db.commit()
    db.refresh(account)
    add_audit(
        db,
        account=account,
        action="تسجيل دخول عبر OTP",
        path="/api/auth/otp/verify",
        detail="تحقق بخطوتين ناجح",
        ip=_client_ip(request),
    )
    return {"token": session.token, "account": account_out(account, db)}


@router.get("/me")
def me(account: Account = Depends(get_current_account), db: Session = Depends(get_db)):
    return {"account": account_out(account, db)}


@router.post("/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    token = bearer_token(request)
    if token:
        db.query(AuthSession).filter_by(token=token).delete()
        db.commit()
    return {"ok": True}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordIn, db: Session = Depends(get_db)):
    email = normalize_email(payload.email)
    account = db.query(Account).filter_by(email=email).first()
    if account:
        existing = (
            db.query(PasswordResetRequest)
            .filter_by(email=email, status="pending")
            .order_by(PasswordResetRequest.created_at.desc())
            .first()
        )
        if existing:
            existing.note = payload.note.strip() or existing.note
        else:
            db.add(PasswordResetRequest(email=email, note=payload.note.strip()))
        db.commit()
    return {
        "ok": True,
        "message": "تم إرسال الطلب إلى مدير المنصة. تواصل معه للحصول على كلمة مرور جديدة.",
    }


@router.post("/change-password")
def change_password(
    payload: ChangePasswordIn,
    account: Account = Depends(get_current_account),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.currentPassword, account.password_hash):
        raise HTTPException(status_code=400, detail="كلمة المرور الحالية غير صحيحة")
    account.password_hash = hash_password(payload.newPassword)
    db.commit()
    return {"ok": True, "message": "تم تحديث كلمة المرور بنجاح"}
