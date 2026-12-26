from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.adherence import adherence_for, adherence_overview, local_iso
from app.api.routes.auth import normalize_email
from app.db import get_db
from app.models import Account, Assessment, ChatMessage, Exercise, ExerciseResult, Notification, Patient, PlanExercise, PlanTemplate, RehabSession, TherapistSettings, TreatmentPlan
from app.core.domains import CORE_DOMAINS
from app.reminders import generate_reminders, reminder_candidates
from app.security import get_current_account, hash_password

router = APIRouter(prefix='/therapist', tags=['Therapist portal'])
TRAINING_LEVELS = {1: 'مبتدئ', 2: 'متوسط', 3: 'متقدم'}
TRAINING_LEVEL_CODES = {label: code for code, label in TRAINING_LEVELS.items()}
DOMAIN_LABELS = {item['id']: item['label'] for item in CORE_DOMAINS}
ADAPT_RAISE_THRESHOLD = 85
ADAPT_LOWER_THRESHOLD = 55
ADAPT_MIN_SAMPLE = 3


def _level_name(level: int) -> str:
    return TRAINING_LEVELS.get(int(level or 2), 'متوسط')


def _level_code(value: str | None, fallback: int = 2) -> int:
    return TRAINING_LEVEL_CODES.get(value or '', fallback)


def _plan_payload(plan: TreatmentPlan, db: Session) -> dict:
    template = db.get(PlanTemplate, plan.template_id) if plan.template_id else None
    level = plan.difficulty_level or 2
    return {
        'id': plan.id,
        'title': plan.title,
        'sessionsPerWeek': plan.sessions_per_week,
        'currentWeek': plan.current_week,
        'durationWeeks': plan.duration_weeks or 8,
        'difficultyLevel': level,
        'difficultyLabel': _level_name(level),
        'adaptive': True if plan.adaptive is None else plan.adaptive,
        'templateId': plan.template_id,
        'templateName': template.name if template else None,
        'updatedAt': plan.updated_at.isoformat() if plan.updated_at else None,
    }


def _template_out(template: PlanTemplate, db: Session) -> dict:
    exercises = []
    for item in template.exercises or []:
        if isinstance(item, dict):
            slug = item.get('slug', '')
            level = int(item.get('level', template.difficulty_level or 2) or 2)
        else:
            slug = str(item)
            level = template.difficulty_level or 2
        exercise = db.query(Exercise).filter_by(slug=slug).first() if slug else None
        exercises.append({
            'slug': slug,
            'level': level,
            'levelLabel': _level_name(level),
            'title': exercise.title if exercise else slug,
            'domain': exercise.domain if exercise else '',
        })
    return {
        'id': template.id,
        'name': template.name,
        'description': template.description,
        'targetLevel': template.target_level,
        'difficultyLevel': template.difficulty_level,
        'difficultyLabel': _level_name(template.difficulty_level),
        'durationWeeks': template.duration_weeks,
        'sessionsPerWeek': template.sessions_per_week,
        'domains': template.domains or [],
        'exercises': exercises,
        'exerciseCount': len(exercises),
        'isActive': template.is_active,
        'createdBy': template.created_by,
        'createdAt': template.created_at.isoformat() if template.created_at else None,
        'updatedAt': template.updated_at.isoformat() if template.updated_at else None,
    }


def _recent_results(db: Session, patient_id: int, days: int = 30, limit: int = 80) -> list[ExerciseResult]:
    since = datetime.utcnow() - timedelta(days=days)
    rows = (
        db.query(ExerciseResult)
        .filter(ExerciseResult.patient_id == patient_id, ExerciseResult.completed_at >= since)
        .order_by(ExerciseResult.completed_at.desc())
        .limit(limit)
        .all()
    )
    if not rows:
        rows = (
            db.query(ExerciseResult)
            .filter_by(patient_id=patient_id)
            .order_by(ExerciseResult.completed_at.desc())
            .limit(limit)
            .all()
        )
    return rows


def _domain_averages(rows: list[ExerciseResult]) -> dict:
    grouped: dict[str, list[float]] = {}
    for row in rows:
        grouped.setdefault(row.domain, []).append(float(row.score))
    return {
        domain: {
            'domain': domain,
            'label': DOMAIN_LABELS.get(domain, domain),
            'average': round(sum(scores) / len(scores), 1),
            'count': len(scores),
        }
        for domain, scores in grouped.items()
    }


def _plan_domain_levels(db: Session, plan: TreatmentPlan | None, fallback: int) -> dict:
    levels: dict[str, int] = {}
    if not plan:
        return levels
    rows = (
        db.query(PlanExercise, Exercise)
        .join(Exercise, Exercise.id == PlanExercise.exercise_id)
        .filter(PlanExercise.plan_id == plan.id)
        .all()
    )
    for link, exercise in rows:
        code = _level_code(link.level, fallback)
        levels[exercise.domain] = max(levels.get(exercise.domain, code), code)
    return levels


def _adaptive_payload(db: Session, patient: Patient) -> dict:
    plan = db.query(TreatmentPlan).filter_by(patient_id=patient.id, is_active=True).first()
    current_level = (plan.difficulty_level if plan else None) or _level_code(patient.level, 2)
    rows = _recent_results(db, patient.id)
    averages = _domain_averages(rows)
    plan_levels = _plan_domain_levels(db, plan, current_level)
    domain_order = list(dict.fromkeys(
        list(plan_levels.keys()) + list(patient.assigned_domains or []) + list(averages.keys())
    ))
    domains = []
    for domain in domain_order:
        stat = averages.get(domain)
        current = plan_levels.get(domain, current_level)
        suggested = current
        action = 'keep'
        if stat and stat['count'] >= ADAPT_MIN_SAMPLE:
            if stat['average'] >= ADAPT_RAISE_THRESHOLD and current < 3:
                suggested = current + 1
                action = 'raise'
            elif stat['average'] < ADAPT_LOWER_THRESHOLD and current > 1:
                suggested = current - 1
                action = 'lower'
        domains.append({
            'domain': domain,
            'label': stat['label'] if stat else DOMAIN_LABELS.get(domain, domain),
            'average': stat['average'] if stat else None,
            'count': stat['count'] if stat else 0,
            'currentLevel': current,
            'currentLevelLabel': _level_name(current),
            'suggestedLevel': suggested,
            'suggestedLevelLabel': _level_name(suggested),
            'action': action,
            'actionLabel': {'raise': 'رفع المستوى', 'lower': 'خفض المستوى', 'keep': 'الحفاظ على المستوى'}[action],
        })
    overall = round(sum(float(row.score) for row in rows) / len(rows), 1) if rows else None
    suggested_level = current_level
    reason = 'لا توجد نتائج كافية لاقتراح تغيير.'
    if len(rows) >= ADAPT_MIN_SAMPLE and overall is not None:
        if overall >= ADAPT_RAISE_THRESHOLD and current_level < 3:
            suggested_level = current_level + 1
            reason = 'متوسط النتائج الأخيرة مرتفع، يمكن رفع مستوى الصعوبة.'
        elif overall < ADAPT_LOWER_THRESHOLD and current_level > 1:
            suggested_level = current_level - 1
            reason = 'متوسط النتائج الأخيرة منخفض، يُفضّل تخفيف مستوى الصعوبة.'
        else:
            reason = 'الأداء مستقر ضمن النطاق المناسب، لا حاجة لتغيير المستوى.'
    return {
        'patientId': patient.id,
        'hasPlan': plan is not None,
        'adaptive': (True if plan.adaptive is None else bool(plan.adaptive)) if plan else False,
        'currentLevel': current_level,
        'currentLevelLabel': _level_name(current_level),
        'suggestedLevel': suggested_level,
        'suggestedLevelLabel': _level_name(suggested_level),
        'changed': suggested_level != current_level,
        'overallAverage': overall,
        'sampleSize': len(rows),
        'minSample': ADAPT_MIN_SAMPLE,
        'raiseThreshold': ADAPT_RAISE_THRESHOLD,
        'lowerThreshold': ADAPT_LOWER_THRESHOLD,
        'reason': reason,
        'domains': domains,
    }


def _apply_adaptive_levels(db: Session, patient: Patient, plan: TreatmentPlan, payload: dict) -> list[dict]:
    """تحديث مستوى الخطة والتمارين وفق توصيات الصعوبة التكيفية."""
    plan.difficulty_level = payload['suggestedLevel']
    plan.updated_at = datetime.utcnow()
    changes = []
    rows = (
        db.query(PlanExercise, Exercise)
        .join(Exercise, Exercise.id == PlanExercise.exercise_id)
        .filter(PlanExercise.plan_id == plan.id)
        .all()
    )
    for link, exercise in rows:
        recommendation = next(
            (item for item in payload['domains'] if item['domain'] == exercise.domain),
            None,
        )
        if not recommendation:
            continue
        if recommendation['suggestedLevel'] == recommendation['currentLevel']:
            continue
        new_label = _level_name(recommendation['suggestedLevel'])
        if link.level != new_label:
            link.level = new_label
            changes.append({
                'exerciseId': exercise.id,
                'title': exercise.title,
                'domain': exercise.domain,
                'level': new_label,
            })
    patient.level = _level_name(payload['suggestedLevel'])
    return changes


def _maybe_auto_adapt(db: Session, patient: Patient) -> dict | None:
    """تعديل تلقائي هادئ بعد وصول 3 نتائج جديدة على الأقل منذ آخر تعديل."""
    plan = db.query(TreatmentPlan).filter_by(patient_id=patient.id, is_active=True).first()
    if not plan or plan.adaptive is False:
        return None
    payload = _adaptive_payload(db, patient)
    if payload['sampleSize'] < ADAPT_MIN_SAMPLE:
        return None
    if not plan.updated_at:
        return None
    new_results = (
        db.query(ExerciseResult)
        .filter(
            ExerciseResult.patient_id == patient.id,
            ExerciseResult.completed_at >= plan.updated_at,
        )
        .count()
    )
    if new_results < ADAPT_MIN_SAMPLE:
        return None
    has_domain_change = any(item['action'] != 'keep' for item in payload['domains'])
    if not payload['changed'] and not has_domain_change:
        return None
    changes = _apply_adaptive_levels(db, patient, plan, payload)
    db.commit()
    return {
        'changed': True,
        'level': payload['suggestedLevel'],
        'levelLabel': payload['suggestedLevelLabel'],
        'previousLevel': payload['currentLevel'],
        'updatedExercises': len(changes),
        'reason': payload['reason'],
    }

def utc_iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')

def patient_out(p, db):
    latest = db.query(Assessment).filter_by(patient_id=p.id, status='مكتمل').order_by(Assessment.assessed_at.desc()).first()
    last = db.query(RehabSession).filter_by(patient_id=p.id).filter(RehabSession.status == 'مكتملة').order_by(RehabSession.scheduled_at.desc()).first()
    account = db.query(Account).filter_by(patient_id=p.id, role='patient').first()
    return {'id':p.id,'patientCode':p.patient_code,'name':p.name,'age':p.age,'phone':p.phone,'gender':p.gender,'strokeDate':p.stroke_date,'affectedSide':p.affected_side,'emergencyContact':p.emergency_contact,'address':p.address,'condition':p.condition,'diagnosis':p.diagnosis,'level':p.level,'status':p.status,'assessmentStatus':p.assessment_status,'baselineScores':p.baseline_scores or {},'assignedDomains':p.assigned_domains or [],'clinicianPlanNote':p.clinician_plan_note,'progress':round(latest.score or 0) if latest else 0,'lastSession':last.scheduled_at.isoformat() if last else None,'createdAt':p.created_at.isoformat(),'adherence':adherence_for(db,p.id),'account':({'email':account.email,'isActive':account.is_active} if account else None)}
def exercise_out(x):
    return {'id':x.id,'slug':x.slug,'title':x.title,'domain':x.domain,'level':x.level,'durationMinutes':x.duration_minutes,'description':x.description,'isActive':x.is_active,'completionRate':x.completion_rate}
def message_out(m):
    return {'id':m.id,'patientId':m.patient_id,'fromDoctor':m.from_doctor,'senderName':m.sender_name,'text':m.text,'sentAt':m.sent_at.isoformat(),'readByDoctor':m.read_by_doctor,'readByPatient':m.read_by_patient}
def doctor_display_name(db):
    item = db.get(TherapistSettings, 1)
    name = (item.profile or {}).get('name') if item else ''
    return name or 'المعالج المتابع'

class PatientCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    age: Optional[int] = Field(default=None, ge=1, le=120)
    condition: str = 'تأهيل معرفي'
    diagnosis: str = 'احتياج لبرنامج تأهيل معرفي'
    level: str = 'مبتدئ'
    status: str = 'مستقر'
    assignedDomains: list[str] = Field(default_factory=list)
    phone: str = Field(default='', max_length=40)
    gender: str = Field(default='', max_length=20)
    email: Optional[str] = Field(default=None, max_length=180)
    password: Optional[str] = Field(default=None, min_length=6, max_length=200)

class PatientAccountCreate(BaseModel):
    email: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=6, max_length=200)
class SessionCreate(BaseModel):
    patientId: int
    exerciseId: Optional[int] = None
    type: str
    scheduledAt: datetime
    durationMinutes: int = Field(default=30, ge=1, le=240)
class SessionUpdate(BaseModel):
    type: Optional[str] = Field(default=None, min_length=2, max_length=180)
    scheduledAt: Optional[datetime] = None
    durationMinutes: Optional[int] = Field(default=None, ge=1, le=240)
    score: Optional[float] = Field(default=None, ge=0, le=100)
class SessionComplete(BaseModel):
    score: Optional[float] = Field(default=None, ge=0, le=100)
class AssessmentCreate(BaseModel):
    patientId: int
    type: str
    domains: list[str]
    assessedAt: datetime = Field(default_factory=datetime.utcnow)
    durationMinutes: int = 0
    score: Optional[float] = Field(default=None, ge=0, le=100)
    domainScores: dict[str, float] = Field(default_factory=dict)
    status: str = 'مجدول'
class ResultIn(BaseModel):
    resultKey: str = Field(min_length=4, max_length=100)
    patientCode: str
    exerciseSlug: str
    domain: str
    level: int = Field(ge=1, le=20)
    score: float = Field(ge=0, le=100)
    durationSeconds: float = Field(gt=0)
    responseTimeMs: Optional[float] = None
    completedAt: datetime = Field(default_factory=datetime.utcnow)

class InitialAssessmentIn(BaseModel):
    patientCode: str
    domainScores: dict[str, float]
    durationMinutes: int = Field(default=0, ge=0, le=240)
    assessedAt: datetime = Field(default_factory=datetime.utcnow)

class PatientAppLookup(BaseModel):
    patientCode: str

class ContactRequestIn(BaseModel):
    patientCode: str
    kind: str = Field(default='طلب تواصل', min_length=2, max_length=80)
    message: str = Field(min_length=3, max_length=1000)

class ChatMessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)

class PatientProfileUpdate(BaseModel):
    fullName: Optional[str] = Field(default=None, min_length=2, max_length=160)
    age: Optional[int] = Field(default=None, ge=1, le=120)
    phone: Optional[str] = Field(default=None, max_length=40)
    gender: Optional[str] = Field(default=None, max_length=20)
    strokeDate: Optional[str] = Field(default=None, max_length=20)
    diagnosis: Optional[str] = Field(default=None, max_length=240)
    affectedSide: Optional[str] = Field(default=None, max_length=40)
    emergencyContact: Optional[str] = Field(default=None, max_length=180)
    address: Optional[str] = Field(default=None, max_length=240)


class PlanTemplateExerciseIn(BaseModel):
    slug: str = Field(min_length=2, max_length=100)
    level: int = Field(default=2, ge=1, le=3)


class PlanTemplateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default='', max_length=1000)
    targetLevel: str = Field(default='متوسط', max_length=40)
    difficultyLevel: int = Field(default=2, ge=1, le=3)
    durationWeeks: int = Field(default=8, ge=1, le=52)
    sessionsPerWeek: int = Field(default=3, ge=1, le=14)
    domains: list[str] = Field(default_factory=list)
    exercises: list[PlanTemplateExerciseIn] = Field(default_factory=list)
    isActive: bool = True

@router.get('/domains')
def domains(): return CORE_DOMAINS

@router.get('/patient-app/{patient_code}/home')
def patient_app_home(patient_code: str, db: Session = Depends(get_db)):
    """Development contract for patient app; add patient authentication before production."""
    patient = db.query(Patient).filter_by(patient_code=patient_code).first()
    if not patient: raise HTTPException(404, 'رمز المريض غير معروف')
    plan = db.query(TreatmentPlan).filter_by(patient_id=patient.id, is_active=True).first()
    assigned = []
    if plan:
        assigned = [exercise_out(row) for row in db.query(Exercise).join(PlanExercise, PlanExercise.exercise_id == Exercise.id).filter(PlanExercise.plan_id == plan.id, Exercise.is_active == True).all()]
    assessments = db.query(Assessment).filter_by(patient_id=patient.id).order_by(Assessment.assessed_at.desc()).limit(20).all()
    results = db.query(ExerciseResult).filter_by(patient_id=patient.id).order_by(ExerciseResult.completed_at.desc()).limit(100).all()
    scheduled_sessions = db.query(RehabSession).filter_by(patient_id=patient.id).order_by(RehabSession.scheduled_at.desc()).limit(100).all()
    therapist_settings = db.get(TherapistSettings, 1)
    doctor_name = (therapist_settings.profile or {}).get('name', '') if therapist_settings else ''
    adherence = adherence_for(db, patient.id)
    return {
        'patient': {'id':patient.id,'patientCode':patient.patient_code,'name':patient.name,'age':patient.age,'phone':patient.phone,'gender':patient.gender,'strokeDate':patient.stroke_date,'affectedSide':patient.affected_side,'emergencyContact':patient.emergency_contact,'address':patient.address,'condition':patient.condition,'diagnosis':patient.diagnosis,'doctorName':doctor_name,'level':patient.level,'currentLevel':TRAINING_LEVEL_CODES.get(patient.level, 1),'assessmentStatus':patient.assessment_status,'baselineScores':patient.baseline_scores or {},'assignedDomains':patient.assigned_domains or [],'planNote':patient.clinician_plan_note},
        'plan': None if not plan else {**_plan_payload(plan, db), 'exercises':assigned},
        'sessions':[{'id':s.id,'type':s.type,'scheduledAt':local_iso(s.scheduled_at),'durationMinutes':s.duration_minutes,'score':s.score,'status':s.status} for s in scheduled_sessions],
        'assessments':[{'id':a.id,'type':a.type,'domains':a.domains or [],'domainScores':a.domain_scores or {},'assessedAt':utc_iso(a.assessed_at),'durationMinutes':a.duration_minutes,'score':a.score,'status':a.status} for a in assessments],
        'results':[{'resultKey':r.result_key,'exerciseSlug':r.exercise_slug,'domain':r.domain,'level':r.level,'score':r.score,'durationSeconds':r.duration_seconds,'responseTimeMs':r.response_time_ms,'completedAt':r.completed_at.isoformat()} for r in results],
        'nextAppointment': (None if not adherence['nextAppointmentAt'] else {'scheduledAt':adherence['nextAppointmentAt'],'type':adherence['nextAppointmentType']}),
        'adherence': adherence,
    }

@router.post('/patient-app/initial-assessment', status_code=201)
def patient_app_initial_assessment(payload: InitialAssessmentIn, db: Session = Depends(get_db)):
    patient = db.query(Patient).filter_by(patient_code=payload.patientCode).first()
    if not patient: raise HTTPException(404, 'رمز المريض غير معروف')
    allowed = {item['id'] for item in CORE_DOMAINS}
    if not payload.domainScores or any(key not in allowed or value < 0 or value > 100 for key, value in payload.domainScores.items()):
        raise HTTPException(422, 'نتائج المجالات غير صالحة')
    score = sum(payload.domainScores.values()) / len(payload.domainScores)
    assessment = Assessment(patient_id=patient.id,type='التقييم المعرفي الأولي',domains=list(payload.domainScores),domain_scores=payload.domainScores,assessed_at=payload.assessedAt,duration_minutes=payload.durationMinutes,score=score,status='بانتظار المراجعة',source='patient_app')
    patient.baseline_scores = payload.domainScores
    patient.assessment_status = 'pending_review'
    db.add(assessment)
    db.commit()
    db.refresh(assessment)
    return {'assessmentId':assessment.id,'status':patient.assessment_status}

@router.post('/patient-app/contact', status_code=201)
def patient_app_contact(payload: ContactRequestIn, db: Session = Depends(get_db)):
    patient = db.query(Patient).filter_by(patient_code=payload.patientCode).first()
    if not patient: raise HTTPException(404, 'رمز المريض غير معروف')
    item = Notification(patient_id=patient.id, type='therapist', title=f'{payload.kind} — {patient.name}', text=payload.message)
    db.add(item); db.commit(); db.refresh(item)
    return {'ok':True,'requestId':item.id,'message':'تم إرسال الطلب إلى فريق المعالجة'}

@router.put('/patient-app/{patient_code}/profile')
def update_patient_app_profile(patient_code: str, payload: PatientProfileUpdate, db: Session = Depends(get_db)):
    patient = db.query(Patient).filter_by(patient_code=patient_code).first()
    if not patient: raise HTTPException(404, 'رمز المريض غير معروف')
    fields = {
        'fullName':'name', 'age':'age', 'phone':'phone', 'gender':'gender',
        'strokeDate':'stroke_date', 'diagnosis':'diagnosis', 'affectedSide':'affected_side',
        'emergencyContact':'emergency_contact', 'address':'address',
    }
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key == 'fullName' and value is not None:
            value = value.strip()
            if not value: raise HTTPException(422, 'الاسم الكامل مطلوب')
        if value is not None or key == 'age': setattr(patient, fields[key], value)
    db.commit(); db.refresh(patient)
    return {'ok':True,'patient':patient_out(patient,db)}

@router.get('/patients')
def patients(q: str = '', status: str = '', db: Session = Depends(get_db)):
    query = db.query(Patient)
    if status: query = query.filter(Patient.status == status)
    if q: query = query.filter((Patient.name.ilike(f'%{q}%')) | (Patient.patient_code.ilike(f'%{q}%')) | (Patient.condition.ilike(f'%{q}%')))
    rows = query.order_by(Patient.id).all()
    return {'items':[patient_out(p,db) for p in rows], 'total':len(rows)}

def _create_patient_account(db: Session, patient: Patient, email: str, password: str) -> Account:
    normalized = normalize_email(email)
    if db.query(Account).filter_by(email=normalized).first():
        raise HTTPException(409, 'هذا البريد الإلكتروني مستخدم بالفعل')
    if len(password or '') < 6:
        raise HTTPException(422, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل')
    account = Account(
        email=normalized,
        password_hash=hash_password(password),
        role='patient',
        name=patient.name,
        patient_id=patient.id,
        is_active=True,
    )
    db.add(account)
    return account


@router.post('/patients', status_code=201)
def create_patient(payload: PatientCreate, db: Session = Depends(get_db)):
    allowed = {d['id'] for d in CORE_DOMAINS}
    if any(x not in allowed for x in payload.assignedDomains): raise HTTPException(422, 'مجال معرفي غير معروف')
    p = Patient(patient_code=f'P-{datetime.utcnow():%y%m%d%H%M%S%f}', name=payload.name, phone=payload.phone, gender=payload.gender, age=payload.age, condition=payload.condition, diagnosis=payload.diagnosis, level=payload.level, status=payload.status, assigned_domains=payload.assignedDomains or list(allowed))
    db.add(p)
    db.flush()
    if payload.email:
        if not payload.password:
            raise HTTPException(422, 'أدخل كلمة مرور لحساب المريض')
        _create_patient_account(db, p, payload.email, payload.password)
    db.commit(); db.refresh(p)
    return patient_out(p,db)


@router.post('/patients/{patient_id}/account', status_code=201)
def create_patient_account(patient_id: int, payload: PatientAccountCreate, db: Session = Depends(get_db)):
    patient = db.get(Patient, patient_id)
    if not patient: raise HTTPException(404, 'المريض غير موجود')
    existing = db.query(Account).filter_by(patient_id=patient.id, role='patient').first()
    if existing: raise HTTPException(409, 'هذا المريض لديه حساب دخول بالفعل')
    account = _create_patient_account(db, patient, payload.email, payload.password)
    db.commit(); db.refresh(account)
    return {'ok': True, 'email': account.email, 'patientCode': patient.patient_code}

@router.get('/patients/{patient_id}')
def patient_detail(patient_id:int, db:Session=Depends(get_db)):
    p=db.get(Patient,patient_id)
    if not p: raise HTTPException(404,'المريض غير موجود')
    plans=db.query(TreatmentPlan).filter_by(patient_id=p.id,is_active=True).all()
    sessions=db.query(RehabSession).filter_by(patient_id=p.id).order_by(RehabSession.scheduled_at.desc()).limit(20).all()
    assessments=db.query(Assessment).filter_by(patient_id=p.id).order_by(Assessment.assessed_at.desc()).limit(20).all()
    plan=plans[0] if plans else None
    assigned=[]
    if plan:
        assigned=[exercise_out(x) for x in db.query(Exercise).join(PlanExercise,PlanExercise.exercise_id==Exercise.id).filter(PlanExercise.plan_id==plan.id).all()]
    return {**patient_out(p,db),'plan':({**_plan_payload(plan, db),'exercises':assigned} if plan else None),'sessions':[{'id':s.id,'type':s.type,'scheduledAt':local_iso(s.scheduled_at),'durationMinutes':s.duration_minutes,'score':s.score,'status':s.status} for s in sessions],'assessments':[{'id':a.id,'type':a.type,'domains':a.domains,'domainScores':a.domain_scores,'assessedAt':a.assessed_at.isoformat(),'durationMinutes':a.duration_minutes,'score':a.score,'status':a.status} for a in assessments]}

@router.get('/exercises')
def exercises(domain:str='', q:str='', db:Session=Depends(get_db)):
    query=db.query(Exercise).filter_by(is_active=True)
    if domain: query=query.filter_by(domain=domain)
    if q: query=query.filter(Exercise.title.ilike(f'%{q}%'))
    rows=query.order_by(Exercise.domain,Exercise.id).all()
    return {'items':[exercise_out(x) for x in rows],'total':len(rows)}

@router.post('/patients/{patient_id}/plan/exercises/{exercise_id}',status_code=201)
def assign_exercise(patient_id:int,exercise_id:int,db:Session=Depends(get_db)):
    if not db.get(Patient,patient_id): raise HTTPException(404,'المريض غير موجود')
    if not db.get(Exercise,exercise_id): raise HTTPException(404,'التمرين غير موجود')
    plan=db.query(TreatmentPlan).filter_by(patient_id=patient_id,is_active=True).first()
    if not plan: plan=TreatmentPlan(patient_id=patient_id); db.add(plan); db.flush()
    exists=db.query(PlanExercise).filter_by(plan_id=plan.id,exercise_id=exercise_id).first()
    if not exists: db.add(PlanExercise(plan_id=plan.id,exercise_id=exercise_id)); db.commit()
    return {'ok':True,'planId':plan.id}

@router.delete('/patients/{patient_id}/plan/exercises/{exercise_id}',status_code=204)
def remove_plan_exercise(patient_id:int,exercise_id:int,db:Session=Depends(get_db)):
    if not db.get(Patient,patient_id): raise HTTPException(404,'المريض غير موجود')
    plan=db.query(TreatmentPlan).filter_by(patient_id=patient_id,is_active=True).first()
    if not plan: raise HTTPException(404,'لا توجد خطة نشطة للمريض')
    link=db.query(PlanExercise).filter_by(plan_id=plan.id,exercise_id=exercise_id).first()
    if not link: raise HTTPException(404,'التمرين غير موجود في خطة المريض')
    db.delete(link); db.commit()


# ===================== قوالب الخطط العلاجية =====================

def _validated_template_payload(payload: PlanTemplateIn, db: Session) -> tuple[list[str], list[dict]]:
    allowed = {item['id'] for item in CORE_DOMAINS}
    if any(domain not in allowed for domain in payload.domains):
        raise HTTPException(422, 'يوجد مجال معرفي غير معروف')
    exercises = []
    seen = set()
    for item in payload.exercises:
        exercise = db.query(Exercise).filter_by(slug=item.slug.strip()).first()
        if not exercise:
            raise HTTPException(422, f'التمرين «{item.slug}» غير معروف')
        if exercise.slug in seen:
            continue
        seen.add(exercise.slug)
        exercises.append({'slug': exercise.slug, 'level': item.level})
    domains = list(dict.fromkeys(payload.domains))
    if not domains and seen:
        domains = [
            row[0]
            for row in db.query(Exercise.domain)
            .filter(Exercise.slug.in_(seen))
            .distinct()
            .all()
        ]
    return domains, exercises


@router.get('/plan-templates')
def list_plan_templates(q: str = '', include_inactive: bool = False, db: Session = Depends(get_db)):
    query = db.query(PlanTemplate)
    if not include_inactive:
        query = query.filter_by(is_active=True)
    if q.strip():
        like = f'%{q.strip()}%'
        query = query.filter(PlanTemplate.name.ilike(like) | PlanTemplate.description.ilike(like))
    rows = query.order_by(PlanTemplate.id.desc()).all()
    items = [_template_out(template, db) for template in rows]
    return {
        'items': items,
        'total': len(items),
        'stats': {
            'active': sum(1 for item in items if item['isActive']),
            'domains': len({domain for item in items for domain in item['domains']}),
            'averageWeeks': round(sum(item['durationWeeks'] for item in items) / len(items)) if items else 0,
        },
    }


@router.post('/plan-templates', status_code=201)
def create_plan_template(
    payload: PlanTemplateIn,
    db: Session = Depends(get_db),
    account: Account = Depends(get_current_account),
):
    domains, exercises = _validated_template_payload(payload, db)
    template = PlanTemplate(
        name=payload.name.strip(),
        description=payload.description.strip(),
        target_level=payload.targetLevel,
        difficulty_level=payload.difficultyLevel,
        duration_weeks=payload.durationWeeks,
        sessions_per_week=payload.sessionsPerWeek,
        domains=domains,
        exercises=exercises,
        is_active=payload.isActive,
        created_by=account.name or account.email,
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    return _template_out(template, db)


@router.put('/plan-templates/{template_id}')
def update_plan_template(
    template_id: int,
    payload: PlanTemplateIn,
    db: Session = Depends(get_db),
):
    template = db.get(PlanTemplate, template_id)
    if not template:
        raise HTTPException(404, 'قالب الخطة غير موجود')
    domains, exercises = _validated_template_payload(payload, db)
    template.name = payload.name.strip()
    template.description = payload.description.strip()
    template.target_level = payload.targetLevel
    template.difficulty_level = payload.difficultyLevel
    template.duration_weeks = payload.durationWeeks
    template.sessions_per_week = payload.sessionsPerWeek
    template.domains = domains
    template.exercises = exercises
    template.is_active = payload.isActive
    template.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(template)
    return _template_out(template, db)


@router.delete('/plan-templates/{template_id}')
def deactivate_plan_template(template_id: int, db: Session = Depends(get_db)):
    template = db.get(PlanTemplate, template_id)
    if not template:
        raise HTTPException(404, 'قالب الخطة غير موجود')
    template.is_active = False
    template.updated_at = datetime.utcnow()
    db.commit()
    return {'ok': True, 'isActive': False}


@router.post('/patients/{patient_id}/plan/apply-template/{template_id}')
def apply_plan_template(
    patient_id: int,
    template_id: int,
    db: Session = Depends(get_db),
):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(404, 'المريض غير موجود')
    template = db.get(PlanTemplate, template_id)
    if not template or not template.is_active:
        raise HTTPException(404, 'قالب الخطة غير موجود أو غير مفعّل')
    plan = db.query(TreatmentPlan).filter_by(patient_id=patient.id, is_active=True).first()
    if not plan:
        plan = TreatmentPlan(patient_id=patient.id, is_active=True)
        db.add(plan)
        db.flush()
    plan.title = f'{template.name} — {patient.name}'
    plan.sessions_per_week = template.sessions_per_week
    plan.current_week = 1
    plan.template_id = template.id
    plan.adaptive = True
    plan.difficulty_level = template.difficulty_level
    plan.duration_weeks = template.duration_weeks
    plan.updated_at = datetime.utcnow()
    db.query(PlanExercise).filter_by(plan_id=plan.id).delete()
    for item in template.exercises or []:
        slug = item.get('slug') if isinstance(item, dict) else str(item)
        level = int(item.get('level', template.difficulty_level) or 2) if isinstance(item, dict) else template.difficulty_level
        exercise = db.query(Exercise).filter_by(slug=slug).first()
        if not exercise:
            continue
        db.add(PlanExercise(plan_id=plan.id, exercise_id=exercise.id, level=_level_name(level)))
    if template.domains:
        patient.assigned_domains = template.domains
    patient.level = template.target_level
    db.commit()
    db.refresh(plan)
    assigned = [
        exercise_out(exercise)
        for exercise in db.query(Exercise)
        .join(PlanExercise, PlanExercise.exercise_id == Exercise.id)
        .filter(PlanExercise.plan_id == plan.id)
        .all()
    ]
    return {'ok': True, 'plan': {**_plan_payload(plan, db), 'exercises': assigned}}


# ===================== الصعوبة التكيفية =====================

@router.get('/patients/{patient_id}/plan/adaptive')
def get_adaptive_plan(patient_id: int, db: Session = Depends(get_db)):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(404, 'المريض غير موجود')
    return _adaptive_payload(db, patient)


@router.post('/patients/{patient_id}/plan/adaptive/apply')
def apply_adaptive_plan(patient_id: int, db: Session = Depends(get_db)):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(404, 'المريض غير موجود')
    plan = db.query(TreatmentPlan).filter_by(patient_id=patient.id, is_active=True).first()
    if not plan:
        plan = TreatmentPlan(
            patient_id=patient.id,
            title=f'خطة التأهيل المعرفي — {patient.name}',
            difficulty_level=_level_code(patient.level, 2),
            is_active=True,
        )
        db.add(plan)
        db.flush()
    payload = _adaptive_payload(db, patient)
    changes = _apply_adaptive_levels(db, patient, plan, payload)
    db.commit()
    db.refresh(plan)
    return {
        'ok': True,
        'plan': _plan_payload(plan, db),
        'adaptive': _adaptive_payload(db, patient),
        'updatedExercises': len(changes),
        'changes': changes,
    }


def _naive_local(value: datetime) -> datetime:
    """تحويل أي وقت واعٍ بالمنطقة الزمنية إلى وقت محلي بسيط."""
    if value.tzinfo is not None:
        return value.astimezone().replace(tzinfo=None)
    return value


def _session_item(s: RehabSession, p: Patient) -> dict:
    return {
        'id': s.id,
        'patientId': p.id,
        'patient': p.name,
        'patientCode': p.patient_code,
        'type': s.type,
        'scheduledAt': local_iso(s.scheduled_at),
        'durationMinutes': s.duration_minutes,
        'score': s.score,
        'status': s.status,
    }


def _ensure_no_conflict(db: Session, scheduled_at: datetime, duration: int, exclude_id: int | None = None) -> None:
    """نموذج طبيب واحد: أي تداخل مع جلسة غير ملغاة يُعد تعارضًا."""
    end = scheduled_at + timedelta(minutes=duration)
    query = db.query(RehabSession).filter(RehabSession.status != 'ملغاة')
    if exclude_id:
        query = query.filter(RehabSession.id != exclude_id)
    for existing in query.all():
        existing_end = existing.scheduled_at + timedelta(minutes=existing.duration_minutes or 30)
        if scheduled_at < existing_end and existing.scheduled_at < end:
            raise HTTPException(
                409,
                f"يوجد تعارض مع موعد آخر من {existing.scheduled_at:%H:%M} إلى {existing_end:%H:%M}",
            )


@router.get('/sessions')
def sessions(db:Session=Depends(get_db)):
    rows=db.query(RehabSession,Patient).join(Patient).order_by(RehabSession.scheduled_at.desc()).all()
    return {'items':[_session_item(s,p) for s,p in rows],'total':len(rows)}


@router.get('/availability')
def availability(date: str = '', db: Session = Depends(get_db)):
    """أوقات العمل المتاحة في يوم محدد (08:00–18:00 بفواصل 30 دقيقة)."""
    try:
        target = datetime.strptime(date, '%Y-%m-%d').date() if date else datetime.now().date()
    except ValueError:
        raise HTTPException(422, 'صيغة التاريخ غير صحيحة')
    day_sessions = [
        s for s in db.query(RehabSession).filter(RehabSession.status != 'ملغاة').all()
        if s.scheduled_at.date() == target
    ]
    slots = []
    cursor = datetime.combine(target, datetime.min.time()).replace(hour=8)
    work_end = cursor.replace(hour=18)
    while cursor < work_end:
        slot_end = cursor + timedelta(minutes=30)
        busy = next(
            (
                s for s in day_sessions
                if cursor < s.scheduled_at + timedelta(minutes=s.duration_minutes or 30)
                and s.scheduled_at < slot_end
            ),
            None,
        )
        slots.append({
            'time': cursor.strftime('%H:%M'),
            'available': busy is None,
            'sessionId': busy.id if busy else None,
        })
        cursor = slot_end
    return {'date': target.isoformat(), 'slots': slots}


@router.post('/sessions',status_code=201)
def create_session(payload:SessionCreate,db:Session=Depends(get_db)):
    patient = db.get(Patient,payload.patientId)
    if not patient: raise HTTPException(404,'المريض غير موجود')
    scheduled_at = _naive_local(payload.scheduledAt)
    _ensure_no_conflict(db, scheduled_at, payload.durationMinutes)
    s=RehabSession(patient_id=payload.patientId,exercise_id=payload.exerciseId,type=payload.type,scheduled_at=scheduled_at,duration_minutes=payload.durationMinutes,status='مجدولة')
    db.add(s); db.commit(); db.refresh(s)
    return _session_item(s,patient)


@router.patch('/sessions/{session_id}')
def update_session(session_id:int, payload:SessionUpdate, db:Session=Depends(get_db)):
    session=db.get(RehabSession,session_id)
    if not session: raise HTTPException(404,'الجلسة غير موجودة')
    if session.status == 'ملغاة': raise HTTPException(409,'لا يمكن تعديل جلسة ملغاة')
    data = payload.model_dump(exclude_unset=True)
    scheduled_at = _naive_local(data['scheduledAt']) if data.get('scheduledAt') else session.scheduled_at
    duration = data.get('durationMinutes', session.duration_minutes)
    if session.status == 'مكتملة' and 'scheduledAt' in data:
        raise HTTPException(409,'لا يمكن تغيير موعد جلسة مكتملة')
    if 'scheduledAt' in data or 'durationMinutes' in data:
        _ensure_no_conflict(db, scheduled_at, duration, exclude_id=session.id)
    if data.get('type'): session.type = data['type']
    if data.get('scheduledAt'): session.scheduled_at = scheduled_at
    if data.get('durationMinutes'): session.duration_minutes = duration
    if 'score' in data: session.score = data['score']
    db.commit(); db.refresh(session)
    patient = db.get(Patient, session.patient_id)
    return _session_item(session, patient)


@router.patch('/sessions/{session_id}/complete')
def complete_session(session_id:int, payload:SessionComplete | None = None, db:Session=Depends(get_db)):
    session=db.get(RehabSession,session_id)
    if not session: raise HTTPException(404,'الجلسة غير موجودة')
    if session.status == 'ملغاة': raise HTTPException(409,'لا يمكن إكمال جلسة ملغاة')
    session.status='مكتملة'
    if payload and payload.score is not None: session.score=payload.score
    db.commit()
    return {'ok':True,'status':session.status,'score':session.score}


@router.patch('/sessions/{session_id}/no-show')
def no_show_session(session_id:int,db:Session=Depends(get_db)):
    session=db.get(RehabSession,session_id)
    if not session: raise HTTPException(404,'الجلسة غير موجودة')
    if session.status == 'مكتملة': raise HTTPException(409,'لا يمكن تسجيل غياب لجلسة مكتملة')
    session.status='لم يحضر'; db.commit()
    return {'ok':True,'status':session.status}


@router.patch('/sessions/{session_id}/cancel')
def cancel_session(session_id:int,db:Session=Depends(get_db)):
    session=db.get(RehabSession,session_id)
    if not session: raise HTTPException(404,'الجلسة غير موجودة')
    if session.status == 'مكتملة': raise HTTPException(409,'لا يمكن إلغاء جلسة مكتملة')
    session.status='ملغاة'; db.commit()
    return {'ok':True,'status':session.status}


@router.get('/adherence')
def adherence(db:Session=Depends(get_db)):
    return adherence_overview(db)


@router.get('/reminders')
def reminders(db:Session=Depends(get_db)):
    items = reminder_candidates(db)
    return {'items':items,'total':len(items),'pending':sum(1 for item in items if not item['sent'])}


@router.post('/reminders/run')
def run_reminders(db:Session=Depends(get_db)):
    created = generate_reminders(db)
    return {'ok':True,'created':len(created),'items':created}

@router.get('/assessments')
def assessments(db:Session=Depends(get_db)):
    rows=db.query(Assessment,Patient).join(Patient).order_by(Assessment.assessed_at.desc()).all()
    return {'items':[{'id':a.id,'patientId':p.id,'patient':p.name,'type':a.type,'domains':a.domains or [],'domainScores':a.domain_scores or {},'assessedAt':a.assessed_at.isoformat(),'durationMinutes':a.duration_minutes,'score':a.score,'status':a.status} for a,p in rows],'total':len(rows)}
@router.post('/assessments',status_code=201)
def create_assessment(payload:AssessmentCreate,db:Session=Depends(get_db)):
    if not db.get(Patient,payload.patientId): raise HTTPException(404,'المريض غير موجود')
    a=Assessment(patient_id=payload.patientId,type=payload.type,domains=payload.domains,domain_scores=payload.domainScores,assessed_at=payload.assessedAt,duration_minutes=payload.durationMinutes,score=payload.score,status=payload.status)
    db.add(a); db.commit(); db.refresh(a); return {'id':a.id,'status':a.status}

class PlanApproval(BaseModel):
    level: int = Field(ge=1, le=3)
    domains: list[str]
    planNote: str = ''

@router.put('/patients/{patient_id}/plan/approve')
def approve_patient_plan(patient_id:int, payload:PlanApproval, db:Session=Depends(get_db)):
    patient=db.get(Patient,patient_id)
    if not patient: raise HTTPException(404,'المريض غير موجود')
    allowed={d['id'] for d in CORE_DOMAINS}
    if not payload.domains or any(d not in allowed for d in payload.domains): raise HTTPException(422,'مجال معرفي غير معروف')
    patient.level=TRAINING_LEVELS[payload.level]
    patient.assigned_domains=payload.domains
    patient.clinician_plan_note=payload.planNote
    patient.assessment_status='reviewed'
    plan=db.query(TreatmentPlan).filter_by(patient_id=patient.id,is_active=True).first()
    if not plan:
        plan=TreatmentPlan(patient_id=patient.id,title=f'خطة التأهيل المعرفي - {patient.name}',sessions_per_week=3,current_week=1,is_active=True)
        db.add(plan)
    pending=db.query(Assessment).filter_by(patient_id=patient.id,source='patient_app',status='بانتظار المراجعة').order_by(Assessment.assessed_at.desc()).first()
    if pending: pending.status='مكتمل'
    db.commit()
    return {'ok':True,'assessmentStatus':patient.assessment_status,'currentLevel':payload.level}

@router.post('/patient-app/results',status_code=201)
def receive_patient_result(payload:ResultIn,db:Session=Depends(get_db)):
    """Integration contract for the Flutter app; secure this route with patient auth before real deployments."""
    existing=db.query(ExerciseResult).filter_by(result_key=payload.resultKey).first()
    if existing: return {'id':existing.id,'duplicate':True}
    patient=db.query(Patient).filter_by(patient_code=payload.patientCode).first()
    exercise=db.query(Exercise).filter_by(slug=payload.exerciseSlug).first()
    if not patient or not exercise: raise HTTPException(404,'رمز المريض أو التمرين غير معروف')
    if payload.domain != exercise.domain: raise HTTPException(422,'المجال لا يطابق مجال التمرين')
    result=ExerciseResult(result_key=payload.resultKey,patient_id=patient.id,exercise_slug=payload.exerciseSlug,domain=payload.domain,level=payload.level,score=payload.score,duration_seconds=payload.durationSeconds,response_time_ms=payload.responseTimeMs,completed_at=payload.completedAt)
    db.add(result)
    db.add(RehabSession(patient_id=patient.id,exercise_id=exercise.id,type=exercise.title,scheduled_at=payload.completedAt,duration_minutes=max(1,round(payload.durationSeconds/60)),score=payload.score,status='مكتملة'))
    db.commit(); db.refresh(result)
    adaptive_update = None
    try:
        adaptive_update = _maybe_auto_adapt(db, patient)
    except Exception:  # noqa: BLE001 - لا نُفشل استلام النتيجة بسبب التكيّف
        db.rollback()
    return {'id':result.id,'duplicate':False,'adaptive':adaptive_update}

@router.get('/notifications')
def notifications(db:Session=Depends(get_db)):
    rows=db.query(Notification).order_by(Notification.created_at.desc()).all()
    return {'items':[{'id':n.id,'type':n.type,'title':n.title,'text':n.text,'createdAt':n.created_at.isoformat(),'read':n.is_read,'patientId':n.patient_id} for n in rows]}

@router.patch('/notifications/read-all')
def mark_all_notifications_read(db:Session=Depends(get_db)):
    db.query(Notification).update({Notification.is_read:True}); db.commit(); return {'ok':True}
@router.patch('/notifications/{notification_id}/read')
def mark_notification_read(notification_id:int,db:Session=Depends(get_db)):
    item=db.get(Notification,notification_id)
    if not item: raise HTTPException(404,'الإشعار غير موجود')
    item.is_read=True; db.commit(); return {'ok':True}

# ===================== المحادثات (الطبيب ↔ المريض) =====================

@router.get('/chats')
def chats(db:Session=Depends(get_db)):
    """قائمة محادثات المرضى مع آخر رسالة وعدد الرسائل غير المقروءة للطبيب."""
    rows=db.query(Patient).order_by(Patient.name).all()
    items=[]
    for p in rows:
        last=db.query(ChatMessage).filter_by(patient_id=p.id).order_by(ChatMessage.sent_at.desc()).first()
        unread=db.query(ChatMessage).filter_by(patient_id=p.id, from_doctor=False, read_by_doctor=False).count()
        items.append({
            'patientId':p.id,'patientCode':p.patient_code,'name':p.name,
            'status':p.status,'level':p.level,'unread':unread,
            'lastMessage':message_out(last) if last else None,
            'lastAt':last.sent_at.isoformat() if last else None,
        })
    items.sort(key=lambda item: item['lastAt'] or '', reverse=True)
    return {'items':items,'total':len(items)}

@router.get('/patients/{patient_id}/messages')
def patient_messages(patient_id:int,db:Session=Depends(get_db)):
    if not db.get(Patient,patient_id): raise HTTPException(404,'المريض غير موجود')
    rows=db.query(ChatMessage).filter_by(patient_id=patient_id).order_by(ChatMessage.sent_at.asc()).all()
    unread=db.query(ChatMessage).filter_by(patient_id=patient_id, from_doctor=False, read_by_doctor=False).count()
    return {'items':[message_out(m) for m in rows],'total':len(rows),'unread':unread}

@router.post('/patients/{patient_id}/messages',status_code=201)
def send_message_from_doctor(patient_id:int,payload:ChatMessageIn,db:Session=Depends(get_db),account:Account=Depends(get_current_account)):
    if not db.get(Patient,patient_id): raise HTTPException(404,'المريض غير موجود')
    text=payload.text.strip()
    if not text: raise HTTPException(422,'الرسالة فارغة')
    item=ChatMessage(patient_id=patient_id,from_doctor=True,sender_name=account.name or doctor_display_name(db),text=text,read_by_doctor=True,read_by_patient=False)
    db.add(item); db.commit(); db.refresh(item)
    return message_out(item)

@router.patch('/patients/{patient_id}/messages/read')
def mark_patient_messages_read(patient_id:int,db:Session=Depends(get_db)):
    if not db.get(Patient,patient_id): raise HTTPException(404,'المريض غير موجود')
    db.query(ChatMessage).filter_by(patient_id=patient_id, from_doctor=False, read_by_doctor=False).update({ChatMessage.read_by_doctor:True})
    db.commit(); return {'ok':True}

@router.get('/patient-app/{patient_code}/messages')
def patient_app_messages(patient_code:str,db:Session=Depends(get_db)):
    patient=db.query(Patient).filter_by(patient_code=patient_code).first()
    if not patient: raise HTTPException(404,'رمز المريض غير معروف')
    rows=db.query(ChatMessage).filter_by(patient_id=patient.id).order_by(ChatMessage.sent_at.asc()).all()
    unread=db.query(ChatMessage).filter_by(patient_id=patient.id, from_doctor=True, read_by_patient=False).count()
    return {'items':[message_out(m) for m in rows],'total':len(rows),'unread':unread,'doctorName':doctor_display_name(db)}

@router.post('/patient-app/{patient_code}/messages',status_code=201)
def patient_app_send_message(patient_code:str,payload:ChatMessageIn,db:Session=Depends(get_db)):
    patient=db.query(Patient).filter_by(patient_code=patient_code).first()
    if not patient: raise HTTPException(404,'رمز المريض غير معروف')
    text=payload.text.strip()
    if not text: raise HTTPException(422,'الرسالة فارغة')
    item=ChatMessage(patient_id=patient.id,from_doctor=False,sender_name=patient.name,text=text,read_by_doctor=False,read_by_patient=True)
    db.add(item); db.commit(); db.refresh(item)
    return message_out(item)

@router.patch('/patient-app/{patient_code}/messages/read')
def patient_app_mark_read(patient_code:str,db:Session=Depends(get_db)):
    patient=db.query(Patient).filter_by(patient_code=patient_code).first()
    if not patient: raise HTTPException(404,'رمز المريض غير معروف')
    db.query(ChatMessage).filter_by(patient_id=patient.id, from_doctor=True, read_by_patient=False).update({ChatMessage.read_by_patient:True})
    db.commit(); return {'ok':True}

@router.get('/settings')
def get_settings(db:Session=Depends(get_db)):
    item=db.get(TherapistSettings,1)
    return {'profile':item.profile if item else {},'notifications':item.notifications if item else {},'appearance':item.appearance if item else {}}
class SettingsIn(BaseModel):
    profile:dict
    notifications:dict
    appearance:dict
@router.put('/settings')
def save_settings(payload:SettingsIn,db:Session=Depends(get_db)):
    item=db.get(TherapistSettings,1)
    if not item: item=TherapistSettings(id=1); db.add(item)
    item.profile=payload.profile; item.notifications=payload.notifications; item.appearance=payload.appearance
    db.commit(); return {'ok':True}
