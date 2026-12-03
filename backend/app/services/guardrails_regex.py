import logging
import re
from dataclasses import dataclass, field

logger = logging.getLogger(__name__)


@dataclass
class ScanResult:
    blocked: bool
    block_reason: str | None
    redacted_text: str
    findings: list[str]


@dataclass
class ScanOutputResult:
    cleaned: str
    findings: list[str] = field(default_factory=list)


# --- patterns ---

_CC_PATTERN = re.compile(r"\b(?:\d[ \-]?){12,18}\d\b")
_SSN_PATTERN = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
_API_KEY_PATTERN = re.compile(
    r"\b(?:sk-|gsk_|tvly-|AKIA|ghp_|xox[baprs]-|m0-)[\w\-]+"
)
_EMAIL_PATTERN = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
_PHONE_PATTERN = re.compile(
    r"(\+?1[\s\-.]?)?\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]?\d{4}"
)


def _luhn_valid(card_str: str) -> bool:
    digits = [int(c) for c in card_str if c.isdigit()]
    if len(digits) < 13 or len(digits) > 19:
        return False
    total = 0
    for i, digit in enumerate(reversed(digits)):
        if i % 2 == 1:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0


def scan_input(text: str) -> ScanResult:
    findings: list[str] = []
    redacted = text

    # --- blocking checks (run before redaction) ---

    for match in _CC_PATTERN.finditer(text):
        raw = match.group()
        if _luhn_valid(raw):
            logger.warning(
                "input_block",
                extra={"event_type": "input_block", "finding_types": ["credit_card"]},
            )
            return ScanResult(
                blocked=True,
                block_reason="Please don't include credit card numbers in your query.",
                redacted_text=text,
                findings=["credit_card"],
            )

    if _SSN_PATTERN.search(text):
        logger.warning(
            "input_block",
            extra={"event_type": "input_block", "finding_types": ["ssn"]},
        )
        return ScanResult(
            blocked=True,
            block_reason="Please don't include social security numbers.",
            redacted_text=text,
            findings=["ssn"],
        )

    if _API_KEY_PATTERN.search(text):
        logger.warning(
            "input_block",
            extra={"event_type": "input_block", "finding_types": ["api_key"]},
        )
        return ScanResult(
            blocked=True,
            block_reason="Please remove the API key before searching.",
            redacted_text=text,
            findings=["api_key"],
        )

    # --- redaction (soft categories) ---

    if _EMAIL_PATTERN.search(redacted):
        redacted = _EMAIL_PATTERN.sub("[EMAIL]", redacted)
        findings.append("email")
        logger.info(
            "input_redact",
            extra={"event_type": "input_redact", "finding_types": ["email"]},
        )

    if _PHONE_PATTERN.search(redacted):
        redacted = _PHONE_PATTERN.sub("[PHONE]", redacted)
        findings.append("phone")
        logger.info(
            "input_redact",
            extra={"event_type": "input_redact", "finding_types": ["phone"]},
        )

    return ScanResult(
        blocked=False,
        block_reason=None,
        redacted_text=redacted,
        findings=findings,
    )


def scan_output(text: str) -> ScanOutputResult:
    findings: list[str] = []
    cleaned = text

    # Redact Luhn-valid card numbers
    def _replace_cc(match: re.Match) -> str:
        if _luhn_valid(match.group()):
            findings.append("credit_card")
            return "[REDACTED-CC]"
        return match.group()

    cleaned = _CC_PATTERN.sub(_replace_cc, cleaned)

    if _SSN_PATTERN.search(cleaned):
        cleaned = _SSN_PATTERN.sub("[REDACTED-SSN]", cleaned)
        findings.append("ssn")

    if _API_KEY_PATTERN.search(cleaned):
        cleaned = _API_KEY_PATTERN.sub("[REDACTED-KEY]", cleaned)
        findings.append("api_key")

    if _EMAIL_PATTERN.search(cleaned):
        cleaned = _EMAIL_PATTERN.sub("[EMAIL]", cleaned)
        findings.append("email")

    if findings:
        logger.warning(
            "output_redact",
            extra={"event_type": "output_redact", "finding_types": findings},
        )

    return ScanOutputResult(cleaned=cleaned, findings=findings)
