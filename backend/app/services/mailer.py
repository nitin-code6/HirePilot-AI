"""
Branded emails: one warm HTML template (company header, "Powered by HirePilot" footer) with a
plain-text version, sent through EmailService and always written to the email log.
"""
import html as html_lib
from typing import List, Optional, Sequence, Tuple

from sqlalchemy.orm import Session

from app.integrations.providers import Attachment, EmailService
from app.models.models import EmailLog
from app.services.company import get_company


def render_email(company_name: str, tagline: str, heading: str, paragraphs: Sequence[str],
                 button: Optional[Tuple[str, str]] = None, details: Optional[List[Tuple[str, str]]] = None,
                 sign_off: Optional[str] = None) -> Tuple[str, str]:
    """Returns (text, html) for a branded email. Paragraph text is escaped; it may come from AI or people."""
    sign_off = sign_off or f"Warm wishes,\nThe {company_name} hiring team"
    esc = html_lib.escape

    text_parts = [heading, ""] + [p for p in paragraphs]
    if details:
        text_parts += [""] + [f"{k}: {v}" for k, v in details]
    if button:
        text_parts += ["", f"{button[0]}: {button[1]}"]
    text_parts += ["", sign_off, "", f"— {company_name} · Powered by HirePilot"]
    text = "\n".join(text_parts)

    para_html = "".join(
        f'<p style="margin:0 0 14px;line-height:1.6;color:#44403c;font-size:15px">{esc(p).replace(chr(10), "<br>")}</p>'
        for p in paragraphs)
    details_html = ""
    if details:
        rows = "".join(
            f'<tr><td style="padding:6px 12px 6px 0;color:#78716c;font-size:14px;white-space:nowrap;vertical-align:top">{esc(k)}</td>'
            f'<td style="padding:6px 0;color:#1c1917;font-size:14px">{esc(v)}</td></tr>' for k, v in details)
        details_html = (f'<table role="presentation" style="margin:4px 0 18px;border-collapse:collapse;background:#fafaf9;'
                        f'border:1px solid #e7e5e4;border-radius:12px;padding:8px 14px;display:block">{rows}</table>')
    button_html = ""
    if button:
        button_html = (f'<p style="margin:8px 0 22px"><a href="{esc(button[1], quote=True)}" '
                       f'style="background:#1e7a6b;color:#ffffff;text-decoration:none;font-weight:600;'
                       f'padding:12px 22px;border-radius:12px;display:inline-block;font-size:15px">{esc(button[0])}</a></p>')
    html = f"""<!DOCTYPE html><html><body style="margin:0;background:#f5f5f4;font-family:'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" style="background:#f5f5f4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e7e5e4">
<tr><td style="background:#16423c;padding:20px 28px">
<div style="color:#ffffff;font-size:20px;font-weight:800">{esc(company_name)}</div>
<div style="color:#b0e4d5;font-size:13px;margin-top:2px">{esc(tagline or '')}</div></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:21px;color:#1c1917">{esc(heading)}</h1>
{para_html}{details_html}{button_html}
<p style="margin:18px 0 0;line-height:1.6;color:#44403c;font-size:15px">{esc(sign_off).replace(chr(10), '<br>')}</p>
</td></tr>
<tr><td style="padding:14px 28px;background:#fafaf9;border-top:1px solid #f5f5f4;color:#a8a29e;font-size:12px">
{esc(company_name)} · Powered by HirePilot</td></tr>
</table></td></tr></table></body></html>"""
    return text, html


def send_branded(db: Session, to: str, subject: str, heading: str, paragraphs: Sequence[str], kind: str,
                 related_id: Optional[str] = None, button: Optional[Tuple[str, str]] = None,
                 details: Optional[List[Tuple[str, str]]] = None, attachments: Optional[List[Attachment]] = None,
                 sign_off: Optional[str] = None) -> EmailLog:
    company = get_company(db)
    text, html = render_email(company.name, company.tagline or "", heading, paragraphs, button, details, sign_off)
    result = EmailService.send_email(to, subject, text, html=html, attachments=attachments)
    log = EmailLog(recipient_email=to, subject=subject, body=text, html_body=html, status=result["status"],
                   kind=kind, related_id=related_id, error=result.get("error"))
    db.add(log)
    db.flush()
    return log
