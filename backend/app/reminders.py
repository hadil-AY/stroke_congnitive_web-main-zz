"""توليد تذكيرات المواعيد القادمة مع منع تكرار التذكير لنفس الموعد."""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models import Notification, Patient, RehabSession

REMINDER_WINDOW_HOURS = 24
REMINDER_TYPE = "reminder"


def reminder_candidates(
    db: Session, now: datetime | None = None, window_hours: int = REMINDER_WINDOW_HOURS
) -> list[dict]:
    """المواعيد المؤهلة للتذكير خلال النافذة الزمنية، مع بيان ما أُرسل مسبقًا."""
    now = now or datetime.now()
    end = now + timedelta(hours=window_hours)
    rows = (
        db.query(RehabSession, Patient)
        .join(Patient)
        .filter(
            RehabSession.status == "مجدولة",
            RehabSession.scheduled_at >= now,
            RehabSession.scheduled_at <= end,
        )
        .order_by(RehabSession.scheduled_at)
        .all()
    )

    items = []
    for session, patient in rows:
        already_sent = (
            db.query(Notification)
            .filter(
                Notification.session_id == session.id,
                Notification.type == REMINDER_TYPE,
            )
            .first()
            is not None
        )
        hours_left = (session.scheduled_at - now).total_seconds() / 3600
        items.append(
            {
                "id": session.id,
                "patientId": patient.id,
                "patient": patient.name,
                "patientCode": patient.patient_code,
                "type": session.type,
                "scheduledAt": session.scheduled_at.isoformat(),
                "date": session.scheduled_at.strftime("%Y-%m-%d"),
                "time": session.scheduled_at.strftime("%H:%M"),
                "durationMinutes": session.duration_minutes,
                "hoursLeft": round(hours_left, 1),
                "sent": already_sent,
            }
        )
    return items


def generate_reminders(db: Session, now: datetime | None = None) -> list[dict]:
    """إنشاء إشعارات تذكير للمواعيد التي لم يُرسل لها تذكير سابق."""
    created = []
    for item in reminder_candidates(db, now):
        if item["sent"]:
            continue
        notification = Notification(
            patient_id=item["patientId"],
            session_id=item["id"],
            type=REMINDER_TYPE,
            title=f"تذكير بموعد — {item['patient']}",
            text=(
                f"لديك موعد «{item['type']}» بتاريخ {item['date']} "
                f"الساعة {item['time']} لمدة {item['durationMinutes']} دقيقة."
            ),
            is_read=False,
        )
        db.add(notification)
        created.append(item)
    if created:
        db.commit()
    return created
