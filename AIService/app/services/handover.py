"""
S5 — Group C Handover Package Builder:
  - TriageCard summary
  - Top-3 similar historical tickets (TF-IDF cosine over masked text + intent/team boost)
  - Team-specific draft reply with [AGENT_VERIFIED: ...] placeholder
"""

import json
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import settings
from app.core.enums import HelpdeskIntent, SupportTeam, TicketPriority
from app.schemas.contracts import (
    HandoverRequest,
    HandoverResponse,
    SimilarTicketItem,
    TriageCard,
)
from app.services.hard_rules import strip_accents

TEAM_DRAFT_TEMPLATES: dict[SupportTeam, str] = {
    SupportTeam.EMERGENCY_FRAUD: (
        "Kính chào Quý khách, VinaTrust Bank đã tiếp nhận báo cáo sự cố khẩn cấp của Quý khách. "
        "Chuyên viên đã kiểm tra trạng thái tài khoản/thẻ trên hệ thống [AGENT_VERIFIED: mã_xử_lý_khẩn_cấp] "
        "và thực hiện biện pháp phong tỏa bảo vệ an toàn. Quý khách vui lòng không cung cấp mã OTP cho bất kỳ ai."
    ),
    SupportTeam.TRANSFER_DISPUTE_247: (
        "Kính chào Quý khách, VinaTrust Bank đã tiếp nhận yêu cầu tra soát giao dịch chuyển tiền. "
        "Qua kiểm tra hệ thống [AGENT_VERIFIED: mã_tra_soát_napas], giao dịch đang được xử lý theo quy định "
        "với thời hạn phản hồi sơ bộ trong vòng 04 ngày làm việc."
    ),
    SupportTeam.CARD_POS: (
        "Kính chào Quý khách, yêu cầu tra soát giao dịch thẻ/POS của Quý khách đã được ghi nhận "
        "[AGENT_VERIFIED: mã_tra_soát_thẻ]. Bộ phận Nghiệp vụ Thẻ sẽ phối hợp đối soát và phản hồi Quý khách theo quy định."
    ),
    SupportTeam.PAYMENT_ACCOUNT: (
        "Kính chào Quý khách, bộ phận Tài khoản Thanh toán đã tiếp nhận yêu cầu kiểm tra biến động số dư/khiếu nại "
        "[AGENT_VERIFIED: mã_hồ_sơ_tài_khoản] và sẽ xử lý trong thời hạn tối đa 30 ngày làm việc."
    ),
    SupportTeam.DIGITAL_BANKING_TECH: (
        "Kính chào Quý khách, bộ phận Kỹ thuật Ngân hàng số đã ghi nhận sự cố ứng dụng "
        "[AGENT_VERIFIED: mã_lỗi_kỹ_thuật]. Quý khách vui lòng cập nhật phiên bản ứng dụng mới nhất; "
        "đội kỹ thuật sẽ chẩn đoán và phản hồi trong vòng 24 giờ làm việc."
    ),
    SupportTeam.GENERAL_ADVISORY_OOD: (
        "Kính chào Quý khách, yêu cầu của Quý khách đã được chuyển tới bộ phận Tư vấn & Ngoại lệ "
        "[AGENT_VERIFIED: mã_phiếu_tư_vấn]. Chuyên viên sẽ kiểm tra và phản hồi Quý khách trong vòng 24–48 giờ làm việc."
    ),
}


class HandoverService:
    """Retrieves top-3 similar historical tickets and builds S5 Handover Package."""

    def __init__(self, tickets_path: Path | None = None) -> None:
        if tickets_path is None:
            norm_path = settings.data_dir / "processed" / "historical_tickets_normalized.json"
            raw_path = settings.data_dir / settings.historical_tickets_file
            tickets_path = norm_path if norm_path.exists() else raw_path

        with open(tickets_path, encoding="utf-8") as f:
            self.tickets: list[dict] = json.load(f)

        corpus = [
            f"{t.get('text_masked', '')} {t.get('customer_summary', '')}"
            for t in self.tickets
        ]
        self.vectorizer = TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(2, 5),
            preprocessor=strip_accents,
            sublinear_tf=True,
        )
        self.matrix = self.vectorizer.fit_transform(corpus) if corpus else None

    def _retrieve_similar(self, query_text: str, intent: HelpdeskIntent, team: SupportTeam, top_k: int = 3) -> list[SimilarTicketItem]:
        if self.matrix is None or not self.tickets:
            return []

        q_vec = self.vectorizer.transform([query_text])
        sims = cosine_similarity(q_vec, self.matrix)[0]

        ranked: list[tuple[int, float]] = []
        for idx, base_sim in enumerate(sims):
            t = self.tickets[idx]
            score = float(base_sim)
            if t.get("intent") == intent.value:
                score += 0.25
            if t.get("assigned_team_enum") == team.value:
                score += 0.10
            ranked.append((idx, min(score, 1.0)))

        ranked.sort(key=lambda x: x[1], reverse=True)
        items: list[SimilarTicketItem] = []
        for idx, score in ranked[:top_k]:
            t = self.tickets[idx]
            items.append(
                SimilarTicketItem(
                    ticket_id=t["ticket_id"],
                    intent=HelpdeskIntent(t["intent"]),
                    priority=TicketPriority(t["priority"]),
                    customer_summary=t["customer_summary"],
                    resolution_steps=t.get("resolution_steps", []),
                    agent_response_masked=t["agent_response_masked"],
                    similarity_score=round(score, 4),
                )
            )
        return items

    def process(self, req: HandoverRequest) -> HandoverResponse:
        triage = req.triage_result
        summary = req.masked_text[:200]
        if req.masked_history:
            first_user = next((m.masked_content for m in req.masked_history if m.role == "customer"), None)
            if first_user and first_user != req.masked_text:
                summary = f"{first_user[:100]} | {req.masked_text[:100]}"

        triage_card = TriageCard(
            summary=summary,
            intent=triage.intent,
            action_group=triage.action_group,
            priority=triage.priority,
            assigned_team=triage.assigned_team,
            risk_flags=triage.risk_flags,
            entities=triage.entities,
            missing_info=triage.missing_info,
        )

        similar = self._retrieve_similar(
            req.masked_text,
            triage.intent,
            triage.assigned_team,
            top_k=3,
        )

        draft_reply = TEAM_DRAFT_TEMPLATES.get(
            triage.assigned_team,
            TEAM_DRAFT_TEMPLATES[SupportTeam.GENERAL_ADVISORY_OOD],
        )

        safety_note = None
        if triage.priority == TicketPriority.P1:
            safety_note = "CA KHẨN CẤP P1: Bắt buộc đối soát Core Banking, điền [AGENT_VERIFIED: ...] và trình Trưởng nhóm (TEAM_LEAD) phê duyệt trước khi gửi khách."

        return HandoverResponse(
            session_id=req.session_id,
            triage_card=triage_card,
            similar_tickets=similar,
            draft_reply=draft_reply,
            safety_note=safety_note,
        )

