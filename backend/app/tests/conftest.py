"""Shared fixtures. Tests never call real AI or email services, even when .env has keys."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models.models  # noqa: F401
from app.core.config import settings
from app.core.llm import llm_client
from app.database.session import Base


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setattr(llm_client, "api_key", None)
    monkeypatch.setattr(settings, "SMTP_USERNAME", None)
    monkeypatch.setattr(settings, "SMTP_PASSWORD", None)
    monkeypatch.setattr(settings, "AGENT_EVENTS_SYNC", True)
    monkeypatch.setattr(settings, "SCHEDULER_ENABLED", False)


@pytest.fixture()
def db():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng)
    session = sessionmaker(bind=eng, autoflush=False)()
    yield session
    session.close()


@pytest.fixture()
def recruiter(db):
    from app.models.enums import UserRole
    from app.models.models import User
    user = User(email="recruiter@example.com", hashed_password="x", full_name="Riya Recruiter",
                role=UserRole.RECRUITER)
    db.add(user)
    db.commit()
    return user


@pytest.fixture()
def client(db, recruiter):
    """API client signed in as the recruiter, backed by the in-memory database."""
    from fastapi.testclient import TestClient

    from app.core.deps import get_current_user
    from app.database.session import get_db
    from app.main import app

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: recruiter
    yield TestClient(app)  # not used as a context manager: startup hooks would touch the real database file
    app.dependency_overrides.clear()
