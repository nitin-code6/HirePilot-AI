"""
Background scheduler: wakes agents when a date arrives, without anyone asking.

  - a job's deadline passed      -> Advertiser closes it
  - a job's check day arrived    -> Advertiser checks how it is doing (and may suggest a rewrite)
  - (more checks are registered by other modules, e.g. late interview feedback reminders)

`run_due_checks` is also called by the "Check now" button, so demos don't have to wait days.
"""
import logging
import threading
from datetime import datetime
from typing import Callable, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings

logger = logging.getLogger(__name__)

Check = Callable[[Session, datetime], List[str]]
_EXTRA_CHECKS: List[Check] = []
_thread: Optional[threading.Thread] = None
_stop = threading.Event()


def register_check(fn: Check) -> Check:
    if fn not in _EXTRA_CHECKS:
        _EXTRA_CHECKS.append(fn)
    return fn


def run_due_checks(db: Session, now: Optional[datetime] = None) -> Dict[str, List[str]]:
    """Start every agent run that is due. Returns the started run ids by reason."""
    from app.agents.team.advertiser import next_check_at, request_check, request_deadline_close
    from app.models.enums import JobStatus
    from app.models.models import Job

    now = now or datetime.utcnow()
    started: Dict[str, List[str]] = {"deadline_passed": [], "check_day_reached": [], "other": []}
    for job in db.query(Job).filter(Job.status == JobStatus.PUBLISHED).all():
        try:
            if job.apply_deadline and job.apply_deadline <= now:
                run_id = request_deadline_close(db, job.id)
                if run_id:
                    started["deadline_passed"].append(run_id)
                continue
            due = next_check_at(job)
            if due and due <= now:
                run_id = request_check(db, job.id)
                if run_id:
                    started["check_day_reached"].append(run_id)
        except Exception:  # one bad job must not stop the others
            logger.exception("Scheduled check for job %s failed", job.id)
            db.rollback()
    for check in _EXTRA_CHECKS:
        try:
            started["other"].extend(check(db, now))
        except Exception:
            logger.exception("Scheduled check %s failed", check.__name__)
            db.rollback()
    return started


def _loop() -> None:
    from app.database.session import SessionLocal

    _stop.wait(30)  # let the server finish starting
    while not _stop.is_set():
        try:
            with SessionLocal() as db:
                started = run_due_checks(db)
                if any(started.values()):
                    logger.info("Scheduler started agent runs: %s", started)
        except Exception:
            logger.exception("Scheduler tick failed")
        _stop.wait(max(30, settings.SCHEDULER_INTERVAL_SECONDS))


def start_scheduler() -> None:
    global _thread
    if not settings.SCHEDULER_ENABLED or (_thread and _thread.is_alive()):
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name="agent-scheduler", daemon=True)
    _thread.start()


def stop_scheduler() -> None:
    _stop.set()
