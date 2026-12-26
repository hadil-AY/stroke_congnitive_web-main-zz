import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.api.routes.admin import router as admin_router
from app.api.routes.auth import router as auth_router
from app.api.routes.dashboard import router as dashboard_router
from app.api.routes.portal import router as portal_router
from app.audit import record_audit
from app.core.config import settings
from app.db import Base, engine, SessionLocal, migrate_legacy_schema
from app import models  # noqa: F401
from app.reminders import generate_reminders
from app.security import bearer_token, resolve_session
from app.seed import seed_demo_data

PUBLIC_AUTH_PATHS = {
    "/api/auth/login",
    "/api/auth/forgot-password",
    "/api/auth/otp/verify",
}


async def _reminder_loop() -> None:
    """فحص المواعيد القادمة كل 15 دقيقة وإنشاء تذكيرات غير مكررة."""
    while True:
        try:
            with SessionLocal() as db:
                generate_reminders(db)
        except Exception:  # noqa: BLE001 - الحلقة يجب ألا تتوقف بسبب خطأ واحد
            pass
        await asyncio.sleep(15 * 60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    migrate_legacy_schema()
    if settings.seed_demo_data:
        with SessionLocal() as db:
            seed_demo_data(db)
    reminder_task = asyncio.create_task(_reminder_loop())
    try:
        yield
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task


app = FastAPI(title='Cognitive Rehabilitation Platform API', version='0.4.0', lifespan=lifespan)


@app.middleware("http")
async def audit_guard(request: Request, call_next):
    """تسجيل العمليات المتغيرة بعد مرورها من حارس المصادقة."""
    response = await call_next(request)
    record_audit(request, response.status_code)
    return response


@app.middleware("http")
async def auth_guard(request: Request, call_next):
    """حماية مسارات البوابة والأدمن مع إبقاء مسارات تطبيق المريض العامة كما هي."""
    path = request.url.path
    if request.method == "OPTIONS":
        return await call_next(request)

    is_admin_area = path.startswith("/api/admin")
    is_therapist_area = path.startswith("/api/therapist") and not path.startswith(
        "/api/therapist/patient-app"
    )
    is_protected_auth = path.startswith("/api/auth") and path not in PUBLIC_AUTH_PATHS

    if not (is_admin_area or is_therapist_area or is_protected_auth):
        return await call_next(request)

    token = bearer_token(request)
    if not token:
        return JSONResponse({"detail": "يلزم تسجيل الدخول للمتابعة"}, status_code=401)

    with SessionLocal() as db:
        account = resolve_session(db, token)
        if not account:
            return JSONResponse({"detail": "انتهت صلاحية الجلسة، سجّل الدخول من جديد"}, status_code=401)
        if is_admin_area and account.role != "admin":
            return JSONResponse({"detail": "هذه الصفحة مخصصة لمدير المنصة"}, status_code=403)
        request.state.account_id = account.id
        request.state.account_role = account.role
        request.state.account_name = account.name

    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in settings.cors_origins.split(',') if x.strip()],
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)
app.include_router(auth_router, prefix='/api')
app.include_router(admin_router, prefix='/api')
app.include_router(dashboard_router, prefix='/api')
app.include_router(portal_router, prefix='/api')


@app.get('/health')
def health():
    return {'status': 'ok'}
