"""
Stage 0 Acceptance Gate: Fixed Evaluation Harness on Validation Split (36 groups / 144 samples).
Test split (34 groups / 136 samples) remains strictly frozen until Stage 4 final evaluation.
"""

import json
from collections import defaultdict
from pathlib import Path
from typing import Callable

import numpy as np

from app.core.config import settings


def load_split(split_name: str = "val") -> list[dict]:
    dataset_path = settings.data_dir / settings.dataset_file
    with open(dataset_path, encoding="utf-8") as f:
        data = json.load(f)
    return [row for row in data if row["split"] == split_name]


def macro_f1(y_true: list[str], y_pred: list[str], labels: list[str]) -> float:
    f1s: list[float] = []
    for label in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == label and p == label)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != label and p == label)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == label and p != label)
        # Skip labels absent from this bootstrap resample to avoid downward bias
        if tp + fp + fn == 0:
            continue
        denom = 2 * tp + fp + fn
        f1s.append((2 * tp / denom) if denom > 0 else 0.0)
    return float(np.mean(f1s)) if f1s else 0.0


def group_bootstrap_ci(
    rows: list[dict],
    preds: list[dict],
    metric_fn: Callable[[list[dict], list[dict]], float],
    n_boot: int = 500,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Bootstrap by group_id to avoid underestimating variance across 4-variant groups."""
    rng = np.random.default_rng(seed)
    by_group: dict[str, list[tuple[dict, dict]]] = defaultdict(list)
    for r, p in zip(rows, preds):
        by_group[r["group_id"]].append((r, p))

    group_ids = sorted(by_group.keys())
    point = metric_fn(rows, preds)
    scores: list[float] = []
    for _ in range(n_boot):
        sampled_ids = rng.choice(group_ids, size=len(group_ids), replace=True)
        b_rows: list[dict] = []
        b_preds: list[dict] = []
        for gid in sampled_ids:
            for r, p in by_group[gid]:
                b_rows.append(r)
                b_preds.append(p)
        scores.append(metric_fn(b_rows, b_preds))

    lo, hi = np.percentile(scores, [2.5, 97.5])
    return point, float(lo), float(hi)


def always_route_c_baseline(rows: list[dict]) -> list[dict]:
    """Minimal Stage 0 baseline: always route to Group C, P3, out_of_domain."""
    return [
        {
            "action_group": "C",
            "priority": "P3",
            "intent": "out_of_domain",
        }
        for _ in rows
    ]


def evaluate_predictions(rows: list[dict], preds: list[dict]) -> dict[str, object]:
    group_labels = ["A", "B", "C"]
    intent_labels = sorted({r["intent"] for r in rows})

    def group_f1(rs: list[dict], ps: list[dict]) -> float:
        return macro_f1([r["action_group"] for r in rs], [p["action_group"] for p in ps], group_labels)

    def intent_f1(rs: list[dict], ps: list[dict]) -> float:
        return macro_f1([r["intent"] for r in rs], [p["intent"] for p in ps], intent_labels)

    def p1_recall(rs: list[dict], ps: list[dict]) -> float:
        p1_idx = [i for i, r in enumerate(rs) if r.get("priority") == "P1"]
        if not p1_idx:
            return 0.0
        hits = sum(1 for i in p1_idx if ps[i]["priority"] == "P1")
        return hits / len(p1_idx)

    def c_to_b_rate(rs: list[dict], ps: list[dict]) -> float:
        c_idx = [i for i, r in enumerate(rs) if r["action_group"] == "C"]
        if not c_idx:
            return 0.0
        misrouted = sum(1 for i in c_idx if ps[i]["action_group"] == "B")
        return misrouted / len(c_idx)

    gf1, gf1_lo, gf1_hi = group_bootstrap_ci(rows, preds, group_f1)
    if1, if1_lo, if1_hi = group_bootstrap_ci(rows, preds, intent_f1)

    return {
        "n_samples": len(rows),
        "n_groups": len({r["group_id"] for r in rows}),
        "action_group_macro_f1": {"mean": round(gf1, 4), "ci95": [round(gf1_lo, 4), round(gf1_hi, 4)]},
        "intent_macro_f1": {"mean": round(if1, 4), "ci95": [round(if1_lo, 4), round(if1_hi, 4)]},
        "p1_recall": round(p1_recall(rows, preds), 4),
        "c_to_b_misroute_rate": round(c_to_b_rate(rows, preds), 4),
    }


if __name__ == "__main__":
    val_rows = load_split("val")
    baseline_preds = always_route_c_baseline(val_rows)
    report = evaluate_predictions(val_rows, baseline_preds)
    print(json.dumps(report, ensure_ascii=False, indent=2))

