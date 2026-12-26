from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.routes.auth import account_out, normalize_email
from app.audit import audit_out
from app.db import get_db
from app.models import Account, AuditLog, Patient, PasswordResetRequest
from app.security import hash_password, require_admin

router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(require_admin)])


class DoctorCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=6, max_length=200)
    phone: str = Field(default="", max_length=40)
    otpEnabled: bool = False


class DoctorUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    phone: Optional[str] = Field(default=None, max_length=40)
    isActive: Optional[bool] = None
    otpEnabled: Optional[bool] = None


class PasswordIn(BaseModel):
    password: str = Field(min_length=6, max_length=200)


class ResolveRequestIn(BaseModel):
    password: str = Field(min_length=6, max_length=200)
    isActive: bool = True


def reset_request_out(item: PasswordResetRequest, db: Session) -> dict:
    account = db.query(Account).filter_by(email=item.email).first()
    return {
        "id": item.id,
        "email": item.email,
        "note": item.note,
        "status": item.status,
        "createdAt": item.created_at.isoformat() if item.created_at else None,
        "resolvedAt": item.resolved_at.isoformat() if item.resolved_at else None,
        "account": account_out(account, db) if account else None,
    }


def doctor_out(account: Account, db: Session) -> dict:
    data = account_out(account, db)
    data["phone"] = account.phone
    return data


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    doctors = db.query(Account).filter_by(role="doctor").all()
    pending = (
        db.query(PasswordResetRequest)
        .filter_by(status="pending")
        .order_by(PasswordResetRequest.created_at.desc())
        .all()
    )
    patients = db.query(Patient).count()
    patient_accounts = db.query(Account).filter_by(role="patient").count()
    return {
        "doctors": len(doctors),
        "activeDoctors": len([d for d in doctors if d.is_active]),
        "patients": patients,
        "patientAccounts": patient_accounts,
        "pendingRequests": len(pending),
        "recentDoctors": [doctor_out(d, db) for d in sorted(doctors, key=lambda a: a.id, reverse=True)[:5]],
        "recentRequests": [reset_request_out(r, db) for r in pending[:5]],
    }


@router.get("/doctors")
def list_doctors(db: Session = Depends(get_db)):
    rows = db.query(Account).filter_by(role="doctor").order_by(Account.id.desc()).all()
    return {"items": [doctor_out(item, db) for item in rows], "total": len(rows)}


@router.post("/doctors", status_code=201)
def create_doctor(payload: DoctorCreate, db: Session = Depends(get_db)):
    email = normalize_email(payload.email)
    if db.query(Account).filter_by(email=email).first():
        raise HTTPException(status_code=409, detail="هذا البريد الإلكتروني مستخدم بالفعل")
    account = Account(
        email=email,
        password_hash=hash_password(payload.password),
        role="doctor",
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        is_active=True,
        otp_enabled=payload.otpEnabled,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return doctor_out(account, db)


@router.patch("/doctors/{doctor_id}")
def update_doctor(doctor_id: int, payload: DoctorUpdate, db: Session = Depends(get_db)):
    account = db.get(Account, doctor_id)
    if not account or account.role != "doctor":
        raise HTTPException(status_code=404, detail="حساب الطبيب غير موجود")
    if payload.name is not None:
        account.name = payload.name.strip()
    if payload.phone is not None:
        account.phone = payload.phone.strip()
    if payload.isActive is not None:
        account.is_active = payload.isActive
    if payload.otpEnabled is not None:
        account.otp_enabled = payload.otpEnabled
    db.commit()
    db.refresh(account)
    return doctor_out(account, db)


@router.post("/doctors/{doctor_id}/reset-password")
def admin_reset_doctor_password(doctor_id: int, payload: PasswordIn, db: Session = Depends(get_db)):
    account = db.get(Account, doctor_id)
    if not account or account.role != "doctor":
        raise HTTPException(status_code=404, detail="حساب الطبيب غير موجود")
    account.password_hash = hash_password(payload.password)
    db.query(PasswordResetRequest).filter_by(email=account.email, status="pending").update(
        {PasswordResetRequest.status: "resolved", PasswordResetRequest.resolved_at: datetime.utcnow()}
    )
    db.commit()
    return {"ok": True, "message": "تم تعيين كلمة مرور جديدة للطبيب"}


@router.delete("/doctors/{doctor_id}")
def deactivate_doctor(doctor_id: int, db: Session = Depends(get_db)):
    account = db.get(Account, doctor_id)
    if not account or account.role != "doctor":
        raise HTTPException(status_code=404, detail="حساب الطبيب غير موجود")
    account.is_active = False
    db.commit()
    return {"ok": True, "isActive": account.is_active}


@router.get("/reset-requests")
def list_reset_requests(status: str = "", db: Session = Depends(get_db)):
    query = db.query(PasswordResetRequest)
    if status:
        query = query.filter_by(status=status)
    rows = query.order_by(PasswordResetRequest.created_at.desc()).all()
    return {"items": [reset_request_out(item, db) for item in rows], "total": len(rows)}


@router.post("/reset-requests/{request_id}/resolve")
def resolve_reset_request(request_id: int, payload: ResolveRequestIn, db: Session = Depends(get_db)):
    item = db.get(PasswordResetRequest, request_id)
    if not item:
        raise HTTPException(status_code=404, detail="الطلب غير موجود")
    account = db.query(Account).filter_by(email=item.email).first()
    if account:
        account.password_hash = hash_password(payload.password)
        account.is_active = payload.isActive
    item.status = "resolved"
    item.resolved_at = datetime.utcnow()
    db.commit()
    return {"ok": True, "message": "تم تعيين كلمة المرور وإغلاق الطلب"}


@router.post("/reset-requests/{request_id}/dismiss")
def dismiss_reset_request(request_id: int, db: Session = Depends(get_db)):
    item = db.get(PasswordResetRequest, request_id)
    if not item:
        raise HTTPException(status_code=404, detail="الطلب غير موجود")
    item.status = "dismissed"
    item.resolved_at = datetime.utcnow()
    db.commit()
    return {"ok": True}


@router.get("/audit")
def list_audit_logs(
    limit: int = 200,
    q: str = "",
    role: str = "",
    method: str = "",
    db: Session = Depends(get_db),
):
    """سجل تدقيق قابل للبحث والتصفية حسب الدور ونوع الطلب."""
    limit = max(1, min(limit, 500))
    query = db.query(AuditLog)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                AuditLog.action.ilike(like),
                AuditLog.account_name.ilike(like),
                AuditLog.path.ilike(like),
                AuditLog.detail.ilike(like),
            )
        )
    if role:
        query = query.filter(AuditLog.account_role == role)
    if method:
        query = query.filter(AuditLog.method == method.upper())
    rows = query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit).all()

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    total = db.query(func.count(AuditLog.id)).scalar() or 0
    today = (
        db.query(func.count(AuditLog.id))
        .filter(AuditLog.created_at >= today_start)
        .scalar()
        or 0
    )
    failed = (
        db.query(func.count(AuditLog.id))
        .filter(AuditLog.status_code >= 400)
        .scalar()
        or 0
    )
    unique_accounts = (
        db.query(func.count(func.distinct(AuditLog.account_id)))
        .filter(AuditLog.account_id.isnot(None))
        .scalar()
        or 0
    )
    by_role = {
        (row[0] or "guest"): row[1]
        for row in db.query(AuditLog.account_role, func.count(AuditLog.id))
        .group_by(AuditLog.account_role)
        .all()
    }
    return {
        "items": [audit_out(item) for item in rows],
        "total": len(rows),
        "stats": {
            "total": total,
            "today": today,
            "failed": failed,
            "uniqueAccounts": unique_accounts,
            "byRole": by_role,
        },
    }


@router.get("/patients")
def list_patients(db: Session = Depends(get_db)):
    rows = db.query(Patient).order_by(Patient.id.desc()).all()
    items = []
    for patient in rows:
        account = db.query(Account).filter_by(patient_id=patient.id, role="patient").first()
        items.append(
            {
                "id": patient.id,
                "patientCode": patient.patient_code,
                "name": patient.name,
                "age": patient.age,
                "condition": patient.condition,
                "level": patient.level,
                "status": patient.status,
                "account": account_out(account, db) if account else None,
            }
        )
    return {"items": items, "total": len(items)}
