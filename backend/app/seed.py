from datetime import date, datetime, time, timedelta
from sqlalchemy.orm import Session
from app.core.domains import CORE_DOMAINS
from app.models import Account, Assessment, AuditLog, ChatMessage, Exercise, ExerciseResult, Notification, Patient, PlanExercise, PlanTemplate, RehabSession, TherapistSettings, TreatmentPlan
from app.security import hash_password

LEVEL_CODES = {"مبتدئ": 1, "متوسط": 2, "متقدم": 3}

DEMO_PATIENTS = [
    ("أحمد محمد", 42, "إصابة دماغية مكتسبة", "متوسط", "مستقر"),
    ("سارة علي", 35, "ضعف الانتباه", "متقدم", "مستقر"),
    ("محمد حسن", 51, "تأهيل معرفي", "مبتدئ", "يحتاج متابعة"),
    ("ليان خالد", 29, "مشاكل الذاكرة", "متوسط", "مستقر"),
    ("عمر يوسف", 47, "سرعة الاستجابة", "متوسط", "يحتاج مراجعة"),
    ("نور أحمد", 38, "الوظائف التنفيذية", "متقدم", "مستقر"),
    ("ياسر محمود", 56, "الانتباه والذاكرة", "مبتدئ", "يحتاج متابعة"),
    ("ريم سامي", 32, "الإدراك البصري", "متوسط", "مستقر"),
]
DEMO_EXERCISES = [
    ("memory_sequence", "تذكر التسلسل", "memory", "متوسط", 8, "تذكر ترتيب العناصر ثم إعادة بنائها بالترتيب الصحيح.", 82),
    ("memory_pairs", "مطابقة الوجوه والرموز", "memory", "متوسط", 7, "اربط بين العناصر وتذكر الأزواج الصحيحة.", 79),
    ("attention_target", "صيد الهدف", "attention", "مبتدئ", 6, "حدد الهدف الصحيح بين محفزات متشابهة.", 91),
    ("attention_path", "المسار البصري", "attention", "متقدم", 9, "تابع المسار المطلوب وتجنب المشتتات.", 68),
    ("reaction_tap", "استجابة سريعة", "reaction_speed", "متوسط", 5, "استجب للمحفز بأسرع وقت مع الحفاظ على الدقة.", 74),
    ("problem_order", "ترتيب الخطوات", "problem_solving", "متقدم", 10, "رتب خطوات الحل للوصول إلى النتيجة.", 63),
    ("visual_match", "مطابقة الأشكال", "visual_perception", "مبتدئ", 7, "اختر الشكل المطابق من بين أشكال متقاربة.", 77),
    ("visual_pattern", "إكمال النمط البصري", "visual_perception", "متوسط", 8, "أكمل النمط وفق ترتيب العناصر الظاهرة.", 72),
]

DEMO_TEMPLATES = [
    {
        "name": "خطة تأهيل الذاكرة الأساسية",
        "description": "مسار تأسيسي لتحسين الترميز والاستدعاء قصير المدى، مناسب للمرضى في بداية التأهيل.",
        "target_level": "مبتدئ",
        "difficulty_level": 1,
        "duration_weeks": 8,
        "sessions_per_week": 3,
        "domains": ["memory", "attention"],
        "exercises": [("memory_sequence", 1), ("memory_pairs", 1), ("attention_target", 1)],
    },
    {
        "name": "خطة الانتباه والتركيز",
        "description": "تمارين متدرجة للانتباه الانتقائي والاستجابة السريعة مع متابعة أسبوعية.",
        "target_level": "متوسط",
        "difficulty_level": 2,
        "duration_weeks": 10,
        "sessions_per_week": 4,
        "domains": ["attention", "reaction_speed"],
        "exercises": [("attention_target", 2), ("attention_path", 2), ("reaction_tap", 2)],
    },
    {
        "name": "خطة الوظائف التنفيذية المتقدمة",
        "description": "خطة مكثفة لحل المشكلات والتخطيط والمرونة الذهنية للمرضى المتقدمين.",
        "target_level": "متقدم",
        "difficulty_level": 3,
        "duration_weeks": 12,
        "sessions_per_week": 3,
        "domains": ["problem_solving", "memory"],
        "exercises": [("problem_order", 3), ("memory_sequence", 3), ("visual_pattern", 3)],
    },
    {
        "name": "خطة الإدراك البصري",
        "description": "تدريب على التمييز البصري وإكمال الأنماط مع دمج تمارين انتباه مساندة.",
        "target_level": "متوسط",
        "difficulty_level": 2,
        "duration_weeks": 8,
        "sessions_per_week": 3,
        "domains": ["visual_perception", "attention"],
        "exercises": [("visual_match", 2), ("visual_pattern", 2), ("attention_path", 1)],
    },
]


def seed_accounts(db: Session) -> None:
    """حسابات البداية: مدير منصة، طبيب تجريبي، وطبيب لتفعيل تجربة OTP."""
    seed = [
        ("admin@rehab.app", "admin123", "admin", "مدير المنصة", "", False),
        ("doctor@rehab.app", "123456", "doctor", "د. أحمد محمد", "", False),
        ("otp@rehab.app", "123456", "doctor", "د. سارة العتيبي", "", True),
    ]
    created = False
    for email, password, role, name, phone, otp_enabled in seed:
        if db.query(Account).filter_by(email=email).first():
            continue
        db.add(
            Account(
                email=email,
                password_hash=hash_password(password),
                role=role,
                name=name,
                phone=phone,
                is_active=True,
                otp_enabled=otp_enabled,
            )
        )
        created = True
    if created:
        db.commit()


def _seed_patient_account(db: Session) -> None:
    """حساب مريض تجريبي مرتبط بأول مريض لتجربة تسجيل الدخول."""
    if db.query(Account).filter_by(role="patient").first():
        return
    patient = db.query(Patient).order_by(Patient.id).first()
    if not patient:
        return
    db.add(
        Account(
            email="demo@patient.app",
            password_hash=hash_password("123456"),
            role="patient",
            name=patient.name,
            patient_id=patient.id,
            is_active=True,
        )
    )
    db.commit()


def seed_demo_data(db: Session) -> None:
    seed_accounts(db)
    if db.query(Patient).first():
        _seed_patient_account(db)
        _seed_demo_messages(db)
        if not db.query(ExerciseResult).first():
            _seed_demo_results(db)
        _seed_plan_templates(db)
        _seed_demo_audit(db)
        return

    now = datetime.now()
    domain_ids = [item["id"] for item in CORE_DOMAINS]
    patients = []
    for index, (name, age, condition, level, status) in enumerate(DEMO_PATIENTS, start=1):
        patient = Patient(
            patient_code=f"P-{1000 + index}",
            name=name,
            age=age,
            condition=condition,
            diagnosis=condition,
            level=level,
            status=status,
            rehab_start_date=now - timedelta(days=45 + index * 4),
            assigned_domains=domain_ids,
        )
        db.add(patient)
        patients.append(patient)

    for slug, title, domain, level, duration, description, completion in DEMO_EXERCISES:
        db.add(Exercise(slug=slug, title=title, domain=domain, level=level, duration_minutes=duration, description=description, completion_rate=completion))
    db.flush()

    exercises = db.query(Exercise).all()
    for index, patient in enumerate(patients):
        plan = TreatmentPlan(
            patient_id=patient.id,
            title="تحسين " + CORE_DOMAINS[index % len(CORE_DOMAINS)]["label"],
            sessions_per_week=3,
            current_week=4 + index % 4,
            adaptive=True,
            difficulty_level=LEVEL_CODES.get(patient.level, 2),
            duration_weeks=8 + (index % 3) * 2,
            updated_at=now,
        )
        db.add(plan)
        db.flush()
        for exercise in exercises:
            if exercise.domain in (domain_ids[index % len(domain_ids)], domain_ids[(index + 1) % len(domain_ids)]):
                db.add(PlanExercise(plan_id=plan.id, exercise_id=exercise.id, level=patient.level))

        old_score = 52 + index * 3
        current_score = min(94, old_score + 8 + (index % 4) * 2)
        db.add(Assessment(
            patient_id=patient.id, type="التقييم المعرفي الأولي",
            domains=domain_ids, domain_scores={d: max(40, old_score + (n * 2)) for n, d in enumerate(domain_ids)},
            assessed_at=now - timedelta(days=30), duration_minutes=25, score=old_score, status="مكتمل",
        ))
        latest_scores = {d: max(35, min(98, current_score + (n * 3) - (index % 3) * 4)) for n, d in enumerate(domain_ids)}
        db.add(Assessment(
            patient_id=patient.id, type="إعادة تقييم معرفي",
            domains=domain_ids, domain_scores=latest_scores,
            assessed_at=now - timedelta(days=index % 4), duration_minutes=22, score=sum(latest_scores.values()) / len(latest_scores), status="مكتمل",
        ))
        _seed_patient_activity(db, patient, exercises, index, current_score, now)

    db.flush()
    db.add(Notification(type="session", title="جلسة تأهيل مجدولة", text="تمت إضافة جلسة جديدة إلى جدول المريض.", patient_id=patients[0].id, is_read=False))
    db.add(Notification(type="assessment", title="نتيجة تقييم جديدة", text="أصبحت نتيجة إعادة التقييم متاحة للمراجعة.", patient_id=patients[2].id, is_read=False))
    db.add(TherapistSettings(
        id=1,
        profile={"name": "د. أحمد محمد", "title": "معالج معرفي", "email": "ahmad@example.com", "phone": "", "bio": ""},
        notifications={"email": True, "sessions": True, "reports": True, "reminderMinutes": 30},
        appearance={"compact": False},
    ))
    db.commit()
    _seed_patient_account(db)
    _seed_demo_messages(db)
    _seed_demo_results(db)
    _seed_plan_templates(db)
    _seed_demo_audit(db)


def _seed_plan_templates(db: Session) -> None:
    """قوالب خطط جاهزة قابلة للتطبيق على أي مريض."""
    if db.query(PlanTemplate).first():
        return
    slugs = {exercise.slug for exercise in db.query(Exercise).all()}
    if not slugs:
        return
    for item in DEMO_TEMPLATES:
        exercises = [
            {"slug": slug, "level": level}
            for slug, level in item["exercises"]
            if slug in slugs
        ]
        if not exercises:
            continue
        db.add(
            PlanTemplate(
                name=item["name"],
                description=item["description"],
                target_level=item["target_level"],
                difficulty_level=item["difficulty_level"],
                duration_weeks=item["duration_weeks"],
                sessions_per_week=item["sessions_per_week"],
                domains=item["domains"],
                exercises=exercises,
                is_active=True,
                created_by="تهيئة تجريبية",
            )
        )
    db.commit()


def _seed_demo_audit(db: Session) -> None:
    """سجلات تدقيق تجريبية حتى تظهر اللوحة مباشرة عند أول تشغيل."""
    if db.query(AuditLog).first():
        return
    admin = db.query(Account).filter_by(role="admin").order_by(Account.id).first()
    doctor = db.query(Account).filter_by(role="doctor").order_by(Account.id).first()
    now = datetime.utcnow()
    samples = [
        (admin, "إنشاء حساب طبيب", "POST", "/api/admin/doctors", 201, "إضافة حساب طبيب جديد", 2),
        (admin, "معالجة طلب استعادة كلمة مرور", "POST", "/api/admin/reset-requests/1/resolve", 200, "تعيين كلمة مرور جديدة", 7),
        (doctor, "اعتماد خطة المريض", "PUT", "/api/therapist/patients/1/plan/approve", 200, "مراجعة التقييم الأولي واعتماد الخطة", 11),
        (doctor, "تطبيق قالب خطة", "POST", "/api/therapist/patients/2/plan/apply-template/1", 200, "تطبيق قالب تأهيل الذاكرة", 20),
        (doctor, "تطبيق الصعوبة التكيفية", "POST", "/api/therapist/patients/1/plan/adaptive/apply", 200, "رفع مستوى الصعوبة بعد تحسن النتائج", 30),
        (doctor, "جدولة موعد", "POST", "/api/therapist/sessions", 201, "إضافة جلسة متابعة", 44),
    ]
    for account, action, method, path, status, detail, hours_ago in samples:
        db.add(
            AuditLog(
                account_id=account.id if account else None,
                account_name=(account.name if account else "النظام"),
                account_role=(account.role if account else "system"),
                action=action,
                method=method,
                path=path,
                status_code=status,
                ip="127.0.0.1",
                detail=detail,
                created_at=now - timedelta(hours=hours_ago),
            )
        )
    db.commit()


def _seed_patient_activity(db: Session, patient: Patient, exercises, index: int, current_score: float, now: datetime) -> None:
    """جلسات سابقة وقادمة لكل مريض حتى تظهر لوحة الالتزام والتقويم بشكل واقعي."""
    if not exercises:
        return
    exercise = exercises[index % len(exercises)]
    hour = 9 + (index % 8)

    for step in range(4):
        when = (now - timedelta(days=2 + step * 4)).replace(hour=hour, minute=0, second=0, microsecond=0)
        status = "مكتملة"
        score = max(30, min(100, current_score + (3, -1, 4, 1)[step]))
        missed_steps = {2: {1}, 4: {1, 2}, 6: {1}}
        if step in missed_steps.get(index, set()):
            status = "لم يحضر"
            score = None
        db.add(RehabSession(
            patient_id=patient.id, exercise_id=exercise.id, type=exercise.title,
            scheduled_at=when, duration_minutes=30, score=score, status=status,
        ))

    upcoming = (now + timedelta(days=1 + index % 3)).replace(hour=hour, minute=0, second=0, microsecond=0)
    db.add(RehabSession(
        patient_id=patient.id, exercise_id=exercise.id, type=exercise.title,
        scheduled_at=upcoming, duration_minutes=30, score=None, status="مجدولة",
    ))

    today_slot = now.replace(hour=16 + (index % 2), minute=0, second=0, microsecond=0)
    if index in (0, 3) and today_slot > now:
        db.add(RehabSession(
            patient_id=patient.id, exercise_id=exercise.id, type=exercise.title,
            scheduled_at=today_slot, duration_minutes=30, score=None, status="مجدولة",
        ))


def _seed_demo_results(db: Session) -> None:
    """نتائج تمارين تجريبية موزعة على آخر أسبوعين لدعم مؤشر التزام التمارين."""
    patients = db.query(Patient).order_by(Patient.id).all()
    exercises = db.query(Exercise).order_by(Exercise.id).all()
    if not patients or not exercises:
        return
    now = datetime.now()
    created = False
    for index, patient in enumerate(patients):
        if db.query(ExerciseResult).filter(ExerciseResult.result_key.like(f"seed-{patient.id}-%")).first():
            continue
        exercise = exercises[index % len(exercises)]
        base = 58 + index * 3
        for step in range(7):
            completed = (now - timedelta(days=1 + step * 2)).replace(
                hour=17 - (step % 4), minute=15, second=0, microsecond=0
            )
            score = max(35, min(98, base + (step % 5) * 2 - (index % 3) * 3))
            db.add(ExerciseResult(
                result_key=f"seed-{patient.id}-{step}",
                patient_id=patient.id,
                exercise_slug=exercise.slug,
                domain=exercise.domain,
                level=1 + (index + step) % 3,
                score=score,
                duration_seconds=320 + step * 18,
                response_time_ms=780 + step * 35,
                completed_at=completed,
            ))
            created = True
    if created:
        db.commit()


def _seed_demo_messages(db: Session) -> None:
    """رسائل تجريبية للمحادثة حتى تجد بوابة الطبيب محادثات جاهزة."""
    if db.query(ChatMessage).first():
        return
    patients = db.query(Patient).order_by(Patient.id).limit(6).all()
    if not patients:
        return
    now = datetime.now()
    doctor = "د. أحمد محمد"
    openers = [
        "أهلًا {name}، كيف تشعر بعد تمارين هذا الأسبوع؟",
        "مرحبًا {name}، هل التزمت بتمارين الذاكرة والانتباه؟",
    ]
    replies = [
        "أشعر بتحسن في التركيز، لكن الذاكرة تحتاج وقتًا أطول.",
        "نعم، أنجزت معظم التمارين، وأحيانًا أنسى الخطوات.",
    ]
    follow_ups = [
        "جيد جدًا. سأضيف تمرين تذكر التسلسل لمستوى متوسط، جرّبه مرتين يوميًا.",
        "لا بأس، سنخفف التمارين قليلًا ونراجع الخطة في الجلسة القادمة.",
    ]
    closers = [
        "تمام دكتور، شكرًا لمتابعتك.",
        "شكرًا على المتابعة، سأنتظر ملاحظاتك.",
    ]
    for index, patient in enumerate(patients):
        base = now - timedelta(hours=5, minutes=index * 9)
        db.add(ChatMessage(
            patient_id=patient.id, from_doctor=True, sender_name=doctor,
            text=openers[index % len(openers)].format(name=patient.name),
            sent_at=base, read_by_doctor=True, read_by_patient=True,
        ))
        db.add(ChatMessage(
            patient_id=patient.id, from_doctor=False, sender_name=patient.name,
            text=replies[index % len(replies)],
            sent_at=base + timedelta(minutes=35),
            read_by_doctor=(index % 2 == 1), read_by_patient=True,
        ))
        if index < 4:
            db.add(ChatMessage(
                patient_id=patient.id, from_doctor=True, sender_name=doctor,
                text=follow_ups[index % len(follow_ups)],
                sent_at=base + timedelta(minutes=70),
                read_by_doctor=True, read_by_patient=(index % 2 == 0),
            ))
        if index < 2:
            db.add(ChatMessage(
                patient_id=patient.id, from_doctor=False, sender_name=patient.name,
                text=closers[index % len(closers)],
                sent_at=base + timedelta(minutes=95),
                read_by_doctor=False, read_by_patient=True,
            ))
    db.commit()
