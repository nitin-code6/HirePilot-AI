"""Company profile (used by the job writer, careers page and emails) and the Team list of interviewers."""
import secrets
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.deps import RequireRole, get_current_user
from app.core.security import hash_password
from app.database.session import get_db
from app.models.enums import UserRole
from app.models.models import AuditLog, JobRound, User
from app.services.company import PROFILE_FIELDS, company_profile, get_company, list_team

router = APIRouter(tags=["Company"])
MANAGERS = [UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]


class RoundTemplate(BaseModel):
    name: str
    duration_minutes: int = 45


class CompanyProfile(BaseModel):
    name: str
    tagline: Optional[str] = None
    logo_url: Optional[str] = None
    about: Optional[str] = None
    culture: Optional[str] = None
    benefits: List[str] = []
    salary_bands: Dict[str, str] = {}
    location_policy: Optional[str] = None
    tech_stack: List[str] = []
    default_rounds: List[RoundTemplate] = []


class TeamMemberIn(BaseModel):
    full_name: str
    email: EmailStr
    title: Optional[str] = None


class TeamMemberOut(BaseModel):
    id: str
    full_name: str
    email: str
    title: Optional[str] = None

    class Config:
        from_attributes = True


@router.get("/company", response_model=CompanyProfile)
def get_profile(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return company_profile(get_company(db))


@router.put("/company", response_model=CompanyProfile)
def update_profile(req: CompanyProfile, db: Session = Depends(get_db),
                   current_user: User = Depends(RequireRole(MANAGERS))):
    if not req.name.strip():
        raise HTTPException(status_code=422, detail="The company needs a name.")
    company = get_company(db)
    data: Dict[str, Any] = req.model_dump()
    data["benefits"] = [b.strip() for b in data["benefits"] if b and b.strip()]
    data["tech_stack"] = [t.strip() for t in data["tech_stack"] if t and t.strip()]
    data["default_rounds"] = [r for r in data["default_rounds"] if r["name"].strip()]
    for field in PROFILE_FIELDS:
        setattr(company, field, data[field])
    db.add(AuditLog(user_id=current_user.id, action="UPDATE_COMPANY_PROFILE", entity_type="COMPANY",
                    entity_id=company.id, details={}))
    db.commit()
    return company_profile(company)


@router.get("/team", response_model=List[TeamMemberOut])
def get_team(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return list_team(db)


@router.post("/team", response_model=TeamMemberOut, status_code=201)
def add_team_member(req: TeamMemberIn, db: Session = Depends(get_db),
                    current_user: User = Depends(RequireRole(MANAGERS))):
    email = req.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing and existing.role != UserRole.INTERVIEWER:
        raise HTTPException(status_code=409, detail="Someone with that email already has a HirePilot login.")
    if existing:  # re-adding someone who was removed earlier
        existing.is_active, existing.full_name, existing.title = True, req.full_name.strip(), req.title
        db.commit()
        return existing
    person = User(company_id=get_company(db).id, email=email, full_name=req.full_name.strip(), title=req.title,
                  role=UserRole.INTERVIEWER, is_active=True, hashed_password=hash_password(secrets.token_urlsafe(24)))
    db.add(person)
    db.commit()
    db.refresh(person)
    return person


@router.patch("/team/{member_id}", response_model=TeamMemberOut)
def update_team_member(member_id: str, req: TeamMemberIn, db: Session = Depends(get_db),
                       current_user: User = Depends(RequireRole(MANAGERS))):
    person = db.query(User).filter(User.id == member_id, User.role == UserRole.INTERVIEWER).first()
    if not person:
        raise HTTPException(status_code=404, detail="We couldn't find that person on the team.")
    email = req.email.lower().strip()
    clash = db.query(User).filter(User.email == email, User.id != person.id).first()
    if clash:
        raise HTTPException(status_code=409, detail="Someone else already uses that email.")
    person.full_name, person.email, person.title = req.full_name.strip(), email, req.title
    db.commit()
    return person


@router.delete("/team/{member_id}")
def remove_team_member(member_id: str, db: Session = Depends(get_db),
                       current_user: User = Depends(RequireRole(MANAGERS))):
    person = db.query(User).filter(User.id == member_id, User.role == UserRole.INTERVIEWER).first()
    if not person:
        raise HTTPException(status_code=404, detail="We couldn't find that person on the team.")
    person.is_active = False  # keep history (past interviews still show their name)
    db.query(JobRound).filter(JobRound.interviewer_id == person.id).update({"interviewer_id": None})
    db.commit()
    return {"message": f"{person.full_name} was removed from the team."}
