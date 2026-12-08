"""
Public careers pages (no login): the company's open jobs, one page per job with Google Jobs data,
the quick-apply form, and an XML feed that job sites can read.
"""
import re
import time
from collections import defaultdict, deque
from datetime import datetime
from typing import Any, Deque, Dict, List, Optional
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.agents.events import emit
from app.database.session import get_db
from app.models.enums import JobStatus, JobType
from app.models.models import AuditLog, Job
from app.services.applications import AlreadyApplied, ApplyError, create_application, send_confirmation
from app.services.company import get_company
from app.services.job_boards import CHANNELS, SOURCE_LABELS, job_url, share_links

router = APIRouter(prefix="/public/careers", tags=["Careers (public)"])

KNOWN_SOURCES = set(SOURCE_LABELS) | set(CHANNELS)

# ---- tiny in-memory rate limit for the apply form (per IP) -------------------------------
_RECENT: Dict[str, Deque[float]] = defaultdict(deque)
APPLY_LIMIT, APPLY_WINDOW = 5, 600  # 5 applications per 10 minutes per address


def _rate_limited(ip: str) -> bool:
    now, q = time.time(), _RECENT[ip]
    while q and now - q[0] > APPLY_WINDOW:
        q.popleft()
    if len(q) >= APPLY_LIMIT:
        return True
    q.append(now)
    return False


def _open_jobs(db: Session):
    now = datetime.utcnow()
    return (db.query(Job).filter(Job.status == JobStatus.PUBLISHED, Job.slug.isnot(None),
                                 or_(Job.apply_deadline.is_(None), Job.apply_deadline >= now))
            .order_by(Job.published_at.desc()))


def _get_open_job(db: Session, slug: str) -> Job:
    job = _open_jobs(db).filter(Job.slug == slug).first()
    if job is None:
        raise HTTPException(status_code=404, detail="This job isn't open any more. Take a look at our other roles!")
    return job


def _public_company(db: Session) -> Dict[str, Any]:
    c = get_company(db)
    return {"name": c.name, "tagline": c.tagline, "logo_url": c.logo_url, "about": c.about, "culture": c.culture,
            "benefits": c.benefits or [], "location_policy": c.location_policy}


def _public_job(job: Job, full: bool = False) -> Dict[str, Any]:
    data = {"slug": job.slug, "title": job.title, "department": job.department, "location": job.location,
            "type": job.type.value if job.type else None, "level": job.level, "salary_range": job.salary_range,
            "published_at": job.published_at, "apply_deadline": job.apply_deadline, "ad_short": job.ad_short,
            "requirements": job.requirements or []}
    if full:
        data.update({"description": job.description, "preferred_skills": job.preferred_skills or [],
                     "responsibilities": job.responsibilities or [], "min_experience_years": job.min_experience_years})
    return data


EMPLOYMENT = {JobType.FULL_TIME: "FULL_TIME", JobType.PART_TIME: "PART_TIME",
              JobType.CONTRACT: "CONTRACTOR", JobType.INTERNSHIP: "INTERN"}


def parse_salary(text: Optional[str]) -> Optional[Dict[str, Any]]:
    """'₹12–20 LPA' -> yearly INR 1,200,000-2,000,000; '₹40,000 per month' -> monthly INR 40,000."""
    if not text:
        return None
    nums = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)]
    if not nums:
        return None
    currency = "INR" if "₹" in text or "inr" in text.lower() or "lpa" in text.lower() else \
        "USD" if "$" in text else "INR"
    lpa = "lpa" in text.lower() or "lakh" in text.lower()
    unit = "MONTH" if "month" in text.lower() else "YEAR"
    vals = [n * 100000 if lpa else n for n in nums[:2]]
    value: Dict[str, Any] = {"@type": "QuantitativeValue", "unitText": unit}
    if len(vals) == 2:
        value.update(minValue=vals[0], maxValue=vals[1])
    else:
        value["value"] = vals[0]
    return {"@type": "MonetaryAmount", "currency": currency, "value": value}


def job_posting_jsonld(job: Job, company_name: str) -> Dict[str, Any]:
    """schema.org JobPosting, which Google for Jobs reads from the job page."""
    data: Dict[str, Any] = {
        "@context": "https://schema.org/", "@type": "JobPosting", "title": job.title,
        "description": "<p>" + escape(job.description or "").replace("\n\n", "</p><p>").replace("\n", "<br>") + "</p>",
        "identifier": {"@type": "PropertyValue", "name": company_name, "value": job.id},
        "datePosted": (job.published_at or job.created_at).date().isoformat(),
        "employmentType": EMPLOYMENT.get(job.type, "FULL_TIME"),
        "hiringOrganization": {"@type": "Organization", "name": company_name},
        "directApply": True, "url": job_url(job),
    }
    if job.apply_deadline:
        data["validThrough"] = job.apply_deadline.isoformat()
    loc = (job.location or "").lower()
    if "remote" in loc:
        data["jobLocationType"] = "TELECOMMUTE"
        data["applicantLocationRequirements"] = {"@type": "Country", "name": "India"}
    city = "Bengaluru" if "bengaluru" in loc or "bangalore" in loc else (job.location or "").split(",")[0][:60]
    if city and "remote" not in city.lower():
        data["jobLocation"] = {"@type": "Place", "address": {"@type": "PostalAddress", "addressLocality": city,
                                                               "addressCountry": "IN"}}
    salary = parse_salary(job.salary_range)
    if salary:
        data["baseSalary"] = salary
    if job.min_experience_years:
        data["experienceRequirements"] = {"@type": "OccupationalExperienceRequirements",
                                          "monthsOfExperience": job.min_experience_years * 12}
    return data


@router.get("")
def careers_home(db: Session = Depends(get_db)):
    return {"company": _public_company(db), "jobs": [_public_job(j) for j in _open_jobs(db).all()]}


@router.get("/feed.xml")
def jobs_feed(db: Session = Depends(get_db)):
    """A standard XML job feed that aggregators (Indeed, Adzuna, Jooble ...) can crawl."""
    company = get_company(db)
    items = []
    for job in _open_jobs(db).all():
        items.append(
            "<job>"
            f"<referencenumber>{escape(job.id)}</referencenumber>"
            f"<title><![CDATA[{job.title}]]></title>"
            f"<company><![CDATA[{company.name}]]></company>"
            f"<url>{escape(job_url(job, 'feed'))}</url>"
            f"<date>{(job.published_at or job.created_at).strftime('%a, %d %b %Y %H:%M:%S GMT')}</date>"
            f"<city><![CDATA[{job.location or ''}]]></city><country>IN</country>"
            f"<jobtype>{escape(job.type.value if job.type else 'full_time')}</jobtype>"
            f"<salary><![CDATA[{job.salary_range or ''}]]></salary>"
            f"<description><![CDATA[{job.description or ''}]]></description>"
            "</job>")
    xml = ('<?xml version="1.0" encoding="utf-8"?>\n<source>'
           f"<publisher><![CDATA[{company.name}]]></publisher>"
           f"<lastBuildDate>{datetime.utcnow().strftime('%a, %d %b %Y %H:%M:%S GMT')}</lastBuildDate>"
           + "".join(items) + "</source>")
    return Response(content=xml, media_type="application/xml")


@router.get("/jobs/{slug}")
def careers_job(slug: str, db: Session = Depends(get_db)):
    job = _get_open_job(db, slug)
    company = _public_company(db)
    return {"company": company, "job": _public_job(job, full=True),
            "jsonld": job_posting_jsonld(job, company["name"]), "share": share_links(job, company["name"])}


@router.post("/jobs/{slug}/apply", status_code=201)
async def apply(
    slug: str,
    request: Request,
    full_name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(""),
    consent: bool = Form(False),
    note: str = Form(""),
    src: str = Form("careers"),
    website: str = Form(""),  # honeypot: people never see this field, bots fill it in
    resume: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    job = _get_open_job(db, slug)
    if website.strip():
        return {"message": "Thanks! Your application is in."}  # quietly ignore bots
    ip = request.client.host if request.client else "unknown"
    if _rate_limited(ip):
        raise HTTPException(status_code=429, detail="That's a lot of applications in a short time. Please wait a few minutes.")
    source = src if src in KNOWN_SOURCES else "careers"
    content = await resume.read()
    try:
        application, candidate = create_application(db, job, full_name, email, phone, resume.filename or "",
                                                    content, consent, note, source)
    except AlreadyApplied as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ApplyError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    db.add(AuditLog(user_id=None, action="CANDIDATE_APPLIED", entity_type="APPLICATION", entity_id=application.id,
                    details={"job_id": job.id, "source": source}))
    db.commit()
    db.refresh(application)

    mail = send_confirmation(db, application)  # the one email sent without a checkpoint (fixed template)
    db.commit()
    emit("application_received", {"application_id": application.id, "job_id": job.id}, db)
    first = candidate.full_name.split()[0]
    message = f"Thanks, {first}! Your application for {job.title} is in."
    if mail.status == "sent":
        message += f" We've emailed a confirmation to {candidate.email}."
    return {"message": message, "application_id": application.id}
