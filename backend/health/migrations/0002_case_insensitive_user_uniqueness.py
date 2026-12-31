"""Enforce case-insensitive uniqueness on auth_user.username and non-empty email.

Works on both SQLite (local dev) and PostgreSQL (Render production) without
replacing Django's built-in User model or modifying/deleting existing accounts.
"""

from django.db import migrations
from django.db.models import Count
from django.db.models.functions import Lower


def check_no_ci_duplicates(apps, _schema_editor):
    User = apps.get_model("auth", "User")
    dup_usernames = list(
        User.objects.annotate(norm=Lower("username"))
        .values("norm")
        .annotate(cnt=Count("id"))
        .filter(cnt__gt=1)
    )
    dup_emails = list(
        User.objects.exclude(email="")
        .annotate(norm=Lower("email"))
        .values("norm")
        .annotate(cnt=Count("id"))
        .filter(cnt__gt=1)
    )
    if dup_usernames or dup_emails:
        raise RuntimeError(
            "Cannot apply case-insensitive uniqueness indexes because existing "
            f"duplicate records were found (usernames={len(dup_usernames)}, "
            f"emails={len(dup_emails)}). Resolve duplicates manually without "
            "deleting needed user data, then re-run migrate."
        )


class Migration(migrations.Migration):
    dependencies = [
        ("health", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(check_no_ci_duplicates, migrations.RunPython.noop),
        migrations.RunSQL(
            sql=(
                "CREATE UNIQUE INDEX IF NOT EXISTS auth_user_username_ci_idx "
                "ON auth_user (LOWER(username));"
            ),
            reverse_sql="DROP INDEX IF EXISTS auth_user_username_ci_idx;",
        ),
        migrations.RunSQL(
            sql=(
                "CREATE UNIQUE INDEX IF NOT EXISTS auth_user_email_ci_idx "
                "ON auth_user (LOWER(email)) WHERE email <> '';"
            ),
            reverse_sql="DROP INDEX IF EXISTS auth_user_email_ci_idx;",
        ),
    ]
