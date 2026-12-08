"""
Where jobs are advertised.

Every channel points back to our own careers page (`/careers/<slug>?src=<channel>`), so
candidates always apply with us and we know which channel they came from.

  automatic  careers page, Google for Jobs (JSON-LD on the job page), XML job feed
  share      ready-made LinkedIn / X / WhatsApp posts the recruiter shares by hand
  board      job-board APIs. This demo uses a mock adapter per board that "posts" instantly;
             real adapters (with partner API keys) plug into the same interface.
"""
import secrets
from dataclasses import dataclass
from datetime import datetime
from typing import Dict, List, Optional, Protocol
from urllib.parse import quote

from app.core.config import settings
from app.models.models import Job, JobPosting


@dataclass(frozen=True)
class Channel:
    key: str
    label: str
    kind: str          # automatic | share | board
    description: str


CHANNELS: Dict[str, Channel] = {c.key: c for c in [
    Channel("careers", "Your careers page", "automatic", "Your own job page, where everyone applies."),
    Channel("google", "Google Jobs", "automatic", "Google shows the job in job searches."),
    Channel("feed", "Job sites that read feeds", "automatic", "Sites like Indeed and Adzuna pick it up from your job feed."),
    Channel("linkedin_jobs", "LinkedIn Jobs", "board", "Posted as a LinkedIn job (demo)."),
    Channel("indeed", "Indeed", "board", "Posted on Indeed (demo)."),
    Channel("naukri", "Naukri", "board", "Posted on Naukri (demo)."),
]}

AUTOMATIC = [k for k, c in CHANNELS.items() if c.kind == "automatic"]
BOARDS = [k for k, c in CHANNELS.items() if c.kind == "board"]
DEFAULT_CHANNELS = AUTOMATIC + BOARDS

SOURCE_LABELS = {"careers": "Careers page", "google": "Google", "feed": "Job feed", "linkedin": "LinkedIn post",
                 "linkedin_jobs": "LinkedIn Jobs", "indeed": "Indeed", "naukri": "Naukri", "x": "X (Twitter)",
                 "whatsapp": "WhatsApp", "email": "Email", "referral": "Referral", "manual": "Added by you"}


def job_url(job: Job, src: Optional[str] = None) -> str:
    url = f"{settings.FRONTEND_URL.rstrip('/')}/careers/{job.slug or job.id}"
    return f"{url}?src={src}" if src else url


def share_links(job: Job, company_name: str) -> Dict[str, str]:
    text = job.ad_short or f"We're hiring a {job.title} at {company_name}!"
    return {
        "linkedin": f"https://www.linkedin.com/sharing/share-offsite/?url={quote(job_url(job, 'linkedin'), safe='')}",
        "x": f"https://twitter.com/intent/tweet?text={quote(text)}&url={quote(job_url(job, 'x'), safe='')}",
        "whatsapp": f"https://wa.me/?text={quote(text + ' ' + job_url(job, 'whatsapp'))}",
        "email": f"mailto:?subject={quote(f'Job: {job.title} at {company_name}')}&body={quote(text + chr(10) + job_url(job, 'email'))}",
        "copy": job_url(job),
    }


class PostingResult(dict):
    """{status, external_id, external_url, error}"""


class JobBoardAdapter(Protocol):
    channel: str

    def publish(self, job: Job) -> PostingResult: ...
    def close(self, posting: JobPosting) -> None: ...


class MockBoardAdapter:
    """Pretends to post to a job board. The link goes to our own page, tagged with the channel."""

    def __init__(self, channel: str):
        self.channel = channel

    def publish(self, job: Job) -> PostingResult:
        return PostingResult(status="live", external_id=f"demo-{self.channel}-{secrets.token_hex(4)}",
                             external_url=job_url(job, self.channel), error=None)

    def close(self, posting: JobPosting) -> None:
        return None


def adapter_for(channel: str) -> JobBoardAdapter:
    return MockBoardAdapter(channel)


def post_to_boards(db, job: Job, channels: List[str]) -> List[JobPosting]:
    """Create or refresh one JobPosting per board channel and call its adapter."""
    out = []
    for key in channels:
        if key not in BOARDS:
            continue
        posting = next((p for p in job.postings if p.channel == key), None)
        if posting is None:
            posting = JobPosting(job_id=job.id, channel=key)
            db.add(posting)
        try:
            res = adapter_for(key).publish(job)
            posting.status, posting.external_id = res["status"], res.get("external_id")
            posting.external_url, posting.error = res.get("external_url"), res.get("error")
            posting.posted_at, posting.closed_at = datetime.utcnow(), None
        except Exception as exc:  # a broken board must not block the others
            posting.status, posting.error = "failed", f"{type(exc).__name__}: {exc}"[:500]
        out.append(posting)
    db.flush()
    return out


def close_postings(db, job: Job) -> int:
    closed = 0
    for posting in job.postings:
        if posting.status == "live":
            try:
                adapter_for(posting.channel).close(posting)
            except Exception:
                pass
            posting.status, posting.closed_at = "closed", datetime.utcnow()
            closed += 1
    db.flush()
    return closed
