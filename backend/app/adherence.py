"""حساب مؤشرات الالتزام للمريض دون الحاجة إلى جداول إضافية.

يعتمد الحساب على الجلسات المسجّلة ونتائج التمارين الموجودة أصلًا في قاعدة البيانات،
لذلك يبقى خفيفًا وقابلًا للتحديث لحظيًا مع كل طلب.
"""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models import ExerciseResult, Patient, RehabSession

COMPLETED = "مكتملة"
CANCELLED = "ملغاة"
SCHEDULED = "مجدولة"
NO_SHOW = "لم يحضر"

RISK_LABELS = {"low": "منتظم", "medium": "متوسط", "high": "مرتفع"}


def local_iso(value: datetime | None) -> str | None:
    """إرجاع وقت محلي بدون تحويل، لأن مواعيد الجلسات تُخزّن محليًا."""
    return value.isoformat() if value else None


def _week_start(moment: datetime) -> datetime:
    start = moment.replace(hour=0, minute=0, second=0, microsecond=0)
    return start - timedelta(days=start.weekday())


def adherence_for(db: Session, patient_id: int, now: datetime | None = None) -> dict:
    now = now or datetime.now()
    sessions = db.query(RehabSession).filter_by(patient_id=patient_id).all()

    completed = sum(1 for s in sessions if s.status == COMPLETED)
    cancelled = sum(1 for s in sessions if s.status == CANCELLED)
    no_show = sum(1 for s in sessions if s.status == NO_SHOW)
    overdue = sum(
        1 for s in sessions if s.status == SCHEDULED and s.scheduled_at < now
    )
    missed = no_show + overdue
    expected = completed + missed
    attendance = round(completed * 100 / expected) if expected else 0

    upcoming = sorted(
        (s for s in sessions if s.status == SCHEDULED and s.scheduled_at >= now),
        key=lambda s: s.scheduled_at,
    )
    next_session = upcoming[0] if upcoming else None

    results = (
        db.query(ExerciseResult)
        .filter(ExerciseResult.patient_id == patient_id)
        .all()
    )
    window7 = now - timedelta(days=7)
    window28 = now - timedelta(days=28)
    days7 = {r.completed_at.date() for r in results if r.completed_at >= window7}
    days28 = {r.completed_at.date() for r in results if r.completed_at >= window28}

    recent_sessions = [
        s for s in sessions if s.status != CANCELLED and s.scheduled_at >= window7
    ]
    recent_done = sum(1 for s in recent_sessions if s.status == COMPLETED)
    weekly = (
        round(recent_done * 100 / len(recent_sessions)) if recent_sessions else 0
    )

    # الأسابيع المتتالية التي شهدت نشاطًا (جلسة مكتملة أو تمرين منجز).
    streak = 0
    cursor = _week_start(now)
    for _ in range(12):
        week_end = cursor + timedelta(days=7)
        has_session = any(
            s.status == COMPLETED and cursor <= s.scheduled_at < week_end
            for s in sessions
        )
        has_result = any(cursor <= r.completed_at < week_end for r in results)
        if has_session or has_result:
            streak += 1
            cursor -= timedelta(days=7)
        else:
            break

    exercise_consistency = round(min(7, len(days7)) * 100 / 7)
    compliance = max(
        0, min(100, round(attendance * 0.65 + exercise_consistency * 0.35))
    )

    if attendance < 50 or compliance < 40:
        risk = "high"
    elif attendance < 75 or exercise_consistency < 45:
        risk = "medium"
    else:
        risk = "low"

    activity_times = [s.scheduled_at for s in sessions if s.status == COMPLETED]
    activity_times += [r.completed_at for r in results]
    last_activity = max(activity_times) if activity_times else None

    return {
        "attendanceRate": attendance,
        "weeklyAdherence": weekly,
        "exerciseDays7": len(days7),
        "exerciseDays28": len(days28),
        "streakWeeks": streak,
        "compliance": compliance,
        "risk": risk,
        "riskLabel": RISK_LABELS[risk],
        "completedSessions": completed,
        "missedSessions": missed,
        "cancelledSessions": cancelled,
        "upcomingSessions": len(upcoming),
        "nextAppointmentAt": local_iso(next_session.scheduled_at)
        if next_session
        else None,
        "nextAppointmentType": next_session.type if next_session else None,
        "lastActivityAt": local_iso(last_activity),
    }


def adherence_overview(db: Session, now: datetime | None = None) -> dict:
    """ملخص التزام لكل المرضى مع متوسط عام وعدد الحالات المعرّضة للانقطاع."""
    now = now or datetime.now()
    patients = db.query(Patient).order_by(Patient.id).all()
    items = []
    for patient in patients:
        items.append(
            {
                "patientId": patient.id,
                "name": patient.name,
                "patientCode": patient.patient_code,
                "status": patient.status,
                "condition": patient.condition,
                "adherence": adherence_for(db, patient.id, now),
            }
        )

    average = round(
        sum(item["adherence"]["compliance"] for item in items) / len(items)
    ) if items else 0
    at_risk = sum(1 for item in items if item["adherence"]["risk"] == "high")
    upcoming = sum(
        1 for item in items if item["adherence"]["nextAppointmentAt"]
    )
    return {
        "items": items,
        "summary": {
            "averageAdherence": average,
            "atRisk": at_risk,
            "patients": len(items),
            "upcoming": upcoming,
        },
    }
