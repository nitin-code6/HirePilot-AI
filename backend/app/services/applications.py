"""Turning a quick-apply form (name, email, phone, resume, consent, note) into a candidate and application."""
import os
import re
from datetime import datetime
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enums import ApplicationStage
from app.models.models import Application, Candidate, Job, Resume
from app.services.company import get_company
from app.services.mailer import send_branded
from app.services.resume_parser import ResumeExtractionError, ResumeParserService, SUPPORTED_EXTENSIONS


class ApplyError(ValueError):
    """A problem the applicant can fix; the message is shown to them as is."""


class AlreadyApplied(ApplyError):
    pass


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _safe_filename(name: str) -> str:
    base = os.path.basename(name or "resume")
    return re.sub(r"[^A-Za-z0-9._-]+", "_", base)[-80:] or "resume"


def create_application(db: Session, job: Job, full_name: str, email: str, phone: Optional[str],
                       filename: str, file_bytes: bytes, consent: bool, note: Optional[str] = None,
                       source: str = "careers") -> Tuple[Application, Candidate]:
    full_name, email = (full_name or "").strip(), (email or "").strip().lower()
    if len(full_name) < 2:
        raise ApplyError("Please tell us your name.")
    if not EMAIL_RE.match(email):
        raise ApplyError("Please check your email address.")
    if not consent:
        raise ApplyError("Please agree to us storing your details so we can review your application.")
    ext = os.path.splitext(filename or "")[1].lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ApplyError("Please upload your resume as a PDF, Word (.docx) or text file.")
    if not file_bytes:
        raise ApplyError("Your resume file looks empty. Please try another file.")
    if len(file_bytes) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise ApplyError(f"Your resume is too large. Please keep it under {settings.MAX_UPLOAD_SIZE_MB} MB.")

    candidate = db.query(Candidate).filter(Candidate.email == email).first()
    if candidate and db.query(Application).filter(Application.job_id == job.id,
                                                  Application.candidate_id == candidate.id).first():
        raise AlreadyApplied("You've already applied for this job. We'll be in touch soon!")

    file_hash = ResumeParserService.calculate_sha256(file_bytes)
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    path = os.path.join(settings.UPLOAD_DIR, f"{file_hash[:16]}_{_safe_filename(filename)}")
    with open(path, "wb") as fh:
        fh.write(file_bytes)
    try:
        raw_text = ResumeParserService.extract_text(path)
    except ResumeExtractionError:
        os.remove(path)
        raise ApplyError("We couldn't read that file. Please upload a PDF or Word file with selectable text.")
    parsed = ResumeParserService.parse_information(raw_text)

    if candidate is None:
        candidate = Candidate(email=email, full_name=full_name[:255])
        db.add(candidate)
    candidate.full_name = full_name[:255]
    candidate.phone = (phone or "").strip()[:50] or candidate.phone or parsed.get("phone")
    candidate.skills = parsed.get("skills") or candidate.skills or []
    candidate.experience_years = parsed.get("experience_years") or candidate.experience_years or 0.0
    db.flush()

    resume = Resume(candidate_id=candidate.id, filename=_safe_filename(filename)[:255], file_path=path,
                    file_hash=file_hash, raw_text=raw_text, parsed_data=parsed)
    db.add(resume)
    application = Application(job_id=job.id, candidate_id=candidate.id, stage=ApplicationStage.APPLIED,
                              source=(source or "careers")[:40], consent_at=datetime.utcnow(),
                              cover_note=(note or "").strip()[:2000] or None)
    db.add(application)
    db.flush()
    return application, candidate


def send_confirmation(db: Session, application: Application):
    """The one email that goes out without a checkpoint: a fixed, friendly 'we got it'."""
    company = get_company(db)
    candidate, job = application.candidate, application.job
    first = candidate.full_name.split()[0]
    return send_branded(
        db, to=candidate.email, kind="application_received", related_id=application.id,
        subject=f"We got your application for {job.title}",
        heading=f"Thanks for applying, {first}!",
        paragraphs=[
            f"We've received your application for the {job.title} role at {company.name}.",
            "A real person on our team will look at it. If your experience is a good fit, we'll email you to "
            "set up a first conversation.",
            "There's nothing else you need to do for now.",
        ],
        details=[("Role", job.title), ("Where", job.location or "")],
    )
