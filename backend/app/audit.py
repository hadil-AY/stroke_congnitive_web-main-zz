"""سجل تدقيق خفيف يوثّق العمليات المتغيرة عبر واجهات API."""

from __future__ import annotations

import re
from datetime import datetime

from fastapi import Request

from app.core.config import settings
from app.db import SessionLocal
from app.models import AuditLog

MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# العمليات التي تُسجّل يدويًا من داخل المسار حتى تحمل اسم الحساب الصحيح.
MANUAL_PATHS = {"/api/auth/login", "/api/auth/forgot-password", "/api/auth/otp/verify"}

ACTION_RULES: list[tuple[str, str, str]] = [
    ("POST", r"^/api/auth/change-password$", "تغيير كلمة المرور"),
    ("POST", r"^/api/auth/otp/verify$", "تسجيل دخول عبر OTP"),
    ("POST", r"^/api/admin/doctors$", "إنشاء حساب طبيب"),
    ("PATCH", r"^/api/admin/doctors/\d+$", "تعديل حساب طبيب"),
    ("DELETE", r"^/api/admin/doctors/\d+$", "إيقاف حساب طبيب"),
    ("POST", r"^/api/admin/doctors/\d+/reset-password$", "إعادة تعيين كلمة مرور طبيب"),
    ("POST", r"^/api/admin/reset-requests/\d+/resolve$", "معالجة طلب استعادة كلمة مرور"),
    ("POST", r"^/api/admin/reset-requests/\d+/dismiss$", "رفض طلب استعادة كلمة مرور"),
    ("POST", r"^/api/therapist/patients$", "إضافة مريض"),
    ("POST", r"^/api/therapist/patients/\d+/account$", "إنشاء حساب مريض"),
    ("PUT", r"^/api/therapist/patients/\d+/plan/approve$", "اعتماد خطة المريض"),
    ("POST", r"^/api/therapist/patients/\d+/plan/apply-template/\d+$", "تطبيق قالب خطة"),
    ("POST", r"^/api/therapist/patients/\d+/plan/adaptive/apply$", "تطبيق الصعوبة التكيفية"),
    ("POST", r"^/api/therapist/patients/\d+/plan/exercises/\d+$", "إضافة تمرين للخطة"),
    ("DELETE", r"^/api/therapist/patients/\d+/plan/exercises/\d+$", "إزالة تمرين من الخطة"),
    ("POST", r"^/api/therapist/plan-templates$", "إنشاء قالب خطة"),
    ("PUT", r"^/api/therapist/plan-templates/\d+$", "تعديل قالب خطة"),
    ("PATCH", r"^/api/therapist/plan-templates/\d+$", "تعديل قالب خطة"),
    ("DELETE", r"^/api/therapist/plan-templates/\d+$", "تعطيل قالب خطة"),
    ("POST", r"^/api/therapist/sessions$", "جدولة موعد"),
    ("PATCH", r"^/api/therapist/sessions/\d+/complete$", "إكمال جلسة"),
    ("PATCH", r"^/api/therapist/sessions/\d+/no-show$", "تسجيل عدم حضور"),
    ("PATCH", r"^/api/therapist/sessions/\d+/cancel$", "إلغاء جلسة"),
    ("PATCH", r"^/api/therapist/sessions/\d+$", "تعديل جلسة"),
    ("POST", r"^/api/therapist/assessments$", "إضافة تقييم"),
    ("POST", r"^/api/therapist/reminders/run$", "تشغيل التذكيرات"),
    ("POST", r"^/api/therapist/patients/\d+/messages$", "إرسال رسالة لمريض"),
    ("PATCH", r"^/api/therapist/patients/\d+/messages/read$", "قراءة رسائل مريض"),
    ("POST", r"^/api/therapist/patient-app/results$", "استلام نتيجة تمرين"),
    ("POST", r"^/api/therapist/patient-app/initial-assessment$", "استلام تقييم أولي"),
    ("POST", r"^/api/therapist/patient-app/contact$", "طلب تواصل من المريض"),
    ("PUT", r"^/api/therapist/patient-app/[^/]+/profile$", "تحديث ملف المريض"),
    ("POST", r"^/api/therapist/patient-app/[^/]+/messages$", "رسالة من المريض"),
    ("PATCH", r"^/api/therapist/patient-app/[^/]+/messages/read$", "قراءة رسائل الطبيب"),
    ("PUT", r"^/api/therapist/settings$", "حفظ إعدادات المعالج"),
    ("PATCH", r"^/api/therapist/notifications/read-all$", "قراءة كل الإشعارات"),
    ("PATCH", r"^/api/therapist/notifications/\d+/read$", "قراءة إشعار"),
]


def describe_action(method: str, path: str) -> str:
    for rule_method, pattern, label in ACTION_RULES:
        if rule_method == method and re.match(pattern, path):
            return label
    return f"{method} {path}"


def audit_out(item: AuditLog) -> dict:
    return {
        "id": item.id,
        "accountId": item.account_id,
        "accountName": item.account_name,
        "accountRole": item.account_role,
        "action": item.action,
        "method": item.method,
        "path": item.path,
        "statusCode": item.status_code,
        "ip": item.ip,
        "detail": item.detail,
        "createdAt": item.created_at.isoformat() if item.created_at else None,
    }


def _new_entry(
    *,
    account_id: int | None,
    account_name: str,
    account_role: str,
    action: str,
    method: str,
    path: str,
    status_code: int,
    ip: str = "",
    detail: str = "",
) -> AuditLog:
    return AuditLog(
        account_id=account_id,
        account_name=account_name or "",
        account_role=account_role or "",
        action=action,
        method=method,
        path=path,
        status_code=status_code,
        ip=ip or "",
        detail=detail or "",
    )


def record_audit(request: Request, status_code: int) -> None:
    """تسجيل أي عملية متغيرة بعد تنفيذها دون التأثير على استجابة الطلب."""
    if not settings.audit_enabled:
        return
    method = request.method.upper()
    path = request.url.path
    if method not in MUTATING_METHODS or not path.startswith("/api"):
        return
    if path in MANUAL_PATHS:
        return
    try:
        with SessionLocal() as db:
            db.add(
                _new_entry(
                    account_id=getattr(request.state, "account_id", None),
                    account_name=getattr(request.state, "account_name", ""),
                    account_role=getattr(request.state, "account_role", ""),
                    action=describe_action(method, path),
                    method=method,
                    path=path,
                    status_code=status_code,
                    ip=request.client.host if request.client else "",
                )
            )
            db.commit()
    except Exception:  # noqa: BLE001 - التدقيق لا يجوز أن يعطّل الطلب
        pass


def add_audit(
    db,
    *,
    account=None,
    action: str,
    path: str,
    method: str = "POST",
    status_code: int = 200,
    detail: str = "",
    ip: str = "",
) -> None:
    """إضافة سجل تدقيق يدوي داخل مسار يعرف صاحب العملية."""
    if not settings.audit_enabled:
        return
    try:
        db.add(
            _new_entry(
                account_id=getattr(account, "id", None),
                account_name=getattr(account, "name", "") or getattr(account, "email", ""),
                account_role=getattr(account, "role", ""),
                action=action,
                method=method,
                path=path,
                status_code=status_code,
                ip=ip,
                detail=detail,
            )
        )
        db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()
