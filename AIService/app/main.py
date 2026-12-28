from contextlib import asynccontextmanager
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

triage_service: TriageService | None = None
answer_service: AnswerService | None = None
handover_service: HandoverService | None = None


def get_triage_service() -> TriageService:
    global triage_service
    if triage_service is None:
        triage_service = TriageService()
    return triage_service


def get_answer_service() -> AnswerService:
    global answer_service
    if answer_service is None:
        answer_service = AnswerService()
    return answer_service


def get_handover_service() -> HandoverService:
    global handover_service
    if handover_service is None:
        handover_service = HandoverService()
    return handover_service


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_triage_service()
    get_answer_service()
    get_handover_service()
    yield


app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    docs_url="/docs",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

api_key_scheme = APIKeyHeader(name="X-Internal-Api-Key", auto_error=False)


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
        "triage_backend": get_triage_service().active_backend,
        "rag_backend": get_answer_service().active_backend,
    }


@app.post(
    "/v1/triage",
    response_model=TriageResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def triage_message(payload: TriageRequest) -> TriageResponse:
    """S1 Guardrail & PII Masking + S2 Hard Rules & PhoBERT/TF-IDF Triage + S3 Gate."""
    return get_triage_service().process(payload)


@app.post(
    "/v1/answer",
    response_model=AnswerResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def generate_answer(payload: AnswerRequest) -> AnswerResponse:
    """S4-A Hybrid RAG / BM25 + Numeric Verification or S4-B 3-Step Self-Service Guidance."""
    return get_answer_service().process(payload)


@app.post(
    "/v1/handover",
    response_model=HandoverResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def build_handover(payload: HandoverRequest) -> HandoverResponse:
    """S5 Group C Handover Package (Triage Card, Top-3 Similar Tickets, Draft Reply)."""
    return get_handover_service().process(payload)


@app.post(
    "/v1/kb/reindex",
    response_model=KbReindexResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def reindex_kb(payload: KbReindexRequest) -> KbReindexResponse:
    """UC-09 Re-index BM25 & Hybrid RAG knowledge base."""
    ans = get_answer_service()
    tri = get_triage_service()
    docs = [d.model_dump() for d in payload.documents] if payload.documents is not None else None
    count = ans.reindex(docs)
    return KbReindexResponse(
        status="ok",
        indexed_count=count,
        model_versions={
            "stage": "2",
            "retriever": ans.active_backend,
            "triage": tri.active_backend,
        },
    )
