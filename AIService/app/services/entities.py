"""
S2 — Rule & Dictionary Entity Extractor for AMOUNT, CHANNEL, CARD_TYPE, TIME.
"""

import re
import unicodedata

from app.schemas.contracts import ExtractedEntity

AMOUNT_RE = re.compile(
    r"(?P<num>\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*"
    r"(?P<unit>tỷ|ty|triệu|trieu|tr|củ|cu|ngàn|nghin|nghìn|k|đồng|dong|vnđ|vnd)\b",
    flags=re.IGNORECASE | re.UNICODE,
)

CHANNEL_TERMS: list[tuple[str, str]] = [
    ("cây atm", "atm"),
    ("máy atm", "atm"),
    ("atm", "atm"),
    ("ứng dụng", "mobile_app"),
    ("app", "mobile_app"),
    ("vietqr", "vietqr"),
    ("mã qr", "qr"),
    ("qr", "qr"),
    ("napas", "napas_247"),
    ("citad", "citad"),
    ("pos", "pos"),
    ("trực tuyến", "online"),
    ("truc tuyen", "online"),
    ("online", "online"),
    ("internet banking", "internet_banking"),
    ("ví điện tử", "e_wallet"),
]

CARD_TYPE_TERMS: list[tuple[str, str]] = [
    ("thẻ tín dụng", "credit_card"),
    ("the tin dung", "credit_card"),
    ("ttd", "credit_card"),
    ("thẻ ghi nợ", "debit_card"),
    ("the ghi no", "debit_card"),
    ("thẻ visa", "visa"),
    ("visa", "visa"),
    ("mastercard", "mastercard"),
    ("thẻ atm", "atm_card"),
    ("thẻ cứng", "physical_card"),
    ("hạng vàng", "gold_card"),
    ("hang vang", "gold_card"),
    ("hạng chuẩn", "standard_card"),
    ("hang chuan", "standard_card"),
    ("platinum", "platinum_card"),
    ("bạch kim", "platinum_card"),
]

TIME_RE = re.compile(
    r"\b(\d+\s*(?:phút|giờ|tiếng|ngày\s+làm\s+việc|ngày|tháng|năm)|hôm\s+qua|hôm\s+nay|tối\s+qua|sáng\s+nay|trưa\s+nay|nãy\s+giờ|vừa\s+nãy|lúc\s+nãy|hiện\s+tại|tuần\s+trước|tháng\s+trước|năm\s+nay)\b",
    flags=re.IGNORECASE | re.UNICODE,
)


def _parse_amount(num_str: str, unit: str) -> str:
    u = unit.lower()
    if "," in num_str and "." not in num_str:
        val = float(num_str.replace(",", "."))
    elif "." in num_str and len(num_str.split(".")[-1]) == 3:
        val = float(num_str.replace(".", ""))
    else:
        val = float(num_str.replace(",", ""))

    mult = 1
    if u in ("k", "ngàn", "nghìn", "nghin"):
        mult = 1_000
    elif u in ("tr", "triệu", "trieu", "củ", "cu"):
        mult = 1_000_000
    elif u in ("tỷ", "ty"):
        mult = 1_000_000_000
    return str(int(round(val * mult)))


def extract_entities(masked_text: str) -> list[ExtractedEntity]:
    """Extract business entities from masked text without touching PII tokens."""
    entities: list[ExtractedEntity] = []
    lowered = unicodedata.normalize("NFC", masked_text).lower()

    for m in AMOUNT_RE.finditer(masked_text):
        entities.append(
            ExtractedEntity(
                type="AMOUNT",
                raw=m.group(0),
                start=m.start(),
                end=m.end(),
                value_norm=_parse_amount(m.group("num"), m.group("unit")),
            )
        )

    seen_channels: set[str] = set()
    for term, norm in CHANNEL_TERMS:
        m = re.search(rf"\b{re.escape(term)}\b", lowered)
        if m and norm not in seen_channels:
            seen_channels.add(norm)
            entities.append(
                ExtractedEntity(
                    type="CHANNEL",
                    raw=masked_text[m.start() : m.end()],
                    start=m.start(),
                    end=m.end(),
                    value_norm=norm,
                )
            )

    seen_cards: set[str] = set()
    for term, norm in CARD_TYPE_TERMS:
        m = re.search(rf"\b{re.escape(term)}\b", lowered)
        if m and norm not in seen_cards:
            seen_cards.add(norm)
            entities.append(
                ExtractedEntity(
                    type="CARD_TYPE",
                    raw=masked_text[m.start() : m.end()],
                    start=m.start(),
                    end=m.end(),
                    value_norm=norm,
                )
            )

    for m in TIME_RE.finditer(masked_text):
        entities.append(
            ExtractedEntity(
                type="TIME",
                raw=m.group(0),
                start=m.start(),
                end=m.end(),
                value_norm=m.group(0).lower(),
            )
        )

    return entities

