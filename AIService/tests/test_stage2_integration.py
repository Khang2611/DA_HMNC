from pathlib import Path
from unittest.mock import MagicMock

import numpy as np

from app.core.enums import ActionGroup, HelpdeskIntent, SupportTeam, TicketPriority
from app.schemas.contracts import AnswerRequest
from app.services.answer import AnswerService
from app.services.hybrid_rag import rrf_fuse
from app.services.triage import TriageService


def test_lite_mode_and_missing_artifact_fallback(tmp_path: Path):
    # Explicit lite backends
    triage_lite = TriageService(backend="tfidf")
    assert triage_lite.active_backend == "tfidf_lr_v1"

    ans_lite = AnswerService(backend="bm25")
    assert ans_lite.active_backend == "bm25"

    # Missing artifact dirs must fall back gracefully without crashing
    triage_missing = TriageService(backend="phobert", phobert_dir=tmp_path / "missing_phobert")
    assert triage_missing.active_backend == "tfidf_lr_v1"

    ans_missing = AnswerService(backend="hybrid", hybrid_dir=tmp_path / "missing_hybrid")
    assert ans_missing.active_backend == "bm25"


def test_phobert_ood_gate_and_hard_rule_override():
    svc = TriageService(backend="tfidf")
    mock_phobert = MagicMock()
    svc.phobert_model = mock_phobert
    svc.active_backend = "phobert_v2"

    intents = [i.value for i in HelpdeskIntent]
    groups = ["A", "B", "C"]
    prios = ["P1", "P2", "P3", "P4", "NONE"]

    # Case 1: Group A prediction below ood_threshold (0.85) -> conservative fallback to Group C
    i_probs = np.zeros(len(intents), dtype=np.float32)
    i_probs[intents.index("fee_inquiry")] = 0.78
    g_probs = np.array([0.70, 0.20, 0.10], dtype=np.float32)
    p_probs = np.array([0.05, 0.05, 0.10, 0.80, 0.0], dtype=np.float32)

    mock_phobert.predict_probs.return_value = {
        "intent_probs": i_probs,
        "intent_classes": intents,
        "group_probs": g_probs,
        "group_classes": groups,
        "prio_probs": p_probs,
        "prio_classes": prios,
        "ood_threshold": 0.85,
    }

    res_low = svc.predict_raw("Phí chuyển tiền quốc tế đặc biệt là bao nhiêu?")
    assert res_low["action_group"] == ActionGroup.C
    assert res_low["priority"] == TicketPriority.P3

    # Case 2: Hard rule P1 overrides PhoBERT even when PhoBERT predicts Group A with 0.98 confidence
    g_probs_high_a = np.array([0.98, 0.01, 0.01], dtype=np.float32)
    mock_phobert.predict_probs.return_value["group_probs"] = g_probs_high_a

    res_p1 = svc.predict_raw("Tôi vừa bị mất thẻ ngân hàng, khóa gấp giúp tôi!")
    assert res_p1["hard_rule_triggered"] is True
    assert res_p1["action_group"] == ActionGroup.C
    assert res_p1["priority"] == TicketPriority.P1
    assert res_p1["assigned_team"] == SupportTeam.EMERGENCY_FRAUD


def test_rrf_fuse_and_hybrid_rejection_gate():
    fused = rrf_fuse([[(0, 10.0), (1, 5.0)], [(1, 0.9), (2, 0.8)]])
    assert fused[0][0] == 1  # Present in top-2 of both rankings

    ans_svc = AnswerService(backend="bm25")
    query_ok = "Chuyển tiền nhanh liên ngân hàng dưới 500 nghìn đồng có mất phí không?"
    kb01_sec, bm25_ok = ans_svc.kb_index.search(query_ok, action_group="A", top_k=1)[0]

    mock_hybrid = MagicMock()
    mock_hybrid.rerank_rejection_threshold = 0.2457
    ans_svc.hybrid_retriever = mock_hybrid
    ans_svc.active_backend = "hybrid_rerank"

    # Low rerank score (0.05 < 0.2457) + strong lexical Group A match -> NOT false-rejected
    mock_hybrid.search.return_value = [(kb01_sec, 0.05, bm25_ok)]
    ok_res = ans_svc.process(
        AnswerRequest(
            session_id="s-ok",
            masked_text=query_ok,
            intent=HelpdeskIntent.FEE_INQUIRY,
            action_group="A",
        )
    )
    assert ok_res.fallback_to_c is False
    assert "KB_01_TRANSFER_FEE" in ok_res.citations

    # Low rerank score + out-of-KB query (SWIFT) -> rejected to Group C
    mock_hybrid.search.return_value = [(kb01_sec, 0.12, 3.2)]
    rej_res = ans_svc.process(
        AnswerRequest(
            session_id="s-rej",
            masked_text="Biểu phí chuyển tiền quốc tế SWIFT bằng ngoại tệ USD là bao nhiêu?",
            intent=HelpdeskIntent.FEE_INQUIRY,
            action_group="A",
        )
    )
    assert rej_res.fallback_to_c is True
