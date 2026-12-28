import hmac
from fastapi import Depends, FastAPI, HTTPException, Security, status
from fastapi.security import APIKeyHeader

from app.core.config import settings
from app.schemas.contracts import (
    AnswerRequest,
    AnswerResponse,
    HandoverRequest,
    HandoverResponse,
    KbReindexRequest,
    KbReindexResponse,
    TriageRequest,
    TriageResponse,
)
from app.services.answer import AnswerService
from app.services.handover import HandoverService
from app.services.triage import TriageService

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs",
    openapi_url="/openapi.json",
)

api_key_scheme = APIKeyHeader(name="X-Internal-Api-Key", auto_error=False)

triage_service = TriageService()
answer_service = AnswerService()
handover_service = HandoverService()


def verify_internal_api_key(
    x_internal_api_key: str | None = Security(api_key_scheme),
) -> None:
    """Enforce internal service-to-service API key."""
    if not x_internal_api_key or not hmac.compare_digest(
        x_internal_api_key, settings.internal_api_key
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Internal-Api-Key",
        )


@app.get("/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "ai-service",
        "triage_backend": triage_service.active_backend,
        "rag_backend": answer_service.active_backend,
    }


@app.post(
    "/v1/triage",
    response_model=TriageResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def triage_message(payload: TriageRequest) -> TriageResponse:
    """S1 Guardrail & PII Masking + S2 Hard Rules & TF-IDF Baseline + S3 Gate."""
    return triage_service.process(payload)


@app.post(
    "/v1/answer",
    response_model=AnswerResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def generate_answer(payload: AnswerRequest) -> AnswerResponse:
    """S4-A BM25 + Numeric Check or S4-B 3-Step Self-Service Guidance."""
    return answer_service.process(payload)


@app.post(
    "/v1/handover",
    response_model=HandoverResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def build_handover(payload: HandoverRequest) -> HandoverResponse:
    """S5 Group C Handover Package (Triage Card, Top-3 Similar Tickets, Draft Reply)."""
    return handover_service.process(payload)


@app.post(
    "/v1/kb/reindex",
    response_model=KbReindexResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def reindex_kb(payload: KbReindexRequest) -> KbReindexResponse:
    """UC-09 Re-index BM25 knowledge base."""
    docs = [d.model_dump() for d in payload.documents] if payload.documents is not None else None
    count = answer_service.reindex(docs)
    return KbReindexResponse(
        status="ok",
        indexed_count=count,
        model_versions={
            "stage": "2",
            "retriever": answer_service.active_backend,
            "triage": triage_service.active_backend,
        },
    )
