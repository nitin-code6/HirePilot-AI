from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.logging import setup_logging
from app.database.session import engine, Base
from app.database.schema_sync import sync_schema
import app.models.models  # noqa: F401  (register all tables on Base.metadata)
from app.api.v1 import auth, jobs, candidates, resumes, approvals, assistant, interviews, analytics, agents, company, careers, hiring
import app.agents.team  # noqa: F401  (register the AI team)

setup_logging()

app = FastAPI(
    title=settings.APP_NAME,
    description="HirePilot AI - Autonomous AI Recruitment Management Platform API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API v1 Routers
api_v1_prefix = "/api/v1"
app.include_router(auth.router, prefix=api_v1_prefix)
app.include_router(jobs.router, prefix=api_v1_prefix)
app.include_router(candidates.router, prefix=api_v1_prefix)
app.include_router(resumes.router, prefix=api_v1_prefix)
app.include_router(approvals.router, prefix=api_v1_prefix)
app.include_router(assistant.router, prefix=api_v1_prefix)
app.include_router(interviews.router, prefix=api_v1_prefix)
app.include_router(analytics.router, prefix=api_v1_prefix)
app.include_router(agents.router, prefix=api_v1_prefix)
app.include_router(company.router, prefix=api_v1_prefix)
app.include_router(careers.router, prefix=api_v1_prefix)
app.include_router(hiring.router, prefix=api_v1_prefix)
app.include_router(hiring.public_router, prefix=api_v1_prefix)

@app.get("/health", tags=["System"])
def health_check():
    return {"status": "healthy", "service": "HirePilot AI Backend"}

@app.get("/ready", tags=["System"])
def readiness_check():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "database": "unreachable", "detail": type(exc).__name__},
        )
    return {"status": "ready", "database": "connected"}

@app.on_event("startup")
def on_startup():
    # Create missing tables and add columns introduced since the database was created
    sync_schema(engine, Base.metadata)
    # One company with a full profile, and a Team list of interviewers to assign to rounds
    from app.database.session import SessionLocal
    from app.services.company import ensure_company_profile, ensure_demo_team
    with SessionLocal() as db:
        ensure_company_profile(db)
        ensure_demo_team(db)
        from app.agents.team.advertiser import ensure_public_slugs
        ensure_public_slugs(db)
    # Wake agents on check days and deadlines, without anyone asking
    from app.agents.scheduler import start_scheduler
    start_scheduler()
