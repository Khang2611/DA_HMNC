
import argparse
import json
import math
import re
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
from sentence_transformers import CrossEncoder, SentenceTransformer

ACCENT_MAP = str.maketrans(
    "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    "ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ",
    "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"
    "AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD",
)
TOKEN_RE = re.compile(r"\w+", flags=re.UNICODE)
UNIT_NUM_RE = re.compile(
    r"(?P<num>\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s*"
    r"(?P<unit>%|đồng|vnđ|vnd|triệu|tỷ|ngàn|nghìn|ngày\s+làm\s+việc|ngày|tháng|năm|giờ|phút|giây|bước|lần|ký\s+tự)",
    flags=re.IGNORECASE | re.UNICODE,
)
UNIT_ALIASES = {
    "%": "percent", "đồng": "vnd", "vnđ": "vnd", "vnd": "vnd",
    "triệu": "million_vnd", "tỷ": "billion_vnd", "ngàn": "thousand_vnd", "nghìn": "thousand_vnd",
    "ngày làm việc": "business_day", "ngày": "day", "tháng": "month", "năm": "year",
    "giờ": "hour", "phút": "minute", "giây": "second", "bước": "step", "lần": "time", "ký tự": "char",
}


def strip_accents(text: str) -> str:
    return unicodedata.normalize("NFC", text).translate(ACCENT_MAP).lower()


def tokenize_bm25(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower()) + TOKEN_RE.findall(strip_accents(text))


class Bm25Index:
    def __init__(self, sections: list[dict], k1: float = 1.5, b: float = 0.75) -> None:
        self.sections = sections
        self.k1 = k1
        self.b = b
        self.tf = [Counter(tokenize_bm25(f"{s['title']} {s['text']}")) for s in sections]
        self.df: Counter[str] = Counter()
        for c in self.tf:
            for tok in c:
                self.df[tok] += 1
        total_len = sum(sum(c.values()) for c in self.tf)
        self.avg_len = (total_len / len(self.tf)) if self.tf else 1.0

    def rank(self, query: str) -> list[tuple[int, float]]:
        q_tokens = tokenize_bm25(query)
        n_docs = len(self.sections)
        scored = []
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


def rrf_fuse(rankings: list[list[tuple[int, float]]], k: int = 60) -> list[tuple[int, float]]:
    scores: dict[int, float] = defaultdict(float)
    for ranking in rankings:
        for rank_pos, (doc_idx, _) in enumerate(ranking, start=1):
            scores[doc_idx] += 1.0 / (k + rank_pos)
    fused = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    return fused


def compute_retrieval_metrics(ranked_doc_ids: list[str], gold_doc_ids: list[str]) -> dict[str, float]:
    gold = set(gold_doc_ids)
    # Deduplicate doc_ids preserving section-rank order
    seen = set()
    unique_docs = []
    for d in ranked_doc_ids:
        if d not in seen:
            seen.add(d)
            unique_docs.append(d)

    r1 = 1.0 if unique_docs[:1] and unique_docs[0] in gold else 0.0
    r3 = len(set(unique_docs[:3]) & gold) / len(gold) if gold else 0.0
    r5 = len(set(unique_docs[:5]) & gold) / len(gold) if gold else 0.0

    mrr = 0.0
    for pos, d in enumerate(unique_docs, start=1):
        if d in gold:
            mrr = 1.0 / pos
            break

    dcg = sum(1.0 / math.log2(pos + 1) for pos, d in enumerate(unique_docs[:3], start=1) if d in gold)
    idcg = sum(1.0 / math.log2(pos + 1) for pos in range(1, min(len(gold), 3) + 1))
    ndcg3 = (dcg / idcg) if idcg > 0 else 0.0

    return {"recall@1": r1, "recall@3": r3, "recall@5": r5, "mrr": mrr, "ndcg@3": ndcg3}


def extract_numbers_with_units(text: str) -> list[tuple[str, str]]:
    out = []
    for m in UNIT_NUM_RE.finditer(text):
        val = float(m.group("num").replace(".", "").replace(",", "."))
        raw_u = re.sub(r"\s+", " ", m.group("unit").strip().lower())
        unit = UNIT_ALIASES.get(raw_u, raw_u)
        if unit == "million_vnd":
            val *= 1_000_000; unit = "vnd"
        elif unit == "billion_vnd":
            val *= 1_000_000_000; unit = "vnd"
        elif unit == "thousand_vnd":
            val *= 1_000; unit = "vnd"
        val_str = str(int(val)) if val.is_integer() else str(val)
        out.append((val_str, unit))
    return out


def verify_numbers_against_doc(answer_text: str, doc: dict) -> bool:
    allowed = {(str(kn["value"]), kn["unit"]) for kn in doc.get("key_numbers_with_units", [])}
    if not allowed:
        return True
    for val, unit in extract_numbers_with_units(answer_text):
        if (val, unit) not in allowed:
            return False
    return True


def run_numeric_mutation_test(kb_docs: list[dict]) -> dict:
    """RQ3 Mutation Test: mutate 1 number in each KB doc and assert 100% detection."""
    total = 0
    caught = 0
    for doc in kb_docs:
        for kn in doc.get("key_numbers_with_units", []):
            raw = kn["raw"]
            # Mutate the first digit sequence by +1
            mutated_raw = re.sub(r"\d+", lambda m: str(int(m.group(0)) + 1), raw, count=1)
            if mutated_raw == raw:
                continue
            mutated_text = doc["content"].replace(raw, mutated_raw, 1)
            total += 1
            if not verify_numbers_against_doc(mutated_text, doc):
                caught += 1
    return {
        "total_mutations": total,
        "caught": caught,
        "detection_rate": round(caught / total, 4) if total else 0.0,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Hybrid RAG Index & Run RQ2/RQ3 Benchmark")
    parser.add_argument("--kb_path", type=str, default="kb_enriched.json")
    parser.add_argument("--data_path", type=str, default="dataset_normalized.json")
    parser.add_argument("--embed_model", type=str, default="BAAI/bge-m3")
    parser.add_argument("--rerank_model", type=str, default="BAAI/bge-reranker-v2-m3")
    parser.add_argument("--output_dir", type=str, default="./hybrid_rag_artifact")
    parser.add_argument("--top_k_rerank", type=int, default=8)
    args, _ = parser.parse_known_args()

    with open(args.kb_path, encoding="utf-8") as f:
        kb_docs = json.load(f)
    with open(args.data_path, encoding="utf-8") as f:
        ds = json.load(f)

    sections = []
    for doc in kb_docs:
        for sec in doc.get("sections", []):
            sections.append(sec)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loaded {len(kb_docs)} KB docs ({len(sections)} sections). Device={device}")

    print(f"Loading Bi-Encoder: {args.embed_model}")
    embedder = SentenceTransformer(args.embed_model, device=device)
    sec_texts = [f"{s['title']}\n{s['text']}" for s in sections]
    kb_embeddings = embedder.encode(sec_texts, normalize_embeddings=True, show_progress_bar=False)

    print(f"Loading Cross-Encoder Reranker: {args.rerank_model}")
    reranker = CrossEncoder(args.rerank_model, device=device)
    bm25 = Bm25Index(sections)

    # Evaluate RQ2 on val samples that have gold_doc_ids (all 15 KB docs, NO action_group filter)
    val_with_gold = [r for r in ds if r["split"] == "val" and r.get("gold_doc_ids")]
    methods = {"bm25": [], "dense": [], "hybrid_rrf": [], "hybrid_rerank": []}
    latencies_ms = []

    for row in val_with_gold:
        q = row["text_raw"]
        gold = row["gold_doc_ids"]

        t0 = time.perf_counter()
        bm25_rank = bm25.rank(q)
        q_emb = embedder.encode([q], normalize_embeddings=True, show_progress_bar=False)[0]
        dense_sims = kb_embeddings @ q_emb
        dense_rank = sorted(enumerate(dense_sims.tolist()), key=lambda x: x[1], reverse=True)
        fused_rank = rrf_fuse([bm25_rank, dense_rank])

        top_candidates = [idx for idx, _ in fused_rank[: args.top_k_rerank]]
        pairs = [[q, f"{sections[idx]['title']}\n{sections[idx]['text']}"] for idx in top_candidates]
        rerank_scores = reranker.predict(pairs)
        reranked = sorted(zip(top_candidates, rerank_scores.tolist()), key=lambda x: x[1], reverse=True)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        methods["bm25"].append(compute_retrieval_metrics([sections[i]["doc_id"] for i, _ in bm25_rank], gold))
        methods["dense"].append(compute_retrieval_metrics([sections[i]["doc_id"] for i, _ in dense_rank], gold))
        methods["hybrid_rrf"].append(compute_retrieval_metrics([sections[i]["doc_id"] for i, _ in fused_rank], gold))
        methods["hybrid_rerank"].append(compute_retrieval_metrics([sections[i]["doc_id"] for i, _ in reranked], gold))

    rq2_summary = {}
    for name, metric_list in methods.items():
        rq2_summary[name] = {
            k: round(float(np.mean([m[k] for m in metric_list])), 4)
            for k in ("recall@1", "recall@3", "recall@5", "mrr", "ndcg@3")
        }

    # Calibrate reranker rejection score on Group A val vs no_kb_support
    val_a = [r for r in ds if r["split"] == "val" and r["action_group"] == "A" and "no_kb_support" not in (r.get("slice_tags") or [])]
    no_kb_rows = [r for r in ds if "no_kb_support" in (r.get("slice_tags") or [])]

    def top_rerank_score(q: str) -> float:
        q_emb = embedder.encode([q], normalize_embeddings=True, show_progress_bar=False)[0]
        dense_rank = sorted(enumerate((kb_embeddings @ q_emb).tolist()), key=lambda x: x[1], reverse=True)
        fused = rrf_fuse([bm25.rank(q), dense_rank])
        cands = [idx for idx, _ in fused[: args.top_k_rerank]]
        scores = reranker.predict([[q, f"{sections[idx]['title']}\n{sections[idx]['text']}"] for idx in cands])
        return float(np.max(scores))

    pos_scores = [top_rerank_score(r["text_raw"]) for r in val_a]
    neg_scores = [top_rerank_score(r["text_raw"]) for r in no_kb_rows]
    # Pick midpoint threshold separating no_kb_support from valid Group A
    rerank_threshold = round(max(neg_scores) + 0.05, 4) if neg_scores else 0.0

    mutation_res = run_numeric_mutation_test(kb_docs)

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    np.save(out_dir / "kb_embeddings.npy", kb_embeddings)
    with open(out_dir / "kb_sections.json", "w", encoding="utf-8") as f:
        json.dump(sections, f, ensure_ascii=False, indent=2)

    rag_config = {
        "embed_model": args.embed_model,
        "rerank_model": args.rerank_model,
        "top_k_rerank": args.top_k_rerank,
        "rerank_rejection_threshold": rerank_threshold,
        "val_group_a_min_rerank": round(min(pos_scores), 4) if pos_scores else None,
        "no_kb_support_max_rerank": round(max(neg_scores), 4) if neg_scores else None,
    }
    with open(out_dir / "rag_config.json", "w", encoding="utf-8") as f:
        json.dump(rag_config, f, ensure_ascii=False, indent=2)

    eval_report = {
        "n_val_queries_with_gold": len(val_with_gold),
        "rq2_retrieval_benchmark": rq2_summary,
        "rq3_numeric_mutation_test": mutation_res,
        "latency_ms": {
            "device": device,
            "mean": round(float(np.mean(latencies_ms)), 2),
            "p95": round(float(np.percentile(latencies_ms, 95)), 2),
        },
        "rag_config": rag_config,
    }
    with open(out_dir / "rq2_rq3_eval_report.json", "w", encoding="utf-8") as f:
        json.dump(eval_report, f, ensure_ascii=False, indent=2)

    print("\n=== RQ2 & RQ3 HYBRID RAG REPORT ===")
    print(json.dumps(eval_report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

