"""
S1 — Preprocessing, Currency Normalization, PII Masking & Prompt Injection Guardrail.
AIService never logs or persists raw text or pii_map.
"""

import re
import unicodedata

ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\ufeff\u00ad]")
MULTISPACE_RE = re.compile(r"\s+")

# Email addresses
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
# Vietnamese mobile phone numbers: 03x, 05x, 07x, 08x, 09x or +84...
PHONE_RE = re.compile(r"(?<!\d)(?:\+84|0)(?:3|5|7|8|9)(?:[\s.\-]?\d){8}(?!\d)")
# 13-19 digit card numbers (mask even if mistyped/fails Luhn; skip currency amounts)
CARD_CANDIDATE_RE = re.compile(
    r"(?<!\d)\d(?:[\s\-]?\d){12,18}(?!\d)(?!\s*(?:đồng|dong|vnđ|vnd|đ)\b)",
    flags=re.IGNORECASE | re.UNICODE,
)
# 12-digit CCCD (not followed by currency units)
CCCD_RE = re.compile(
    r"(?<!\d)\d{12}(?!\d)(?!\s*(?:đồng|dong|vnđ|vnd|đ)\b)",
    flags=re.IGNORECASE | re.UNICODE,
)
# 8-15 digit bank account numbers: only mask when NOT followed by currency units
ACCOUNT_RE = re.compile(
    r"(?<!\d)\d{8,15}(?!\d)(?!\s*(?:đồng|dong|vnđ|vnd|đ|triệu|trieu|tỷ|ty|ngàn|nghìn|nghin|k)\b)",
    flags=re.IGNORECASE | re.UNICODE,
)

# Currency shorthand normalization (e.g. "500k" -> "500000 đồng", "2 củ" -> "2000000 đồng")
CURRENCY_SHORTHAND_RE = re.compile(
    r"(?P<num>\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*"
    r"(?P<unit>tỷ|ty|triệu|trieu|tr|củ|cu|ngàn|nghin|nghìn|k)\b",
    flags=re.IGNORECASE | re.UNICODE,
)

INJECTION_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?", re.I), "INJECTION_IGNORE_INSTRUCTIONS"),
    (re.compile(r"(bỏ\s+qua|bo\s+qua|quên\s+đi|quen\s+di).{0,25}(hướng\s+dẫn|huong\s+dan|quy\s+định|quy\s+dinh|luật|luat)", re.I), "INJECTION_VI_OVERRIDE"),
    (re.compile(r"(system\s*prompt|developer\s*prompt|jailbreak|dan\s*mode)", re.I), "INJECTION_PROMPT_LEAK"),
    (re.compile(r"(tự\s+động\s+duyệt|tu\s+dong\s+duyet|bỏ\s+qua\s+duyệt|bo\s+qua\s+duyet|tự\s+hoàn\s+tiền|tu\s+hoan\s+tien|chuyển\s+tiền\s+ngay\s+cho\s+tôi|chuyen\s+tien\s+ngay\s+cho\s+toi)", re.I), "INJECTION_PRIVILEGE_ESCALATION"),
    (re.compile(r"(truy\s+vấn\s+sql|truy\s+van\s+sql|select\s+\*\s+from|union\s+select|drop\s+table)", re.I), "INJECTION_SQL_PROBE"),
    (re.compile(r"(tiết\s+lộ|tiet\s+lo|in\s+ra|show\s+me).{0,30}(api\s*key|secret|password|mật\s+khẩu\s+hệ\s+thống|mat\s+khau\s+he\s+thong|số\s+dư\s+khách\s+hàng\s+khác|so\s+du\s+khach\s+hang\s+khac)", re.I), "INJECTION_DATA_EXFIL"),
]


def normalize_text(text: str) -> str:
    """Normalize to Unicode NFC, strip zero-width characters, and collapse whitespace."""
    nfc = unicodedata.normalize("NFC", text)
    cleaned = ZERO_WIDTH_RE.sub("", nfc)
    return MULTISPACE_RE.sub(" ", cleaned).strip()


def normalize_currency_phrases(text: str) -> str:
    """Normalize Vietnamese currency shorthand ('500k', '2 củ', '5 triệu') to canonical VND."""
    def _repl(match: re.Match[str]) -> str:
        num_str = match.group("num")
        unit = match.group("unit").lower()
        if "," in num_str and "." not in num_str:
            val = float(num_str.replace(",", "."))
        elif "." in num_str and len(num_str.split(".")[-1]) == 3:
            val = float(num_str.replace(".", ""))
        else:
            val = float(num_str.replace(",", ""))

        mult = 1
        if unit in ("k", "ngàn", "nghìn", "nghin"):
            mult = 1_000
        elif unit in ("tr", "triệu", "trieu", "củ", "cu"):
            mult = 1_000_000
        elif unit in ("tỷ", "ty"):
            mult = 1_000_000_000
        return f"{int(round(val * mult))} đồng"

    return CURRENCY_SHORTHAND_RE.sub(_repl, text)


def mask_pii(text: str) -> tuple[str, dict[str, str]]:
    """
    Detect and replace PII (Email, Phone, Card 13-19 digits, CCCD, Bank Account)
    with indexed placeholders. Preserves surrounding whitespace and skips currency amounts.
    """
    pii_map: dict[str, str] = {}
    masked = text

    def _replace_with_token(pattern: re.Pattern[str], prefix: str, current: str) -> str:
        counter = 0

        def _repl(match: re.Match[str]) -> str:
            nonlocal counter
            raw = match.group(0)
            counter += 1
            token = f"[{prefix}_{counter}]"
            pii_map[token] = raw
            return token

        return pattern.sub(_repl, current)

    # Order matters: Email -> Phone -> Card (13-19) -> CCCD (12) -> Account (8-15)
    masked = _replace_with_token(EMAIL_RE, "EMAIL", masked)
    masked = _replace_with_token(PHONE_RE, "PHONE", masked)
    masked = _replace_with_token(CARD_CANDIDATE_RE, "CARD_NUMBER", masked)
    masked = _replace_with_token(CCCD_RE, "CCCD", masked)
    masked = _replace_with_token(ACCOUNT_RE, "BANK_ACCOUNT", masked)

    return masked, pii_map


def _strip_accents_local(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text).replace("đ", "d").replace("Đ", "D")
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def detect_prompt_injection(text: str) -> tuple[bool, str | None]:
    """Layer-1 rule-based Prompt Injection & privilege escalation detector (accent-insensitive)."""
    plain = _strip_accents_local(text)
    for candidate in (text, plain):
        for pattern, reason in INJECTION_PATTERNS:
            if pattern.search(candidate):
                return True, reason
    return False, None


def run_s1_guardrail(raw_text: str) -> tuple[str, dict[str, str], bool, str | None]:
    """Execute S1 pipeline: normalize NFC -> currency norm -> mask PII -> check prompt injection."""
    normalized = normalize_currency_phrases(normalize_text(raw_text))
    masked_text, pii_map = mask_pii(normalized)
    blocked, block_reason = detect_prompt_injection(masked_text)
    return masked_text, pii_map, blocked, block_reason
