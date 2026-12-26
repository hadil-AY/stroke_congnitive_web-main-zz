from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, pool_pre_ping=True, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
Base = declarative_base()


def migrate_legacy_schema() -> None:
    """إضافة الأعمدة الجديدة لقواعد البيانات القديمة مع دعم SQLite وPostgreSQL."""
    dialect = engine.dialect.name
    is_postgres = dialect in ("postgresql", "postgres")
    json_type = "JSON"
    json_default = "'{}'::json" if is_postgres else "'{}'"
    bool_false = "FALSE" if is_postgres else "0"
    bool_true = "TRUE" if is_postgres else "1"
    timestamp_type = "TIMESTAMP" if is_postgres else "DATETIME"

    inspector = inspect(engine)
    table_columns = {
        table: {column["name"] for column in inspector.get_columns(table)}
        for table in inspector.get_table_names()
    }
    migrations = {
        "patients": {
            "phone": "VARCHAR(40) NOT NULL DEFAULT ''",
            "gender": "VARCHAR(20) NOT NULL DEFAULT ''",
            "stroke_date": "VARCHAR(20) NOT NULL DEFAULT ''",
            "affected_side": "VARCHAR(40) NOT NULL DEFAULT ''",
            "emergency_contact": "VARCHAR(180) NOT NULL DEFAULT ''",
            "address": "VARCHAR(240) NOT NULL DEFAULT ''",
            "baseline_scores": f"{json_type} NOT NULL DEFAULT {json_default}",
            "assessment_status": "VARCHAR(40) NOT NULL DEFAULT 'not_started'",
            "clinician_plan_note": "TEXT NOT NULL DEFAULT ''",
        },
        "assessments": {
            "source": "VARCHAR(40) NOT NULL DEFAULT 'therapist'",
        },
        "accounts": {
            "otp_enabled": f"BOOLEAN NOT NULL DEFAULT {bool_false}",
        },
        "treatment_plans": {
            "template_id": "INTEGER",
            "adaptive": f"BOOLEAN NOT NULL DEFAULT {bool_true}",
            "difficulty_level": "INTEGER NOT NULL DEFAULT 2",
            "duration_weeks": "INTEGER NOT NULL DEFAULT 8",
            "updated_at": timestamp_type,
        },
    }
    with engine.begin() as connection:
        for table, columns in migrations.items():
            if table not in table_columns:
                continue
            for name, ddl in columns.items():
                if name not in table_columns[table]:
                    connection.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{name}" {ddl}'))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
