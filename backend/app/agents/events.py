"""
Event bus: things that happen (a job was drafted, someone applied, a check day arrived)
wake the right agent without anyone typing a prompt.

Handlers run in a background thread with their own database session, so the request that
raised the event returns straight away. Tests set AGENT_EVENTS_SYNC to run them inline.
"""
import logging
import threading
from typing import Any, Callable, Dict, List

from sqlalchemy.orm import Session

from app.core.config import settings

logger = logging.getLogger(__name__)

Handler = Callable[[Session, Dict[str, Any]], None]
_HANDLERS: Dict[str, List[Handler]] = {}


def on(event: str) -> Callable[[Handler], Handler]:
    """Decorator: run this handler whenever `event` is emitted."""
    def register(fn: Handler) -> Handler:
        _HANDLERS.setdefault(event, []).append(fn)
        return fn
    return register


def handlers_for(event: str) -> List[Handler]:
    return list(_HANDLERS.get(event, []))


def _run(event: str, payload: Dict[str, Any], db: Session) -> None:
    for handler in handlers_for(event):
        try:
            handler(db, payload)
        except Exception:  # one failing handler must not stop the others
            logger.exception("Handler %s for event %s failed", handler.__name__, event)
            db.rollback()


def emit(event: str, payload: Dict[str, Any], db: Session = None) -> None:
    """
    Announce that something happened. With AGENT_EVENTS_SYNC (tests) handlers run now on `db`;
    otherwise they run in a background thread on a fresh session.
    """
    if not handlers_for(event):
        return
    if settings.AGENT_EVENTS_SYNC and db is not None:
        _run(event, payload, db)
        return

    def worker():
        from app.database.session import SessionLocal
        with SessionLocal() as session:
            _run(event, payload, session)

    threading.Thread(target=worker, name=f"event-{event}", daemon=True).start()
