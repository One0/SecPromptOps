"""Idempotent Cybersecurity Starter Pack loaded on a brand-new database.

Design rule:
Starter prompts are inserted ONLY when the ``prompts`` table is completely
empty. That way, users who delete or customize starter prompts never see
them reappear unexpectedly on the next restart.
"""

from dataclasses import dataclass
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from secpromptops.models import Prompt, PromptCategory
from secpromptops.services.prompt_service import serialize_tags


@dataclass(frozen=True, slots=True)
class StarterPromptSpec:
    """Immutable blueprint for a built-in cybersecurity prompt."""

    key: str
    title: str
    category: PromptCategory
    description: str
    tags: tuple[str, ...]
    is_favorite: bool
    template: str


def _starter_id(key: str) -> str:
    """Derive a stable UUIDv5 so future playbook seeds can link cleanly."""
    return str(uuid5(NAMESPACE_URL, f"secpromptops:starter:prompt:{key}"))


STARTER_PROMPTS: tuple[StarterPromptSpec, ...] = (
    StarterPromptSpec(
        key="phishing-headers",
        title="Phishing Header & IOC Extractor",
        category=PromptCategory.SOC,
        description=(
            "Extracts mail routing hops, SPF/DKIM/DMARC verdicts, and defanged "
            "indicators from raw email headers."
        ),
        tags=("phishing", "headers", "ioc", "spf-dkim"),
        is_favorite=True,
        template=(
            "You are a Tier-2 SOC analyst. Analyze the raw email headers below.\n"
            "1. Reconstruct the Received hop chain from origin to recipient.\n"
            "2. Report SPF, DKIM, and DMARC alignment status.\n"
            "3. Extract all IPs, domains, and reply-to mismatches (defang URLs as hxxp://).\n"
            "4. Rate spoofing likelihood (Low / Medium / High) with concrete evidence.\n\n"
            "Raw Email Headers:\n"
            "{{raw_headers}}"
        ),
    ),
    StarterPromptSpec(
        key="phishing-social-eng",
        title="Social Engineering & Intent Analysis",
        category=PromptCategory.SOC,
        description=(
            "Evaluates psychological triggers and credential-harvesting patterns "
            "using findings from the previous header check."
        ),
        tags=("phishing", "social-engineering", "triage"),
        is_favorite=False,
        template=(
            "You are a phishing triage specialist. Using the prior header findings "
            "and the email body below:\n"
            "1. Identify urgency, authority, or fear tactics.\n"
            "2. Flag credential-harvesting or malware delivery pretexts.\n"
            "3. Recommend immediate containment actions for the SOC team.\n\n"
            "Previous Header Analysis:\n"
            "{{previous_output}}\n\n"
            "Email Body (Plain Text):\n"
            "{{email_body}}"
        ),
    ),
    StarterPromptSpec(
        key="executive-brief",
        title="Executive Incident Brief",
        category=PromptCategory.SOC,
        description=(
            "Converts technical triage findings into a concise, non-jargon summary "
            "ready for ticketing or leadership."
        ),
        tags=("reporting", "incident-response", "summary"),
        is_favorite=True,
        template=(
            "Rewrite the technical triage findings below into a concise incident brief "
            "for {{audience}}.\n"
            "Include:\n"
            "- Executive verdict (Confirmed Phishing / Suspicious / False Positive)\n"
            "- Business impact in 2 sentences\n"
            "- Top 3 recommended next actions\n\n"
            "Technical Findings:\n"
            "{{previous_output}}"
        ),
    ),
    StarterPromptSpec(
        key="owasp-api-review",
        title="OWASP API Endpoint Security Review",
        category=PromptCategory.APPSEC,
        description=(
            "Audits a backend endpoint for broken object-level authorization (BOLA), "
            "injection, and insecure error handling."
        ),
        tags=("owasp", "code-review", "authorization"),
        is_favorite=True,
        template=(
            "Act as a Principal Application Security Engineer reviewing {{language}} code.\n"
            "Check strictly for:\n"
            "1. Broken Object Level Authorization (BOLA / IDOR)\n"
            "2. Input validation gaps and Injection risks (SQLi, Command Injection, SSTI)\n"
            "3. Sensitive data exposure in logs or error responses\n"
            "Provide concrete line-level fixes and a unit security regression test idea.\n\n"
            "Endpoint Code:\n"
            "{{endpoint_code}}"
        ),
    ),
    StarterPromptSpec(
        key="dfir-auth-timeline",
        title="Suspicious Auth Log Timeline",
        category=PromptCategory.DFIR,
        description="Builds a chronological attack timeline from raw SSH or authentication logs.",
        tags=("logs", "ssh", "brute-force", "timeline"),
        is_favorite=False,
        template=(
            "You are a DFIR investigator. Parse the authentication logs for window "
            "{{time_window}}.\n"
            "1. Group failed vs. successful logins by source IP.\n"
            "2. Highlight brute-force bursts followed by a successful login.\n"
            "3. Output a clean Markdown timeline table.\n\n"
            "Log Snippet:\n"
            "{{log_snippet}}"
        ),
    ),
)


def seed_starter_prompts(db: Session) -> int:
    """Insert starter prompts if and only if the prompts table is empty.

    Returns the number of prompts inserted (0 when data already exists).
    """
    has_existing = db.scalar(select(Prompt.id).limit(1)) is not None
    if has_existing:
        return 0

    for spec in STARTER_PROMPTS:
        db.add(
            Prompt(
                id=_starter_id(spec.key),
                title=spec.title,
                category=spec.category.value,
                description=spec.description,
                template=spec.template,
                tags_json=serialize_tags(list(spec.tags)),
                is_favorite=spec.is_favorite,
            )
        )

    db.commit()
    return len(STARTER_PROMPTS)
