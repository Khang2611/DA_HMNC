"""
Stage 1 Comprehensive Evaluation Script:
  1. Hard-Rules Only (Precision P1, Recall P1, A/B False Positives)
  2. ML Only (TF-IDF + LR)
  3. Combined Pipeline (ML + Hard Rules + S3 A<B<C) on val + key slices
  4. Group A S4-A no_kb_support rejection rate
"""

import json
from pathlib import Path

from app.core.enums import ActionGroup, HelpdeskIntent, TicketPriority
from app.schemas.contracts import AnswerRequest
from app.services.answer import AnswerService
from app.services.guardrails import run_s1_guardrail
from app.services.hard_rules import evaluate_hard_rules
from app.services.triage import TriageService
from experiments.eval_baseline import evaluate_predictions, load_split


def eval_hard_rules_only(rows: list[dict]) -> dict:
    tp = fp = fn = 0
    ab_fp_examples = []
    for r in rows:
        masked, _, _, _ = run_s1_guardrail(r["text_raw"])
        triggered, _, _ = evaluate_hard_rules(masked)
        is_p1 = r.get("priority") == "P1"
        if triggered and is_p1:
            tp += 1
        elif triggered and not is_p1:
            fp += 1
            if r["action_group"] in ("A", "B"):
                ab_fp_examples.append((r["id"], r["action_group"], r["text_raw"]))
        elif not triggered and is_p1:
            fn += 1

    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec = tp / (tp + fn) if (tp + fn) else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "p1_precision": round(prec, 4),
        "p1_recall": round(rec, 4),
        "ab_false_positives": len(ab_fp_examples),
        "ab_fp_samples": ab_fp_examples[:5],
    }


def eval_ml_only(svc: TriageService, rows: list[dict]) -> dict:
    preds = []
    for r in rows:
        masked, _, _, _ = run_s1_guardrail(r["text_raw"])
        X = svc.bundle["vectorizer"].transform([masked])
        intent = svc.bundle["intent_clf"].predict(X)[0]
        group = svc.bundle["group_clf"].predict(X)[0]
        prio = svc.bundle["prio_clf"].predict(X)[0]
        preds.append({"action_group": group, "priority": prio, "intent": intent})
    return evaluate_predictions(rows, preds)


def eval_combined(svc: TriageService, rows: list[dict]) -> dict:
    preds = []
    for r in rows:
        masked, _, _, _ = run_s1_guardrail(r["text_raw"])
        out = svc.predict_raw(masked)
        preds.append(
            {
                "action_group": out["action_group"].value,
                "priority": out["priority"].value,
                "intent": out["intent"].value,
            }
        )
    overall = evaluate_predictions(rows, preds)

    slice_acc = {}
    for tag in ("boundary_case", "multi_intent", "no_accent", "typo"):
        idx = [i for i, r in enumerate(rows) if tag in (r.get("slice_tags") or [])]
        if idx:
            hits = sum(1 for i in idx if preds[i]["action_group"] == rows[i]["action_group"])
            slice_acc[tag] = {"n": len(idx), "group_accuracy": round(hits / len(idx), 4)}
    overall["slice_accuracy"] = slice_acc
    return overall


def eval_no_kb_rejection(ans_svc: AnswerService, svc: TriageService, all_rows: list[dict]) -> dict:
    no_kb_rows = [r for r in all_rows if "no_kb_support" in (r.get("slice_tags") or [])]
    rejected_to_c = 0
    for r in no_kb_rows:
        masked, _, _, _ = run_s1_guardrail(r["text_raw"])
        tri = svc.predict_raw(masked)
        if tri["action_group"] == ActionGroup.C:
            rejected_to_c += 1
        elif tri["action_group"] == ActionGroup.A:
            ans = ans_svc.process(
                AnswerRequest(
                    session_id=r["id"],
                    masked_text=masked,
                    intent=tri["intent"],
                    action_group="A",
                )
            )
            if ans.fallback_to_c:
                rejected_to_c += 1
    return {
        "total_no_kb_support": len(no_kb_rows),
        "routed_or_fallback_to_c": rejected_to_c,
        "rejection_rate": round(rejected_to_c / len(no_kb_rows), 4) if no_kb_rows else 0.0,
    }


if __name__ == "__main__":
    with open("data/processed/dataset_normalized.json", encoding="utf-8") as f:
        all_norm = json.load(f)
    val_rows = load_split("val")
    triage_svc = TriageService()
    ans_svc = AnswerService()

    output = {
        "hard_rules_all_692": eval_hard_rules_only(all_norm),
        "hard_rules_val_144": eval_hard_rules_only(val_rows),
        "ml_only_val": eval_ml_only(triage_svc, val_rows),
        "combined_val": eval_combined(triage_svc, val_rows),
        "no_kb_support_rejection": eval_no_kb_rejection(ans_svc, triage_svc, all_norm),
    }
    out_path = Path(__file__).resolve().parent / "results" / "stage1_eval_report.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(json.dumps(output, ensure_ascii=False, indent=2))

