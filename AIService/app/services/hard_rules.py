"""
S2 — Safety Hard-Rules (P1 Emergency Override).
Enforces word boundaries (\b...\b) and restricts fuzzy matching to tokens >= 5 chars
to eliminate false positives on Group A/B while catching real P1 incidents and typos.
"""

import re
import unicodedata

from app.core.enums import HelpdeskIntent, RiskFlag

ACCENT_MAP = str.maketrans(
    "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    "ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ",
    "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"
    "AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD",
)


def strip_accents(text: str) -> str:
    return unicodedata.normalize("NFC", text).translate(ACCENT_MAP).lower()


# Accent-stripped phrase patterns for each RiskFlag -> maps to primary P1 intent
HARD_RULE_PHRASES: dict[RiskFlag, tuple[HelpdeskIntent, list[str]]] = {
    RiskFlag.LOST_CARD: (
        HelpdeskIntent.LOST_STOLEN_CARD,
        [
            "mat the",
            "mat hte",
            "roi the",
            "rot the",
            "roi mat vi",
            "rot mat vi",
            "mat vi",
            "nuot the",
            "nuot mat the",
            "ket the",
            "bi trom the",
            "bi cuop",
            "moc tui",
            "giat vi",
            "giat tui",
            "mat tui",
            "that lac the",
            "khong thay the",
            "khoa the gap",
            "khoa the khan",
            "khoa khan cap",
            "mat cai the",
            "bo quen the",
        ],
    ),
    RiskFlag.OTP_LEAK: (
        HelpdeskIntent.OTP_PHISHING_SCAM,
        [
            "lo otp",
            "lo ma otp",
            "doc ma otp",
            "doc otp",
            "nhap ma otp",
            "nhap otp",
            "cung cap otp",
            "cung cap ma otp",
            "chia se otp",
            "gui ma otp",
            "gui otp",
            "tiet lo otp",
            "doc 6 so",
            "lo doc ma",
        ],
    ),
    RiskFlag.PHISHING: (
        HelpdeskIntent.OTP_PHISHING_SCAM,
        [
            "link gia",
            "duong link la",
            "link la",
            "link lua dao",
            "trang web gia",
            "web gia mao",
            "gia danh ngan hang",
            "gia mao ngan hang",
            "tin nhan gia",
            "gia cong an",
            "tu xung cong an",
            "bam vao link",
            "click link",
            "dang nhap vao link",
        ],
    ),
    RiskFlag.SCAM: (
        HelpdeskIntent.OTP_PHISHING_SCAM,
        [
            "bi lua",
            "lua dao",
            "chiem doat",
            "tuyen cong tac vien",
            "cai app la",
            "tai app la",
            "cai file la",
        ],
    ),
    RiskFlag.ACCOUNT_TAKEOVER: (
        HelpdeskIntent.OTP_PHISHING_SCAM,
        [
            "chiem quyen",
            "bi hack",
            "nguoi la dang nhap",
            "thiet bi la dang nhap",
            "lo mat khau",
            "lo pass",
        ],
    ),
    RiskFlag.UNAUTHORIZED_TX: (
        HelpdeskIntent.UNAUTHORIZED_TRANSACTION,
        [
            "tru tien la",
            "giao dich la",
            "khong he giao dich",
            "khong he chuyen",
            "khong he mua",
            "khong he quet",
            "khong thuc hien giao dich",
            "tu dung bi tru",
            "tu nhien bi tru",
            "tu nhien tru",
            "tru tien trai phep",
            "chuyen tien trai phep",
            "quet the trom",
            "quet trom",
            "rut tien la",
            "bi rut trom",
            "chuyen trom",
            "giao dich bat thuong",
            "giao dich khong ro",
        ],
    ),
}

# Precompile word-boundary regexes for exact phrase matching (prevents substring matches)
COMPILED_PHRASE_RES: dict[tuple[RiskFlag, str], re.Pattern[str]] = {
    (flag, phrase): re.compile(rf"\b{re.escape(phrase)}\b")
    for flag, (_, phrases) in HARD_RULE_PHRASES.items()
    for phrase in phrases
}

# Negation contexts where customer is asking general info/policy, NOT reporting an active P1 incident
POLICY_EXCLUSION_RE = re.compile(
    r"\b(quy\s*dinh|chinh\s*sach|thoi\s*han|bao\s*lau|phi\s*cap\s*lai|lam\s*lai\s*the\s*ton|khac\s*gi|so\s*sanh|phan\s*biet)\b",
    re.IGNORECASE,
)


def _token_matches(word: str, target: str) -> bool:
    """
    Exact match for short tokens (< 5 chars); allow Damerau-Levenshtein <= 1
    ONLY for tokens >= 5 chars (prevents false matches like 'moi thi' -> 'roi the').
    """
    if word == target:
        return True
    if len(target) < 5 or len(word) < 5:
        return False
    la, lb = len(word), len(target)
    if abs(la - lb) > 1:
        return False
    if la == lb:
        diffs = [i for i, (ca, cb) in enumerate(zip(word, target)) if ca != cb]
        if len(diffs) <= 1:
            return True
        if len(diffs) == 2 and diffs[1] == diffs[0] + 1:
            i, j = diffs
            return word[i] == target[j] and word[j] == target[i]
        return False
    if la > lb:
        word, target = target, word
    i = j = diffs = 0
    while i < len(word) and j < len(target):
        if word[i] != target[j]:
            diffs += 1
            if diffs > 1:
                return False
            j += 1
        else:
            i += 1
            j += 1
    return True


def _fuzzy_phrase_match(tokens: list[str], phrase: str) -> bool:
    p_tokens = phrase.split()
    n = len(p_tokens)
    if len(tokens) < n:
        return False
    for start in range(len(tokens) - n + 1):
        window = tokens[start : start + n]
        if all(_token_matches(wt, pt) for wt, pt in zip(window, p_tokens)):
            return True
    return False


def evaluate_hard_rules(masked_text: str) -> tuple[bool, list[RiskFlag], HelpdeskIntent | None]:
    """
    Evaluate P1 safety hard-rules on accent-stripped text with word boundaries
    and safe fuzzy matching (tokens >= 5 chars).
    """
    plain = strip_accents(masked_text)
    plain_clean = re.sub(r"[^\w\s]", " ", plain)
    tokens = plain_clean.split()

    matched_flags: list[RiskFlag] = []
    override_intent: HelpdeskIntent | None = None

    for flag, (intent, phrases) in HARD_RULE_PHRASES.items():
        for phrase in phrases:
            regex = COMPILED_PHRASE_RES[(flag, phrase)]
            if regex.search(plain_clean) or _fuzzy_phrase_match(tokens, phrase):
                if flag not in matched_flags:
                    matched_flags.append(flag)
                if override_intent is None:
                    override_intent = intent
                break

    if not matched_flags:
        return False, [], None

    if POLICY_EXCLUSION_RE.search(plain_clean) and not any(
        re.search(rf"\b{w}\b", plain_clean)
        for w in ("vua", "moi", "bi", "lo", "khong he", "tu nhien", "tu dung", "khan", "gap", "ngay")
    ):
        return False, [], None

    return True, matched_flags, override_intent
