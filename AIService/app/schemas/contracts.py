from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

from app.core.enums import (
    ActionGroup,
    HelpdeskIntent,
    RiskFlag,
    SupportTeam,
    TicketPriority,
)


class RouteDecision(str, Enum):
    """Routing decision emitted by S3 Decision Gate."""

    A = "A"
    B = "B"
    C = "C"
    BLOCKED = "BLOCKED"


class ChatTurn(BaseModel):
    """Masked conversation turn passed from Spring Boot for multi-turn context."""

    role: Literal["customer", "assistant", "agent"]
    masked_content: str


class ExtractedEntity(BaseModel):
    """Business entity extracted at S2 (AMOUNT, CHANNEL, CARD_TYPE, TIME)."""

    type: str
    raw: str
    start: int | None = None
    end: int | None = None
    value_norm: str | None = None


class TriageRequest(BaseModel):
    """Input payload for POST /v1/triage."""

    session_id: str
    text: str
    masked_history: list[ChatTurn] = Field(default_factory=list)


class TriageResponse(BaseModel):
    """Output payload for POST /v1/triage."""

    session_id: str
    masked_text: str
    pii_map: dict[str, str] = Field(default_factory=dict)
    entities: list[ExtractedEntity] = Field(default_factory=list)
    intent: HelpdeskIntent
    secondary_intent: HelpdeskIntent | None = None
    action_group: ActionGroup
    priority: TicketPriority
    assigned_team: SupportTeam
    risk_flags: list[RiskFlag] = Field(default_factory=list)
    hard_rule_triggered: bool = False
    confidence: float = Field(ge=0.0, le=1.0)
    route: RouteDecision
    block_reason: str | None = None
    missing_info: list[str] = Field(default_factory=list)


class AnswerRequest(BaseModel):
    """Input payload for POST /v1/answer (Group A or B)."""

    session_id: str
    masked_text: str
    intent: HelpdeskIntent
    action_group: Literal["A", "B"]
    masked_history: list[ChatTurn] = Field(default_factory=list)


class UsedNumber(BaseModel):
    """Normalized number extracted from generated answer for numeric fact-checking."""

    raw: str
    value: str
    unit: str | None = None


class AnswerResponse(BaseModel):
    """Output payload for POST /v1/answer."""

    session_id: str
    answer: str
    ai_transparency_label: str = "Nội dung có AI hỗ trợ"
    citations: list[str] = Field(default_factory=list)
    used_numbers: list[UsedNumber] = Field(default_factory=list)
    fact_check_passed: bool = True
    fallback_to_c: bool = False
    fallback_reason: str | None = None
    self_service_steps: list[str] = Field(default_factory=list)
    deep_link_screen: str | None = None


class HandoverRequest(BaseModel):
    """Input payload for POST /v1/handover (Group C)."""

    session_id: str
    masked_text: str
    triage_result: TriageResponse
    masked_history: list[ChatTurn] = Field(default_factory=list)


class TriageCard(BaseModel):
    """Structured triage summary displayed to human agents at S5-S6."""

    summary: str
    intent: HelpdeskIntent
    action_group: ActionGroup
    priority: TicketPriority
    assigned_team: SupportTeam
    risk_flags: list[RiskFlag] = Field(default_factory=list)
    entities: list[ExtractedEntity] = Field(default_factory=list)
    missing_info: list[str] = Field(default_factory=list)


class SimilarTicketItem(BaseModel):
    """Historical ticket retrieved at S5 (top-3)."""

    ticket_id: str
    intent: HelpdeskIntent
    priority: TicketPriority
    customer_summary: str
    resolution_steps: list[str] = Field(default_factory=list)
    agent_response_masked: str
    similarity_score: float


class HandoverResponse(BaseModel):
    """Output payload for POST /v1/handover."""

    session_id: str
    triage_card: TriageCard
    similar_tickets: list[SimilarTicketItem] = Field(default_factory=list, max_length=3)
    draft_reply: str
    safety_note: str | None = None


class KbDocumentInput(BaseModel):
    """KB document payload for UC-09 re-indexing."""

    doc_id: str
    title: str
    content: str
    action_group: ActionGroup
    key_numbers: list[str] = Field(default_factory=list)
    key_numbers_with_units: list[dict] = Field(default_factory=list)


class KbReindexRequest(BaseModel):
    """Input payload for POST /v1/kb/reindex."""

    documents: list[KbDocumentInput] | None = None
    force_rebuild: bool = True


class KbReindexResponse(BaseModel):
    """Output payload for POST /v1/kb/reindex."""

    status: str
    indexed_count: int
    model_versions: dict[str, str] = Field(default_factory=dict)

