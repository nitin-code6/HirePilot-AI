"""
The single company HirePilot hires for, its profile, and its Team list of interviewers.

The job writer drafts every job from this profile, the careers page shows it, and emails
are branded with it. The demo company is the fictional "Lumora Labs".
"""
import re
import secrets
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.enums import UserRole
from app.models.models import Company, User

LUMORA_PROFILE: Dict[str, Any] = {
    "name": "Lumora Labs",
    "domain": "lumoralabs.example",
    "tagline": "Small team, big ideas",
    "about": (
        "Lumora Labs builds friendly AI tools that help small businesses do more with less. "
        "We are a team of about 40 people who care about clean, simple software and the people who use it."
    ),
    "culture": (
        "We keep things simple: small teams, clear goals, honest feedback and plenty of room to learn. "
        "We write things down, ship often, and look after each other."
    ),
    "benefits": [
        "Health insurance for you and your family",
        "Flexible hours and hybrid work",
        "₹50,000 yearly learning budget",
        "24 days of paid leave, plus public holidays",
        "A new laptop and home-office setup",
    ],
    "salary_bands": {
        "intern": "₹40,000 per month",
        "junior": "₹6–10 LPA",
        "mid": "₹12–20 LPA",
        "senior": "₹22–35 LPA",
        "lead": "₹35–50 LPA",
    },
    "location_policy": "Hybrid in Bengaluru (2 days a week in the office) or remote within India",
    "tech_stack": ["Python", "FastAPI", "React", "TypeScript", "PostgreSQL", "AWS", "Docker", "LangGraph"],
    "default_rounds": [
        {"name": "Technical", "duration_minutes": 60},
        {"name": "HR", "duration_minutes": 30},
    ],
}

PROFILE_FIELDS = ["name", "tagline", "logo_url", "about", "culture", "benefits", "salary_bands",
                  "location_policy", "tech_stack", "default_rounds"]

DEMO_TEAM = [
    {"full_name": "Arjun Mehta", "email": "arjun.mehta@lumoralabs.example", "title": "Tech Lead"},
    {"full_name": "Kavya Iyer", "email": "kavya.iyer@lumoralabs.example", "title": "Engineering Manager"},
    {"full_name": "Rahul Verma", "email": "rahul.verma@lumoralabs.example", "title": "People & HR Partner"},
]


def get_company(db: Session) -> Company:
    """The one company (created with the demo profile if the database has none)."""
    company = db.query(Company).order_by(Company.created_at).first()
    if company is None:
        company = Company(**LUMORA_PROFILE)
        db.add(company)
        db.commit()
        db.refresh(company)
    return company


def company_profile(company: Company) -> Dict[str, Any]:
    return {f: getattr(company, f) for f in PROFILE_FIELDS}


def ensure_company_profile(db: Session) -> Company:
    """
    Make sure the company has a full profile. The old demo company ("Acme Technologies")
    becomes Lumora Labs; fields someone already filled in are never overwritten.
    """
    company = get_company(db)
    if company.name == "Acme Technologies":
        company.name = LUMORA_PROFILE["name"]
        company.domain = LUMORA_PROFILE["domain"]
    for field, value in LUMORA_PROFILE.items():
        if not getattr(company, field, None):
            setattr(company, field, value)
    db.commit()
    return company


def ensure_demo_team(db: Session) -> None:
    """Seed the interviewers once, if the Team list is empty. They never log in."""
    if db.query(User).filter(User.role == UserRole.INTERVIEWER).count():
        return
    company = get_company(db)
    for person in DEMO_TEAM:
        if db.query(User).filter(User.email == person["email"]).first():
            continue
        db.add(User(company_id=company.id, role=UserRole.INTERVIEWER, is_active=True,
                    hashed_password=hash_password(secrets.token_urlsafe(24)), **person))
    db.commit()


def list_team(db: Session) -> List[User]:
    return (db.query(User).filter(User.role == UserRole.INTERVIEWER, User.is_active == True)  # noqa: E712
            .order_by(User.full_name).all())


def salary_for_level(company: Company, level: str) -> Optional[str]:
    bands = company.salary_bands or {}
    return bands.get((level or "").lower()) or bands.get("mid")


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return slug[:80] or "job"
