"""
S4-A (BM25 Baseline + Numeric Check) & S4-B (Self-Service 3-Step Guidance + Deep Links).
"""

import json
import logging
import math
import re
from collections import Counter
from pathlib import Path

from app.core.config import settings
from app.core.enums import HelpdeskIntent
from app.schemas.contracts import AnswerRequest, AnswerResponse, UsedNumber
from app.services.hard_rules import strip_accents

logger = logging.getLogger(__name__)

TOKEN_RE = re.compile(r"\w+", flags=re.UNICODE)

VI_STOPWORDS: set[str] = {
    "toi", "tôi", "minh", "mình", "em", "anh", "chi", "chị", "ban", "bạn", "cho", "hoi", "hỏi",
    "la", "là", "bao", "nhieu", "nhiêu", "co", "có", "khong", "không", "ko", "duoc", "được",
    "dc", "voi", "với", "cua", "của", "tai", "tại", "ben", "bên", "nay", "này", "vay", "vậy",
    "a", "ạ", "thi", "thì", "o", "ở", "nhe", "nhé", "giup", "giúp", "biet", "biết", "muon",
    "muốn", "xin", "ve", "về", "the", "thế", "nao", "nào", "nhung", "những", "cac", "các",
    "mot", "một", "va", "và", "hay", "hoac", "hoặc", "nh", "ngan", "ngân", "hang", "hàng",
    "vinatrust", "vtb", "hien", "hiện", "nay", "nay", "gi", "gì", "sao", "may", "mấy",
}

INTENT_ALLOWED_DOCS: dict[HelpdeskIntent, set[str]] = {
    HelpdeskIntent.FEE_INQUIRY: {"KB_01_TRANSFER_FEE", "KB_02_ACCOUNT_MAINTENANCE_FEE"},
    HelpdeskIntent.CARD_ISSUANCE_INFO: {"KB_05_CARD_FEES_ISSUANCE"},
    HelpdeskIntent.DISPUTE_POLICY_INFO: {"KB_03_DISPUTE_SLA"},
    HelpdeskIntent.TRANSFER_LIMIT_INFO: {"KB_04_TRANSFER_LIMITS"},
    HelpdeskIntent.INTEREST_RATE_INQUIRY: {"KB_06_SAVINGS_INTEREST"},
    HelpdeskIntent.LOAN_PRODUCT_INFO: {"KB_07_LOAN_PRODUCTS"},
}
UNIT_NUM_RE = re.compile(
    r"(?P<num>\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s*"
    r"(?P<unit>%|đồng|vnđ|vnd|triệu|tỷ|ngàn|nghìn|ngày\s+làm\s+việc|ngày|tháng|năm|giờ|phút|giây|bước|lần|ký\s+tự)",
    flags=re.IGNORECASE | re.UNICODE,
)

RANGE_NUM_RE = re.compile(
    r"\btừ\s+(?P<num1>\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s+(?:đến|tới|-)\s+"
    r"(?P<num2>\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s*"
    r"(?P<unit>%|đồng|vnđ|vnd|triệu|tỷ|ngàn|nghìn|ngày\s+làm\s+việc|ngày|tháng|năm|giờ|phút|giây|bước|lần|ký\s+tự)",
    flags=re.IGNORECASE | re.UNICODE,
)

UNIT_ALIASES: dict[str, str] = {
    "%": "percent",
    "đồng": "vnd",
    "vnđ": "vnd",
    "vnd": "vnd",
    "triệu": "million_vnd",
    "tỷ": "billion_vnd",
    "ngàn": "thousand_vnd",
    "nghìn": "thousand_vnd",
    "ngày làm việc": "business_day",
    "ngày": "day",
    "tháng": "month",
    "năm": "year",
    "giờ": "hour",
    "phút": "minute",
    "giây": "second",
    "bước": "step",
    "lần": "time",
    "ký tự": "char",
}

SELF_SERVICE_GUIDE: dict[HelpdeskIntent, dict] = {
    HelpdeskIntent.SELF_CHECK_BALANCE_STMT: {
        "doc_id": "KB_08_SELF_CHECK_BALANCE",
        "screen": "TransactionHistoryScreen",
        "steps": [
            "Bước 1: Mở ứng dụng VinaTrust và chọn mục Tài khoản / Lịch sử giao dịch.",
            "Bước 2: Chọn tài khoản thanh toán cần kiểm tra số dư hoặc sao kê.",
            "Bước 3: Lọc khoảng thời gian (tối đa 12 tháng gần nhất) để xem chi tiết hoặc tải file.",
        ],
    },
    HelpdeskIntent.SELF_LOCK_UNLOCK_CARD: {
        "doc_id": "KB_09_SELF_LOCK_CARD",
        "screen": "CardManagementScreen",
        "steps": [
            "Bước 1: Vào mục Quản lý thẻ trên ứng dụng VinaTrust.",
            "Bước 2: Chọn thẻ cần thao tác và gạt công tắc Tạm khóa thẻ / Mở khóa thẻ.",
            "Bước 3: Xác thực bằng Smart OTP hoặc sinh trắc học để hoàn tất (miễn phí 0 đồng).",
        ],
    },
    HelpdeskIntent.SELF_RESET_PIN_PASS: {
        "doc_id": "KB_10_SELF_RESET_PIN_PASS",
        "screen": "SecurityView",
        "steps": [
            "Bước 1: Mở mục Cài đặt > Bảo mật & Mật khẩu (hoặc chọn Quên mật khẩu tại màn hình đăng nhập).",
            "Bước 2: Xác thực danh tính qua OTP SMS và khuôn mặt/CCCD nếu hệ thống yêu cầu.",
            "Bước 3: Thiết lập mật khẩu hoặc mã PIN mới (6 chữ số cho PIN, 8–20 ký tự cho mật khẩu).",
        ],
    },
    HelpdeskIntent.SELF_CHANGE_LIMIT: {
        "doc_id": "KB_11_SELF_CHANGE_LIMIT",
        "screen": "CardManagementScreen",
        "steps": [
            "Bước 1: Vào mục Quản lý thẻ hoặc Cài đặt hạn mức giao dịch trên ứng dụng.",
            "Bước 2: Chọn hạn mức mỗi lần / mỗi ngày mong muốn (trong khung tối đa theo gói tài khoản).",
            "Bước 3: Xác nhận bằng Smart OTP để áp dụng ngay lập tức.",
        ],
    },
    HelpdeskIntent.SELF_UPDATE_KYC: {
        "doc_id": "KB_12_SELF_UPDATE_KYC",
        "screen": "IdentityInfoView",
        "steps": [
            "Bước 1: Vào Cài đặt > Thông tin định danh (KYC / Sinh trắc học).",
            "Bước 2: Chuẩn bị CCCD gắn chip còn hiệu lực, chụp 2 mặt và quét NFC mặt sau thẻ.",
            "Bước 3: Thực hiện xác thực khuôn mặt theo hướng dẫn trên màn hình để cập nhật.",
        ],
    },
}


def _tokenize_bm25(text: str) -> list[str]:
    lowered = text.lower()
    plain = strip_accents(text)
    return TOKEN_RE.findall(lowered) + TOKEN_RE.findall(plain)


def _normalize_num_unit(raw_num_str: str, raw_unit_str: str) -> tuple[str, str]:
    raw_num = raw_num_str.replace(".", "").replace(",", ".")
    val = float(raw_num)
    raw_unit = re.sub(r"\s+", " ", raw_unit_str.strip().lower())
    unit = UNIT_ALIASES.get(raw_unit, raw_unit)
    if unit == "million_vnd":
        val *= 1_000_000
        unit = "vnd"
    elif unit == "billion_vnd":
        val *= 1_000_000_000
        unit = "vnd"
    elif unit == "thousand_vnd":
        val *= 1_000
        unit = "vnd"
    val_str = str(int(val)) if val.is_integer() else str(val)
    return val_str, unit


def _extract_used_numbers(text: str) -> list[UsedNumber]:
    results: list[UsedNumber] = []
    seen: set[tuple[str, str]] = set()
    for m in RANGE_NUM_RE.finditer(text):
        val_str, unit = _normalize_num_unit(m.group("num1"), m.group("unit"))
        key = (val_str, unit)
        if key not in seen:
            seen.add(key)
            results.append(UsedNumber(raw=f"{m.group('num1')} {m.group('unit').strip()}", value=val_str, unit=unit))
    for m in UNIT_NUM_RE.finditer(text):
        val_str, unit = _normalize_num_unit(m.group("num"), m.group("unit"))
        results.append(UsedNumber(raw=m.group(0).strip(), value=val_str, unit=unit))
    return results


class Bm25KnowledgeIndex:
    """In-memory BM25 index over kb_enriched.json sections (40 sections)."""

    def __init__(self, k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.sections: list[dict] = []
        self.doc_lookup: dict[str, dict] = {}
        self.tf: list[Counter[str]] = []
        self.df: Counter[str] = Counter()
        self.avg_len: float = 1.0
        self.reload()

    def reload(self, documents: list[dict] | None = None) -> int:
        if documents is None:
            enriched_path = settings.data_dir / "processed" / "kb_enriched.json"
            raw_path = settings.data_dir / settings.kb_file
            path = enriched_path if enriched_path.exists() else raw_path
            with open(path, encoding="utf-8") as f:
                documents = json.load(f)

        self.sections = []
        self.doc_lookup = {}
        self.tf = []
        self.df = Counter()

        for doc in documents:
            doc_copy = dict(doc)
            if not doc_copy.get("key_numbers_with_units"):
                extracted = _extract_used_numbers(f"{doc_copy.get('title', '')} {doc_copy.get('content', '')}")
                doc_copy["key_numbers_with_units"] = [
                    {"raw": u.raw, "value": u.value, "unit": u.unit} for u in extracted
                ]
            self.doc_lookup[doc_copy["doc_id"]] = doc_copy
            secs = doc_copy.get("sections") or [
                {
                    "section_id": f"{doc_copy['doc_id']}#S1",
                    "doc_id": doc_copy["doc_id"],
                    "title": doc_copy["title"],
                    "action_group": doc_copy["action_group"],
                    "text": doc_copy["content"],
                    "key_numbers_with_units": doc_copy.get("key_numbers_with_units", []),
                }
            ]
            for sec in secs:
                self.sections.append(sec)
                tokens = _tokenize_bm25(f"{sec['title']} {sec['text']}")
                counts = Counter(tokens)
                self.tf.append(counts)
                for tok in counts:
                    self.df[tok] += 1

        total_len = sum(sum(c.values()) for c in self.tf)
        self.avg_len = (total_len / len(self.tf)) if self.tf else 1.0
        return len(self.doc_lookup)

    def rank_all(self, query: str) -> list[tuple[int, float]]:
        """Return (section_index, bm25_score) sorted descending across all sections."""
        q_tokens = _tokenize_bm25(query)
        n_docs = len(self.sections)
        scored: list[tuple[int, float]] = []
        for idx in range(n_docs):
            doc_len = sum(self.tf[idx].values()) or 1
            score = 0.0
            for tok in q_tokens:
                if tok not in self.tf[idx]:
                    continue
                df = self.df[tok]
                idf = math.log(1.0 + (n_docs - df + 0.5) / (df + 0.5))
                freq = self.tf[idx][tok]
                denom = freq + self.k1 * (1.0 - self.b + self.b * (doc_len / self.avg_len))
                score += idf * (freq * (self.k1 + 1.0)) / denom
            scored.append((idx, score))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored

    def search(self, query: str, action_group: str | None = None, top_k: int = 3) -> list[tuple[dict, float]]:
        q_tokens = _tokenize_bm25(query)
        n_docs = len(self.sections)
        scored: list[tuple[dict, float]] = []

        for idx, sec in enumerate(self.sections):
            if action_group and sec["action_group"] != action_group:
                continue
            doc_len = sum(self.tf[idx].values()) or 1
            score = 0.0
            for tok in q_tokens:
                if tok not in self.tf[idx]:
                    continue
                df = self.df[tok]
                idf = math.log(1.0 + (n_docs - df + 0.5) / (df + 0.5))
                freq = self.tf[idx][tok]
                denom = freq + self.k1 * (1.0 - self.b + self.b * (doc_len / self.avg_len))
                score += idf * (freq * (self.k1 + 1.0)) / denom
            scored.append((sec, score))

        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]


class AnswerService:
    """S4-A (Hybrid RAG or BM25 fallback + Numeric Check) and S4-B (3-step self-service)."""

    def __init__(self, backend: str | None = None, hybrid_dir: Path | None = None) -> None:
        self.kb_index = Bm25KnowledgeIndex()
        self.requested_backend = (backend or settings.rag_backend).lower()
        self.hybrid_dir = hybrid_dir or settings.hybrid_rag_artifact_dir
        self.hybrid_retriever = None
        self.active_backend = "bm25"

        if self.requested_backend in ("auto", "hybrid"):
            self._try_load_hybrid()

    def _try_load_hybrid(self) -> None:
        try:
            from app.services.hybrid_rag import HybridRagRetriever

            self.hybrid_retriever = HybridRagRetriever(
                artifact_dir=self.hybrid_dir,
                device=settings.device,
            )
            self.active_backend = "hybrid_rerank"
        except Exception as exc:
            logger.warning(
                "Hybrid RAG unavailable (%s); falling back to BM25.",
                exc,
            )
            self.hybrid_retriever = None
            self.active_backend = "bm25"

    def reindex(self, documents: list[dict] | None = None) -> int:
        count = self.kb_index.reload(documents)
        if self.hybrid_retriever is not None:
            self.hybrid_retriever.reindex_sections(self.kb_index.sections)
        return count

    def _verify_numbers(self, used_numbers: list[UsedNumber], doc_ids: list[str]) -> bool:
        allowed: set[tuple[str, str]] = set()
        for doc_id in doc_ids:
            doc = self.kb_index.doc_lookup.get(doc_id)
            if not doc:
                continue
            for kn in doc.get("key_numbers_with_units", []):
                val = str(kn["value"])
                allowed.add((val, kn["unit"]))
        if not allowed:
            return True
        for un in used_numbers:
            if un.unit and (un.value, un.unit) not in allowed:
                return False
        return True

    def process(self, req: AnswerRequest) -> AnswerResponse:
        if req.action_group == "B":
            guide = SELF_SERVICE_GUIDE.get(
                req.intent,
                SELF_SERVICE_GUIDE[HelpdeskIntent.SELF_CHECK_BALANCE_STMT],
            )
            steps = guide["steps"]
            answer = (
                "Để bảo mật thông tin tài khoản cá nhân, trợ lý AI không truy cập trực tiếp số dư hoặc dữ liệu riêng tư của Quý khách. "
                "Quý khách có thể tự thực hiện nhanh trên ứng dụng VinaTrust theo 3 bước sau:\n"
                + "\n".join(steps)
            )
            return AnswerResponse(
                session_id=req.session_id,
                answer=answer,
                citations=[guide["doc_id"]],
                used_numbers=[],
                fact_check_passed=True,
                fallback_to_c=False,
                self_service_steps=steps,
                deep_link_screen=guide["screen"],
            )

        if req.intent == HelpdeskIntent.OUT_OF_DOMAIN:
            return AnswerResponse(
                session_id=req.session_id,
                answer="Thông tin Quý khách hỏi nằm ngoài tài liệu quy chuẩn tự động. Yêu cầu đang được chuyển đến chuyên viên hỗ trợ.",
                citations=[],
                used_numbers=[],
                fact_check_passed=True,
                fallback_to_c=True,
                fallback_reason="OUT_OF_DOMAIN_INTENT",
            )

        # Group A: Hybrid RAG (if active) or BM25 retrieval over action_group == 'A' sections
        rerank_score: float | None = None
        if self.hybrid_retriever is not None:
            try:
                hybrid_hits = self.hybrid_retriever.search(
                    req.masked_text, self.kb_index, action_group="A", top_k=2
                )
                if not hybrid_hits:
                    return AnswerResponse(
                        session_id=req.session_id,
                        answer="Thông tin Quý khách hỏi nằm ngoài tài liệu quy chuẩn tự động. Yêu cầu đang được chuyển đến chuyên viên hỗ trợ.",
                        citations=[],
                        used_numbers=[],
                        fact_check_passed=True,
                        fallback_to_c=True,
                        fallback_reason="NO_KB_MATCH",
                    )
                top_sec, rerank_score, top_score = hybrid_hits[0]
            except Exception as exc:
                logger.warning("Hybrid RAG search failed (%s); falling back to BM25.", exc)
                hits = self.kb_index.search(req.masked_text, action_group="A", top_k=2)
                if not hits:
                    return AnswerResponse(
                        session_id=req.session_id,
                        answer="Thông tin Quý khách hỏi nằm ngoài tài liệu quy chuẩn tự động. Yêu cầu đang được chuyển đến chuyên viên hỗ trợ.",
                        citations=[],
                        used_numbers=[],
                        fact_check_passed=True,
                        fallback_to_c=True,
                        fallback_reason="NO_KB_MATCH",
                    )
                top_sec, top_score = hits[0]
        else:
            hits = self.kb_index.search(req.masked_text, action_group="A", top_k=2)
            if not hits:
                return AnswerResponse(
                    session_id=req.session_id,
                    answer="Thông tin Quý khách hỏi nằm ngoài tài liệu quy chuẩn tự động. Yêu cầu đang được chuyển đến chuyên viên hỗ trợ.",
                    citations=[],
                    used_numbers=[],
                    fact_check_passed=True,
                    fallback_to_c=True,
                    fallback_reason="NO_KB_MATCH",
                )
            top_sec, top_score = hits[0]

        doc_id = top_sec["doc_id"]

        # Relative query content-word coverage + intent-to-doc consistency gate
        q_content = [
            t for t in TOKEN_RE.findall(strip_accents(req.masked_text))
            if len(t) >= 2 and t not in VI_STOPWORDS
        ]
        sec_tokens = set(_tokenize_bm25(f"{top_sec['title']} {top_sec['text']}"))
        kb_all_tokens = set()
        for sec in self.kb_index.sections:
            kb_all_tokens.update(_tokenize_bm25(f"{sec['title']} {sec['text']}"))

        coverage = (sum(1 for t in q_content if t in sec_tokens) / len(q_content)) if q_content else 0.0
        # Distinctive query terms that do not exist anywhere in the entire KB
        oov_kb_terms = [t for t in q_content if len(t) >= 3 and t not in kb_all_tokens]
        allowed_docs = INTENT_ALLOWED_DOCS.get(req.intent, set())
        domain_match = (not allowed_docs) or (doc_id in allowed_docs)

        # Combine reranker threshold with BM25 lexical safety gate to prevent false-rejecting valid Group A
        rerank_rejected = False
        if rerank_score is not None and self.hybrid_retriever is not None:
            below_thresh = rerank_score < self.hybrid_retriever.rerank_rejection_threshold
            strong_lexical_match = domain_match and coverage >= 0.45 and len(oov_kb_terms) <= 1 and top_score >= 6.0
            rerank_rejected = below_thresh and not strong_lexical_match

        if (
            rerank_rejected
            or top_score < 3.0
            or coverage < 0.45
            or len(oov_kb_terms) >= 2
            or (not domain_match and top_score < 6.0)
        ):
            return AnswerResponse(
                session_id=req.session_id,
                answer="Thông tin Quý khách hỏi hiện chưa có trong tài liệu công khai quy chuẩn. Yêu cầu đang được chuyển đến chuyên viên hỗ trợ.",
                citations=[],
                used_numbers=[],
                fact_check_passed=True,
                fallback_to_c=True,
                fallback_reason="NO_KB_SUPPORT",
            )
        answer = f"Theo quy định hiện hành của VinaTrust Bank [{doc_id}]:\n{top_sec['text']}"
        used_numbers = _extract_used_numbers(answer)
        fact_ok = self._verify_numbers(used_numbers, [doc_id])

        if not fact_ok:
            return AnswerResponse(
                session_id=req.session_id,
                answer="Hệ thống hậu kiểm số liệu phát hiện sai lệch, yêu cầu được chuyển đến chuyên viên để kiểm tra chính xác.",
                citations=[doc_id],
                used_numbers=used_numbers,
                fact_check_passed=False,
                fallback_to_c=True,
                fallback_reason="NUMERIC_FACT_CHECK_FAILED",
            )

        return AnswerResponse(
            session_id=req.session_id,
            answer=answer,
            citations=[doc_id],
            used_numbers=used_numbers,
            fact_check_passed=True,
            fallback_to_c=False,
        )

