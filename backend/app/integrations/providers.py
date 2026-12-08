import logging
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import settings

logger = logging.getLogger("hirepilot.email")

Attachment = Tuple[str, bytes, str]  # (filename, content, mime type e.g. "text/calendar")


def smtp_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_USERNAME and settings.SMTP_PASSWORD)


class EmailService:
    """
    Sends email through SMTP (e.g. a Gmail account with an app password).

    The result is always honest:
      sent       the SMTP server accepted the message
      failed     SMTP is configured but sending failed (the error is returned, nothing is faked)
      mock_sent  no SMTP account is configured, so the email was only recorded as a preview
    """

    @staticmethod
    def send_email(to_email: str, subject: str, body: str, html: Optional[str] = None,
                   attachments: Optional[List[Attachment]] = None) -> Dict[str, Any]:
        if not to_email:
            return {"status": "failed", "provider": "none", "recipient": to_email, "error": "No recipient address"}

        if not smtp_configured():
            logger.info("[EMAIL PREVIEW] to=%s subject=%s (SMTP not configured)", to_email, subject)
            return {"status": "mock_sent", "provider": "preview", "recipient": to_email, "subject": subject,
                    "message": "Saved as a preview. Add SMTP settings to .env to really send emails."}

        msg = EmailMessage()
        msg["Subject"] = subject
        # Gmail only sends as the signed-in account, so that is the address; the name is the brand.
        msg["From"] = formataddr((settings.EMAIL_FROM_NAME, settings.SMTP_USERNAME))
        msg["To"] = to_email
        msg["Message-ID"] = make_msgid(domain=(settings.SMTP_USERNAME or "hirepilot").split("@")[-1])
        msg.set_content(body)
        if html:
            msg.add_alternative(html, subtype="html")
        for filename, content, mime in attachments or []:
            maintype, _, subtype = mime.partition("/")
            if maintype == "text":
                params = {"method": "REQUEST"} if subtype == "calendar" else {}
                msg.add_attachment(content.decode("utf-8"), subtype=subtype, filename=filename, params=params)
            else:
                msg.add_attachment(content, maintype=maintype, subtype=subtype or "octet-stream", filename=filename)

        try:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as server:
                server.starttls()
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(msg)
        except Exception as exc:  # auth, network, rejected recipient ...
            logger.error("SMTP send to %s failed: %s", to_email, type(exc).__name__)
            return {"status": "failed", "provider": "smtp", "recipient": to_email, "subject": subject,
                    "error": f"{type(exc).__name__}: {exc}"[:500]}

        logger.info("Sent email to %s", to_email)
        return {"status": "sent", "provider": "smtp", "recipient": to_email, "subject": subject}


class CalendarService:
    """Creates video meeting links. Jitsi Meet rooms need no account, so links work for real."""

    @staticmethod
    def create_meeting(title: str, start_time: str, end_time: str, attendee_email: str) -> Dict[str, Any]:
        import re
        import secrets
        room = re.sub(r"[^A-Za-z0-9]+", "", title.title())[:40] or "Interview"
        meeting_url = f"https://meet.jit.si/Lumora-{room}-{secrets.token_hex(4)}"
        return {
            "status": "confirmed",
            "provider": "jitsi",
            "meeting_url": meeting_url,
            "title": title,
            "start": start_time,
            "end": end_time,
            "attendee": attendee_email,
        }
