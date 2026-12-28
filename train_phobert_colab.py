"""
Standalone Multi-head PhoBERT Training & Calibration Script (Colab / Kaggle Ready).

Usage on Google Colab / Kaggle:
  1. Upload this script and `dataset_augmented.json` (from AIService/data/processed/).
  2. Install dependencies:
       pip install -q torch transformers underthesea scikit-learn numpy scipy
  3. Run 5-seed training + Temperature Scaling + Val Evaluation:
       python train_phobert_colab.py --data_path dataset_augmented.json --output_dir ./phobert_triage_artifact

Notes:
  - Strictly trains on split == 'train' and calibrates/evaluates on split == 'val'.
  - split == 'test' is NEVER used during training, early stopping, or calibration.
  - Saves best checkpoint + tokenizer + label maps + temperatures + OOD threshold into output_dir.
"""

import argparse
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from scipy.optimize import minimize
from torch.utils.data import DataLoader, Dataset
from transformers import AutoConfig, AutoModel, AutoTokenizer, get_cosine_schedule_with_warmup

try:
    from underthesea import word_tokenize as vi_word_tokenize
except ImportError:
    vi_word_tokenize = None


INTENT_LABELS = [
    "app_technical_error",
    "card_issuance_info",
    "debited_not_received",
    "dispute_policy_info",
    "fee_inquiry",
    "interest_rate_inquiry",
    "loan_product_info",
    "lost_stolen_card",
    "otp_phishing_scam",
    "out_of_domain",
    "self_change_limit",
    "self_check_balance_stmt",
    "self_lock_unlock_card",
    "self_reset_pin_pass",
    "self_update_kyc",
    "transfer_limit_info",
    "unauthorized_transaction",
    "wrong_transfer",
]
GROUP_LABELS = ["A", "B", "C"]
PRIORITY_LABELS = ["P1", "P2", "P3", "P4", "NONE"]

INTENT2ID = {k: i for i, k in enumerate(INTENT_LABELS)}
GROUP2ID = {k: i for i, k in enumerate(GROUP_LABELS)}
PRIO2ID = {k: i for i, k in enumerate(PRIORITY_LABELS)}


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def segment_vietnamese(text: str) -> str:
    """PhoBERT requires word-segmented Vietnamese text (underscores joining syllables)."""
    if vi_word_tokenize is None:
        return text
    return vi_word_tokenize(text, format="text")


class HelpdeskDataset(Dataset):
    def __init__(self, rows: list[dict], tokenizer, max_len: int = 128) -> None:
        self.rows = rows
        self.texts = [segment_vietnamese(r["text_raw"]) for r in rows]
        self.encodings = tokenizer(
            self.texts,
            truncation=True,
            padding="max_length",
            max_length=max_len,
            return_tensors="pt",
        )
        self.intent_ids = torch.tensor([INTENT2ID[r["intent"]] for r in rows], dtype=torch.long)
        self.group_ids = torch.tensor([GROUP2ID[r["action_group"]] for r in rows], dtype=torch.long)
        self.prio_ids = torch.tensor(
            [PRIO2ID[r["priority"] if r.get("priority") else "NONE"] for r in rows],
            dtype=torch.long,
        )

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int) -> dict[str, torch.Tensor]:
        return {
            "input_ids": self.encodings["input_ids"][idx],
            "attention_mask": self.encodings["attention_mask"][idx],
            "intent": self.intent_ids[idx],
            "group": self.group_ids[idx],
            "prio": self.prio_ids[idx],
        }


class MultiHeadPhoBert(nn.Module):
    """Shared vinai/phobert-base-v2 backbone with 3 linear heads (intent, action_group, priority)."""

    def __init__(self, model_name: str, dropout: float = 0.2) -> None:
        super().__init__()
        self.config = AutoConfig.from_pretrained(model_name)
        self.encoder = AutoModel.from_pretrained(model_name, config=self.config)
        hidden = self.config.hidden_size
        self.dropout = nn.Dropout(dropout)
        self.intent_head = nn.Linear(hidden, len(INTENT_LABELS))
        self.group_head = nn.Linear(hidden, len(GROUP_LABELS))
        self.prio_head = nn.Linear(hidden, len(PRIORITY_LABELS))

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        out = self.encoder(input_ids=input_ids, attention_mask=attention_mask)
        # Mean pooling over non-padding tokens gives stronger sentence representation than [CLS] alone
        mask = attention_mask.unsqueeze(-1).expand(out.last_hidden_state.size()).float()
        pooled = torch.sum(out.last_hidden_state * mask, dim=1) / torch.clamp(mask.sum(dim=1), min=1e-9)
        feat = self.dropout(pooled)
        return self.intent_head(feat), self.group_head(feat), self.prio_head(feat)


def compute_class_weights(labels: list[int], num_classes: int, boost_map: dict[int, float] | None = None) -> torch.Tensor:
    counts = Counter(labels)
    total = sum(counts.values())
    weights = []
    for c in range(num_classes):
        cnt = counts.get(c, 1)
        w = total / (num_classes * cnt)
        if boost_map and c in boost_map:
            w *= boost_map[c]
        weights.append(min(w, 6.0))
    return torch.tensor(weights, dtype=torch.float)


def macro_f1(y_true: list[str], y_pred: list[str], labels: list[str]) -> float:
    f1s = []
    for lbl in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p == lbl)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lbl and p == lbl)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p != lbl)
        if tp + fp + fn == 0:
            continue
        denom = 2 * tp + fp + fn
        f1s.append((2 * tp / denom) if denom > 0 else 0.0)
    return float(np.mean(f1s)) if f1s else 0.0


def expected_calibration_error(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    confidences = probs.max(axis=1)
    preds = probs.argmax(axis=1)
    accuracies = (preds == y_true).astype(float)
    ece = 0.0
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    for i in range(n_bins):
        lo, hi = bin_edges[i], bin_edges[i + 1]
        mask = (confidences > lo) & (confidences <= hi) if i > 0 else (confidences >= lo) & (confidences <= hi)
        if mask.any():
            ece += (mask.sum() / len(y_true)) * abs(accuracies[mask].mean() - confidences[mask].mean())
    return float(ece)


def fit_temperature(logits: np.ndarray, y_true: np.ndarray) -> float:
    """Fit scalar temperature T > 0 minimizing NLL on validation logits via exact 1D search + LBFGS."""
    logits_t = torch.tensor(logits, dtype=torch.float32)
    labels_t = torch.tensor(y_true, dtype=torch.long)

    # Coarse-to-fine 1D search avoids finite-difference zero-gradient stalls
    candidates = np.concatenate([
        np.linspace(0.2, 3.0, 281),
        np.linspace(3.0, 6.0, 61),
    ])
    best_t = 1.0
    best_nll = float("inf")
    with torch.no_grad():
        for t in candidates:
            nll = F.cross_entropy(logits_t / float(t), labels_t).item()
            if nll < best_nll:
                best_nll = nll
                best_t = float(t)
    return round(best_t, 4)


def group_bootstrap_ci(rows: list[dict], y_true: list[str], y_pred: list[str], labels: list[str], n_boot: int = 500) -> tuple[float, float, float]:
    rng = np.random.default_rng(42)
    by_group: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for r, t, p in zip(rows, y_true, y_pred):
        by_group[r["group_id"]].append((t, p))
    gids = sorted(by_group.keys())
    point = macro_f1(y_true, y_pred, labels)
    scores = []
    for _ in range(n_boot):
        sampled = rng.choice(gids, size=len(gids), replace=True)
        bt, bp = [], []
        for g in sampled:
            for t, p in by_group[g]:
                bt.append(t)
                bp.append(p)
        scores.append(macro_f1(bt, bp, labels))
    lo, hi = np.percentile(scores, [2.5, 97.5])
    return point, float(lo), float(hi)


@torch.no_grad()
def predict_logits(model: nn.Module, loader: DataLoader, device: torch.device) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    model.eval()
    li, lg, lp = [], [], []
    for batch in loader:
        i_log, g_log, p_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
        li.append(i_log.cpu().numpy())
        lg.append(g_log.cpu().numpy())
        lp.append(p_log.cpu().numpy())
    return np.vstack(li), np.vstack(lg), np.vstack(lp)


def train_single_seed(
    seed: int,
    train_rows: list[dict],
    val_rows: list[dict],
    tokenizer,
    args,
    device: torch.device,
) -> dict:
    set_seed(seed)
    train_ds = HelpdeskDataset(train_rows, tokenizer, args.max_len)
    val_ds = HelpdeskDataset(val_rows, tokenizer, args.max_len)
    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False)

    model = MultiHeadPhoBert(args.model_name).to(device)

    # Extra safety weight for Group C and P1
    w_intent = compute_class_weights(train_ds.intent_ids.tolist(), len(INTENT_LABELS)).to(device)
    w_group = compute_class_weights(train_ds.group_ids.tolist(), len(GROUP_LABELS), boost_map={GROUP2ID["C"]: 1.25}).to(device)
    w_prio = compute_class_weights(train_ds.prio_ids.tolist(), len(PRIORITY_LABELS), boost_map={PRIO2ID["P1"]: 1.5}).to(device)

    crit_intent = nn.CrossEntropyLoss(weight=w_intent)
    crit_group = nn.CrossEntropyLoss(weight=w_group)
    crit_prio = nn.CrossEntropyLoss(weight=w_prio)

    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.01)
    total_steps = len(train_loader) * args.epochs
    scheduler = get_cosine_schedule_with_warmup(optimizer, num_warmup_steps=int(0.1 * total_steps), num_training_steps=total_steps)

    best_score = -1.0
    best_state = None
    patience_left = args.patience

    val_true_group = [r["action_group"] for r in val_rows]
    val_true_intent = [r["intent"] for r in val_rows]

    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        for batch in train_loader:
            optimizer.zero_grad()
            i_log, g_log, p_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
            loss = (
                1.0 * crit_intent(i_log, batch["intent"].to(device))
                + 1.0 * crit_group(g_log, batch["group"].to(device))
                + 0.7 * crit_prio(p_log, batch["prio"].to(device))
            )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            scheduler.step()
            total_loss += loss.item()

        li, lg, lp = predict_logits(model, val_loader, device)
        pred_group = [GROUP_LABELS[idx] for idx in lg.argmax(axis=1)]
        pred_intent = [INTENT_LABELS[idx] for idx in li.argmax(axis=1)]
        gf1 = macro_f1(val_true_group, pred_group, GROUP_LABELS)
        if1 = macro_f1(val_true_intent, pred_intent, INTENT_LABELS)
        combined_val_metric = 0.5 * gf1 + 0.5 * if1

        print(f"[Seed {seed} | Epoch {epoch:02d}] loss={total_loss/len(train_loader):.4f} val_group_f1={gf1:.4f} val_intent_f1={if1:.4f}")

        if combined_val_metric > best_score:
            best_score = combined_val_metric
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            patience_left = args.patience
        else:
            patience_left -= 1
            if patience_left <= 0:
                print(f"[Seed {seed}] Early stopping at epoch {epoch}")
                break

    model.load_state_dict(best_state)
    li, lg, lp = predict_logits(model, val_loader, device)

    # Temperature Scaling on val logits
    y_val_i = np.array([INTENT2ID[r["intent"]] for r in val_rows])
    y_val_g = np.array([GROUP2ID[r["action_group"]] for r in val_rows])
    y_val_p = np.array([PRIO2ID[r["priority"] if r.get("priority") else "NONE"] for r in val_rows])

    t_intent = fit_temperature(li, y_val_i)
    t_group = fit_temperature(lg, y_val_g)
    t_prio = fit_temperature(lp, y_val_p)

    probs_g_before = F.softmax(torch.tensor(lg), dim=-1).numpy()
    probs_g_after = F.softmax(torch.tensor(lg / t_group), dim=-1).numpy()
    ece_g_before = expected_calibration_error(probs_g_before, y_val_g)
    ece_g_after = expected_calibration_error(probs_g_after, y_val_g)

    probs_i_before = F.softmax(torch.tensor(li), dim=-1).numpy()
    probs_i_after = F.softmax(torch.tensor(li / t_intent), dim=-1).numpy()
    ece_i_before = expected_calibration_error(probs_i_before, y_val_i)
    ece_i_after = expected_calibration_error(probs_i_after, y_val_i)

    pred_group = [GROUP_LABELS[idx] for idx in probs_g_after.argmax(axis=1)]
    pred_intent = [INTENT_LABELS[idx] for idx in probs_i_after.argmax(axis=1)]
    pred_prio = [PRIORITY_LABELS[idx] for idx in lp.argmax(axis=1)]

    gf1, gf1_lo, gf1_hi = group_bootstrap_ci(val_rows, val_true_group, pred_group, GROUP_LABELS)
    if1, if1_lo, if1_hi = group_bootstrap_ci(val_rows, val_true_intent, pred_intent, INTENT_LABELS)

    p1_idx = [i for i, r in enumerate(val_rows) if r.get("priority") == "P1"]
    p1_rec = sum(1 for i in p1_idx if pred_prio[i] == "P1") / len(p1_idx) if p1_idx else 0.0
    c_idx = [i for i, r in enumerate(val_rows) if r["action_group"] == "C"]
    c_to_b = sum(1 for i in c_idx if pred_group[i] == "B") / len(c_idx) if c_idx else 0.0

    # Calibrate OOD threshold on Group A/B calibrated confidence
    ood_idx = [
        i for i, r in enumerate(val_rows)
        if r.get("is_ood") or "no_kb_support" in (r.get("slice_tags") or [])
    ]
    max_g_conf = probs_g_after.max(axis=1)
    ood_threshold = 0.55
    if ood_idx:
        ood_confs = [float(max_g_conf[i]) for i in ood_idx if pred_group[i] != "C"]
        if ood_confs:
            ood_threshold = round(min(max(ood_confs) + 0.02, 0.85), 4)

    return {
        "seed": seed,
        "state_dict": best_state,
        "temperatures": {"intent": round(t_intent, 4), "group": round(t_group, 4), "priority": round(t_prio, 4)},
        "ood_threshold": ood_threshold,
        "metrics": {
            "action_group_macro_f1": round(gf1, 4),
            "action_group_ci95": [round(gf1_lo, 4), round(gf1_hi, 4)],
            "intent_macro_f1": round(if1, 4),
            "intent_ci95": [round(if1_lo, 4), round(if1_hi, 4)],
            "p1_recall_ml_only": round(p1_rec, 4),
            "c_to_b_misroute_rate": round(c_to_b, 4),
            "ece_group_before": round(ece_g_before, 4),
            "ece_group_after": round(ece_g_after, 4),
            "ece_intent_before": round(ece_i_before, 4),
            "ece_intent_after": round(ece_i_after, 4),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Multi-head PhoBERT Triage Model (Stage 2)")
    parser.add_argument("--data_path", type=str, default="dataset_augmented.json")
    parser.add_argument("--model_name", type=str, default="vinai/phobert-base-v2")
    parser.add_argument("--output_dir", type=str, default="./phobert_triage_artifact")
    parser.add_argument("--seeds", type=int, nargs="+", default=[42, 101, 202, 303, 404])
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--patience", type=int, default=3)
    parser.add_argument("--batch_size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-5)
    parser.add_argument("--max_len", type=int, default=128)
    args, _ = parser.parse_known_args()

    if vi_word_tokenize is None:
        print("WARNING: underthesea is not installed; PhoBERT performance will be degraded without word segmentation!")

    with open(args.data_path, encoding="utf-8") as f:
        data = json.load(f)

    train_rows = [r for r in data if r["split"] == "train"]
    val_rows = [r for r in data if r["split"] == "val"]
    print(f"Loaded train={len(train_rows)}, val={len(val_rows)} (test split strictly excluded)")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Using device: {device}")
    tokenizer = AutoTokenizer.from_pretrained(args.model_name)

    results = []
    for seed in args.seeds:
        res = train_single_seed(seed, train_rows, val_rows, tokenizer, args, device)
        results.append(res)

    best_res = max(results, key=lambda x: 0.5 * x["metrics"]["action_group_macro_f1"] + 0.5 * x["metrics"]["intent_macro_f1"])

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    torch.save(best_res["state_dict"], out_dir / "model_state.pt")
    tokenizer.save_pretrained(out_dir / "tokenizer")

    config_meta = {
        "model_name": args.model_name,
        "max_len": args.max_len,
        "best_seed": best_res["seed"],
        "intent_labels": INTENT_LABELS,
        "group_labels": GROUP_LABELS,
        "priority_labels": PRIORITY_LABELS,
        "temperatures": best_res["temperatures"],
        "ood_threshold": best_res["ood_threshold"],
    }
    with open(out_dir / "triage_config.json", "w", encoding="utf-8") as f:
        json.dump(config_meta, f, ensure_ascii=False, indent=2)

    summary = {
        "seeds_evaluated": [r["seed"] for r in results],
        "mean_action_group_macro_f1": round(float(np.mean([r["metrics"]["action_group_macro_f1"] for r in results])), 4),
        "std_action_group_macro_f1": round(float(np.std([r["metrics"]["action_group_macro_f1"] for r in results])), 4),
        "mean_intent_macro_f1": round(float(np.mean([r["metrics"]["intent_macro_f1"] for r in results])), 4),
        "std_intent_macro_f1": round(float(np.std([r["metrics"]["intent_macro_f1"] for r in results])), 4),
        "best_seed_metrics": best_res["metrics"],
        "per_seed": [{k: v for k, v in r.items() if k != "state_dict"} for r in results],
    }
    with open(out_dir / "eval_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    print("\n=== 5-SEED SUMMARY ===")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

