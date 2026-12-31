"""Provider-agnostic recovery email delivery.

Render Free Web Services block outbound SMTP ports 25, 465, and 587.
Priority order:
1. HTTPS API via Resend (port 443) when RESEND_API_KEY is configured.
2. Django's configured EMAIL_BACKEND (SMTP or locmem in tests) when
   EMAIL_HOST_USER + EMAIL_HOST_PASSWORD are set OR EMAIL_BACKEND is explicitly overridden.
3. Django console.EmailBackend fallback for zero-config local development.
"""

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def _send_via_resend_https(recipient: str, subject: str, body: str) -> None:
    api_key = getattr(settings, "RESEND_API_KEY", "").strip()
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "").strip()
    timeout = int(getattr(settings, "EMAIL_TIMEOUT", 15))
    payload = {
        "from": from_email,
        "to": [recipient],
        "subject": subject,
        "text": body,
    }
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "MediTrack-Lite/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        if resp.status >= 400:
            raise RuntimeError(f"Resend API returned HTTP {resp.status}")


def is_production_email_configured() -> bool:
    """Return True if an HTTPS API key or SMTP credentials are configured."""
    return bool(
        getattr(settings, "RESEND_API_KEY", "").strip()
        or (
            getattr(settings, "EMAIL_HOST_USER", "").strip()
            and getattr(settings, "EMAIL_HOST_PASSWORD", "").strip()
        )
    )


def send_recovery_email(recipient: str, subject: str, body: str) -> str:
    """Send a recovery email and return the delivery channel used.

    Raises on transport failure so callers can log safely without exposing
    whether the recipient email exists in the database.
    """
    resend_key = getattr(settings, "RESEND_API_KEY", "").strip()
    email_backend = getattr(settings, "EMAIL_BACKEND", "")

    # Prefer HTTPS API over port 443 when configured (works on Render Free Tier)
    if resend_key and email_backend != "django.core.mail.backends.locmem.EmailBackend":
        _send_via_resend_https(recipient, subject, body)
        return "resend_https"

    # Log clearly in production if still using console fallback
    if (
        not getattr(settings, "DEBUG", True)
        and email_backend == "django.core.mail.backends.console.EmailBackend"
        and not resend_key
    ):
        logger.warning(
            "Production recovery email requested, but no HTTPS email API key or SMTP "
            "credentials are configured. Real email delivery is not yet enabled."
        )

    send_mail(
        subject=subject,
        message=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[recipient],
        fail_silently=False,
    )
    return "django_email_backend"
