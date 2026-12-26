from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db import get_db
from app.adherence import adherence_overview
from app.models import Assessment, Patient, RehabSession

router = APIRouter(prefix="/therapist", tags=["Therapist"])

TREND_WEEKS = 7


def _weekly_performance(db: Session) -> list[dict]:
    """Average score of completed assessments per week for the trend chart."""
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    current_week_start = today - timedelta(days=today.weekday())
    trend = []
    for offset in range(TREND_WEEKS - 1, -1, -1):
        start = current_week_start - timedelta(weeks=offset)
        end = start + timedelta(weeks=1)
        scores = [
            float(score)
            for (score,) in db.query(Assessment.score).filter(
                Assessment.status == "مكتمل",
                Assessment.score.isnot(None),
                Assessment.assessed_at >= start,
                Assessment.assessed_at < end,
            )
        ]
        trend.append(
            {
                "name": start.strftime("%d/%m"),
                "value": round(sum(scores) / len(scores)) if scores else None,
            }
        )
    return trend


@router.get("/dashboard")
def therapist_dashboard(db: Session = Depends(get_db)):
    today = date.today()
    total = db.query(Patient).count()
    statuses = {
        row[0]: row[1]
        for row in db.query(Patient.status, func.count(Patient.id))
        .group_by(Patient.status)
        .all()
    }
    sessions_today = (
        db.query(RehabSession, Patient)
        .join(Patient)
        .filter(func.date(RehabSession.scheduled_at) == today)
        .order_by(RehabSession.scheduled_at)
        .all()
    )
    completed = (
        db.query(Assessment.score)
        .filter(Assessment.status == "مكتمل", Assessment.score.isnot(None))
        .all()
    )
    before = (
        db.query(Assessment.score)
        .filter(
            Assessment.status == "مكتمل",
            Assessment.score.isnot(None),
            Assessment.assessed_at < datetime.utcnow() - timedelta(days=30),
        )
        .all()
    )

    def avg(values) -> int:
        return round(sum(float(v[0]) for v in values) / len(values)) if values else 0

    follow = sum(v for k, v in statuses.items() if "متابعة" in k)
    review = sum(v for k, v in statuses.items() if "مراجعة" in k)

    recommendations = []
    for patient in (
        db.query(Patient)
        .filter(Patient.status.in_(["يحتاج متابعة", "يحتاج مراجعة"]))
        .limit(4)
        .all()
    ):
        recommendations.append(
            {
                "patient": patient.name,
                "patientId": patient.id,
                "reason": "راجع الخطة والنتائج وسجّل الإجراء المناسب.",
                "priority": "high" if "مراجعة" in patient.status else "medium",
            }
        )

    adherence = adherence_overview(db)
    adherence_items = sorted(
        adherence["items"], key=lambda item: item["adherence"]["compliance"]
    )[:4]
    upcoming = (
        db.query(RehabSession, Patient)
        .join(Patient)
        .filter(
            RehabSession.status == "مجدولة",
            RehabSession.scheduled_at >= datetime.now(),
        )
        .order_by(RehabSession.scheduled_at)
        .limit(5)
        .all()
    )

    return {
        "stats": {
            "totalPatients": total,
            "todaySessions": len(sessions_today),
            "needsReview": review + follow,
            "averageImprovement": max(0, avg(completed) - avg(before)),
        },
        "patientStatus": {
            "stable": statuses.get("مستقر", 0),
            "followUp": follow,
            "review": review,
        },
        "performanceTrend": _weekly_performance(db),
        "todaySessions": [
            {
                "id": session.id,
                "patient": patient.name,
                "patientId": patient.id,
                "type": session.type,
                "time": session.scheduled_at.strftime("%H:%M"),
                "status": session.status,
                "duration": session.duration_minutes,
            }
            for session, patient in sessions_today
        ],
        "adherence": adherence["summary"],
        "adherenceItems": adherence_items,
        "upcomingAppointments": [
            {
                "id": session.id,
                "patient": patient.name,
                "patientId": patient.id,
                "type": session.type,
                "scheduledAt": session.scheduled_at.isoformat(),
                "date": session.scheduled_at.strftime("%Y-%m-%d"),
                "time": session.scheduled_at.strftime("%H:%M"),
                "duration": session.duration_minutes,
            }
            for session, patient in upcoming
        ],
        "aiRecommendations": recommendations,
    }
