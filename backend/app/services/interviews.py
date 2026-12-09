"""
Interview helpers shared by the Interview scheduler and Communicator agents and the public feedback page.

  - rounds:   which round a candidate is up to (Technical -> HR ...)
  - slots:    free times in the interviewer's working hours (India time), avoiding clashes
  - links:    a private, signed, expiring feedback link per interview (single use: one feedback)
  - invites:  calendar (.ics) files and the candidate invite / interviewer briefing emails
  - reminder: nudges an interviewer whose feedback is 24 hours late (registered with the scheduler)

Times are stored as naive UTC, shown in India time (UTC+05:30, no daylight saving).
"""
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enums import InterviewStatus
from app.models.models import Application, Interview, JobRound, Resume, ScreeningReport, User

IST = timezone(timedelta(hours=5, minutes=30))
WORK_START, WORK_END = 10, 18          # 10 AM to 6 PM, Monday to Friday
FEEDBACK_LINK_DAYS = 7                 # the link works for a week after the interview
REMIND_AFTER = timedelta(hours=24)


# ---- time ------------------------------------------------------------------------------------------

def to_local(utc_naive: datetime) -> datetime:
    return utc_naive.replace(tzinfo=timezone.utc).astimezone(IST)


def local_to_utc(local_naive: datetime) -> datetime:
    return local_naive.replace(tzinfo=IST).astimezone(timezone.utc).replace(tzinfo=None)


def slot_text(utc_naive: datetime) -> str:
    """The slot as the recruiter edits it: India time, 'YYYY-MM-DDTHH:MM'."""
    return to_local(utc_naive).strftime("%Y-%m-%dT%H:%M")


def parse_slot(text: str) -> datetime:
    """'2026-12-10T11:00' in India time -> naive UTC. Raises ValueError with a friendly message."""
    try:
        local = datetime.fromisoformat(str(text).strip()[:16])
    except ValueError:
        raise ValueError("Please pick a date and time for the interview.")
    if local.tzinfo is not None:
        return local.astimezone(timezone.utc).replace(tzinfo=None)
    return local_to_utc(local)


def when_text(utc_naive: datetime, short: bool = False) -> str:
    d = to_local(utc_naive)
    hour = d.strftime("%I:%M %p").lstrip("0")
    if short:
        return f"{d.strftime('%a')} {d.day} {d.strftime('%b')}, {hour}"
    return f"{d.strftime('%A')} {d.day} {d.strftime('%B')}, {hour} (India time)"


# ---- rounds ----------------------------------------------------------------------------------------

def job_rounds(db: Session, job) -> List[JobRound]:
    """The job's rounds in order. Older jobs without rounds get the company's default rounds."""
    rounds = sorted(job.rounds or [], key=lambda r: r.order)
    if rounds:
        return rounds
    from app.services.company import get_company
    wanted = get_company(db).default_rounds or [{"name": "Interview", "duration_minutes": 45}]
    for i, r in enumerate(wanted, start=1):
        db.add(JobRound(job_id=job.id, order=i, name=r["name"], duration_minutes=int(r.get("duration_minutes") or 45)))
    db.flush()
    db.refresh(job)
    return sorted(job.rounds, key=lambda r: r.order)


def passed_rounds(app: Application) -> List[str]:
    return [iv.round_id for iv in app.interviews
            if iv.round_id and iv.feedback and iv.feedback.decision == "selected"]


def next_round(db: Session, app: Application) -> Tuple[Optional[JobRound], int, int]:
    """(round, number, total). round is None when the candidate has passed every round."""
    rounds = job_rounds(db, app.job)
    passed = set(passed_rounds(app))
    for i, r in enumerate(rounds, start=1):
        if r.id not in passed:
            return r, i, len(rounds)
    return None, len(rounds), len(rounds)


def round_position(db: Session, interview: Interview) -> Tuple[int, int]:
    rounds = job_rounds(db, interview.application.job)
    ids = [r.id for r in rounds]
    number = ids.index(interview.round_id) + 1 if interview.round_id in ids else len(ids)
    return number, len(ids)


def upcoming_interview(app: Application) -> Optional[Interview]:
    for iv in app.interviews:
        if iv.status == InterviewStatus.SCHEDULED and iv.feedback is None:
            return iv
    return None


# ---- slots -----------------------------------------------------------------------------------------

def _busy(db: Session, interviewer_id: Optional[str]) -> List[Tuple[datetime, datetime]]:
    if not interviewer_id:
        return []
    rows = db.query(Interview).filter(Interview.interviewer_id == interviewer_id,
                                      Interview.status == InterviewStatus.SCHEDULED).all()
    return [(r.scheduled_start, r.scheduled_end) for r in rows]


def free_slots(db: Session, interviewer_id: Optional[str], minutes: int, now: Optional[datetime] = None,
               count: int = 3) -> List[datetime]:
    """The first free slot on each of the next working days (from tomorrow), as naive UTC."""
    now = now or datetime.utcnow()
    busy = _busy(db, interviewer_id)
    day = to_local(now).date() + timedelta(days=1)
    found: List[datetime] = []
    for _ in range(30):
        if day.weekday() < 5:
            for hour in range(WORK_START, WORK_END):
                start = local_to_utc(datetime(day.year, day.month, day.day, hour))
                end = start + timedelta(minutes=minutes)
                if to_local(end).hour > WORK_END or (to_local(end).hour == WORK_END and to_local(end).minute):
                    break
                if all(end <= b0 or start >= b1 for b0, b1 in busy):
                    found.append(start)
                    break
        if len(found) >= count:
            break
        day += timedelta(days=1)
    return found


def clashes(db: Session, interviewer_id: Optional[str], start: datetime, end: datetime) -> bool:
    return any(not (end <= b0 or start >= b1) for b0, b1 in _busy(db, interviewer_id))


# ---- private feedback link -------------------------------------------------------------------------

def _sign(interview_id: str, exp: int) -> str:
    msg = f"feedback:{interview_id}:{exp}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()[:32]


def feedback_token(interview: Interview) -> str:
    """Signed and expiring. The same link is rebuilt for reminders; it stops working once feedback is in."""
    if interview.feedback_token_expires_at is None:
        interview.feedback_token_expires_at = interview.scheduled_end + timedelta(days=FEEDBACK_LINK_DAYS)
    exp = int(interview.feedback_token_expires_at.replace(tzinfo=timezone.utc).timestamp())
    return f"{interview.id}.{exp}.{_sign(interview.id, exp)}"


def feedback_url(interview: Interview) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/feedback/{feedback_token(interview)}"


def read_feedback_token(db: Session, token: str) -> Tuple[Optional[Interview], Optional[str]]:
    """(interview, problem). problem is None, 'invalid', 'expired', 'used' or 'cancelled'."""
    try:
        interview_id, exp_s, sig = token.split(".")
        exp = int(exp_s)
    except (ValueError, AttributeError):
        return None, "invalid"
    if not hmac.compare_digest(sig, _sign(interview_id, exp)):
        return None, "invalid"
    interview = db.get(Interview, interview_id)
    if interview is None:
        return None, "invalid"
    if interview.feedback is not None:
        return interview, "used"
    if interview.status == InterviewStatus.CANCELLED:
        return interview, "cancelled"
    if datetime.now(timezone.utc).timestamp() > exp:
        return interview, "expired"
    return interview, None


# ---- calendar file and emails ------------------------------------------------------------------------

def _ics_time(d: datetime) -> str:
    return d.strftime("%Y%m%dT%H%M%SZ")


def _ics_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def build_ics(interview: Interview, summary: str, description: str, organizer: str,
              attendees: List[Tuple[str, str]], cancel: bool = False) -> bytes:
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HirePilot//Interviews//EN",
        f"METHOD:{'CANCEL' if cancel else 'REQUEST'}", "BEGIN:VEVENT",
        f"UID:interview-{interview.id}@hirepilot", f"DTSTAMP:{_ics_time(datetime.utcnow())}",
        f"DTSTART:{_ics_time(interview.scheduled_start)}", f"DTEND:{_ics_time(interview.scheduled_end)}",
        f"SUMMARY:{_ics_escape(summary)}", f"DESCRIPTION:{_ics_escape(description)}",
        f"LOCATION:{_ics_escape(interview.meeting_link or 'Video call')}",
        f"ORGANIZER;CN={_ics_escape(organizer)}:mailto:{settings.SMTP_USERNAME or 'hiring@lumoralabs.example'}",
    ]
    for name, email in attendees:
        lines.append(f"ATTENDEE;CN={_ics_escape(name)};ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:{email}")
    lines += [f"STATUS:{'CANCELLED' if cancel else 'CONFIRMED'}", "SEQUENCE:0", "END:VEVENT", "END:VCALENDAR"]
    return ("\r\n".join(lines) + "\r\n").encode()


def first_name(full_name: str) -> str:
    return (full_name or "there").split()[0]


def _screening(db: Session, app: Application) -> Optional[ScreeningReport]:
    resume = (db.query(Resume).filter(Resume.candidate_id == app.candidate_id)
              .order_by(Resume.created_at.desc()).first())
    if resume is None:
        return None
    return (db.query(ScreeningReport).filter(ScreeningReport.resume_id == resume.id,
                                             ScreeningReport.job_id == app.job_id)
            .order_by(ScreeningReport.created_at.desc()).first())


def candidate_brief(db: Session, app: Application) -> dict:
    report = _screening(db, app)
    original = {r.lower(): r for r in (app.job.preferred_skills or []) + (app.job.requirements or [])}
    fix = lambda xs: [original.get(str(x).lower(), x) for x in (xs or [])]
    resume = (db.query(Resume).filter(Resume.candidate_id == app.candidate_id)
              .order_by(Resume.created_at.desc()).first())
    excerpt = " ".join(((resume.raw_text if resume else "") or "").split())[:400]
    return {"score": round(app.match_score) if app.match_score is not None else None,
            "has": fix(report.matching_skills if report else [])[:5],
            "missing": fix(report.missing_skills if report else [])[:4],
            "years": app.candidate.experience_years, "resume_excerpt": excerpt,
            "note": (app.cover_note or "")[:400]}


def send_invites(db: Session, interview: Interview, number: int, total: int) -> dict:
    """Candidate invite + interviewer briefing, each with the calendar file. Returns both email statuses."""
    from app.services.company import get_company
    from app.services.mailer import send_branded

    app = interview.application
    cand, job, company = app.candidate, app.job, get_company(db)
    rnd = interview.round
    round_name = rnd.name if rnd else "Interview"
    who: Optional[User] = interview.interviewer
    when, minutes = when_text(interview.scheduled_start), int(
        (interview.scheduled_end - interview.scheduled_start).total_seconds() // 60)
    summary = f"{company.name}: {round_name} interview, {job.title}"
    attendees = [(cand.full_name, cand.email)] + ([(who.full_name, who.email)] if who else [])
    ics = build_ics(interview, summary, f"Video call: {interview.meeting_link}", company.name, attendees)
    attach = [("interview.ics", ics, "text/calendar")]

    if number > 1:
        heading = f"Great news, {first_name(cand.full_name)}! You're through to the {round_name} round"
        opening = (f"Thank you for your time in the last round. We enjoyed it and we'd love you to meet us for "
                   f"round {number} of {total}, the {round_name} interview for the {job.title} role.")
    else:
        heading = f"Let's talk, {first_name(cand.full_name)}!"
        opening = (f"Thank you for applying for the {job.title} role. We'd love to meet you for a "
                   f"{round_name} interview" + (f" (round 1 of {total})." if total > 1 else "."))
    to_candidate = send_branded(
        db, cand.email, f"Your {round_name} interview at {company.name}: {when_text(interview.scheduled_start, True)}",
        heading,
        [opening,
         "It's a video call, so you can join from anywhere. Just open the link a couple of minutes early. "
         "The calendar file attached adds it to your calendar in one tap.",
         "If the time doesn't work for you, simply reply to this email and we'll find another one."],
        kind="interview_invite", related_id=interview.id,
        button=("Join the video call", interview.meeting_link),
        details=[("When", when), ("Length", f"{minutes} minutes"),
                 ("With", f"{who.full_name}{', ' + who.title if who and who.title else ''}" if who else "Our team"),
                 ("Where", "Video call (link below)")],
        attachments=attach)

    to_interviewer = None
    if who:
        b = candidate_brief(db, app)
        paras = [f"{cand.full_name} applied for {job.title}"
                 + (f" and is a {b['score']}% match on paper." if b["score"] is not None else ".")]
        if b["has"]:
            paras.append(f"Strong points: {', '.join(b['has'])}.")
        if b["missing"]:
            paras.append(f"Worth asking about: {', '.join(b['missing'])}.")
        if b["resume_excerpt"]:
            paras.append(f"From the resume: \"{b['resume_excerpt'][:240]}…\"")
        paras.append("Right after the interview, please tell us how it went with the button below. "
                     "It takes two minutes and you don't need to log in.")
        to_interviewer = send_branded(
            db, who.email, f"You're interviewing {cand.full_name} ({round_name}): {when_text(interview.scheduled_start, True)}",
            f"You're interviewing {cand.full_name}, {first_name(who.full_name)}",
            paras, kind="interviewer_briefing", related_id=interview.id,
            button=("Share your feedback", feedback_url(interview)),
            details=[("When", when), ("Round", f"{round_name} ({number} of {total})"),
                     ("Role", job.title), ("Video call", interview.meeting_link)],
            attachments=attach, sign_off="Thanks for helping us hire!")
    return {"candidate_email": to_candidate.status,
            "interviewer_email": to_interviewer.status if to_interviewer else "no interviewer"}


# ---- late feedback reminder ---------------------------------------------------------------------------

def remind_late_feedback(db: Session, now: datetime) -> List[str]:
    """Nudge interviewers whose feedback is 24 hours late (once per interview). Returns interview ids."""
    from app.services.mailer import send_branded

    late = (db.query(Interview).filter(Interview.status == InterviewStatus.SCHEDULED,
                                       Interview.interviewer_id.isnot(None),
                                       Interview.feedback_reminded_at.is_(None),
                                       Interview.scheduled_end <= now - REMIND_AFTER).all())
    done = []
    for iv in late:
        if iv.feedback is not None:
            continue
        if iv.feedback_token_expires_at and iv.feedback_token_expires_at <= now:
            continue
        cand = iv.application.candidate
        rnd = iv.round.name if iv.round else "interview"
        send_branded(db, iv.interviewer.email, f"Quick reminder: how did {cand.full_name}'s interview go?",
                     f"How did it go with {first_name(cand.full_name)}?",
                     [f"You met {cand.full_name} for the {rnd} round on {when_text(iv.scheduled_start)}.",
                      f"{first_name(cand.full_name)} is waiting to hear back, and the next step can't start until "
                      "we have your view. It takes two minutes."],
                     kind="feedback_reminder", related_id=iv.id,
                     button=("Share your feedback", feedback_url(iv)))
        iv.feedback_reminded_at = now
        done.append(iv.id)
    db.commit()
    return done
