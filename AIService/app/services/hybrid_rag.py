"""
Stage 2 Hybrid RAG Retriever:
  BM25 + Dense Bi-Encoder (BAAI/bge-m3) + Reciprocal Rank Fusion (RRF) + Cross-Encoder Reranker (BAAI/bge-reranker-v2-m3).
"""

import json
import logging
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
from sentence_transformers import CrossEncoder, SentenceTransformer

logger = logging.getLogger(__name__)


def rrf_fuse(rankings: list[list[tuple[int, float]]], k: int = 60) -> list[tuple[int, float]]:
    """Reciprocal Rank Fusion over index-scored rankings."""
    scores: dict[int, float] = defaultdict(float)
    for rank_list in rankings:
        for rank_pos, (idx, _) in enumerate(rank_list, start=1):
            scores[idx] += 1.0 / (k + rank_pos)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)


class HybridRagRetriever:
    """Loads precomputed KB embeddings + BGE-M3 + BGE-Reranker-v2-M3."""

    def __init__(self, artifact_dir: Path, device: str = "auto") -> None:
        self.artifact_dir = Path(artifact_dir)
        cfg_path = self.artifact_dir / "rag_config.json"
        sec_path = self.artifact_dir / "kb_sections.json"
        emb_path = self.artifact_dir / "kb_embeddings.npy"

        if not cfg_path.exists() or not sec_path.exists() or not emb_path.exists():
            raise FileNotFoundError(f"Hybrid RAG artifact missing in {self.artifact_dir}")

        with open(cfg_path, encoding="utf-8") as f:
            self.cfg = json.load(f)
        with open(sec_path, encoding="utf-8") as f:
            self.sections: list[dict] = json.load(f)

        self.kb_embeddings = np.load(emb_path)
        self.top_k_rerank = int(self.cfg.get("top_k_rerank", 8))
        self.rerank_rejection_threshold = float(self.cfg.get("rerank_rejection_threshold", 0.2457))

        if device == "auto":
            self.device = "cuda" if torch.cuda.is_available() else "cpu"
        else:
            self.device = device

        self.embed_model_name = self.cfg["embed_model"]
        self.rerank_model_name = self.cfg["rerank_model"]
        self.embedder = SentenceTransformer(self.embed_model_name, device=self.device)
        self.reranker = CrossEncoder(self.rerank_model_name, device=self.device)

        logger.info(
            "Loaded Hybrid RAG (%s + %s, sections=%d, device=%s, threshold=%.4f)",
            self.embed_model_name,
            self.rerank_model_name,
            len(self.sections),
            self.device,
            self.rerank_rejection_threshold,
        )

    def reindex_sections(self, sections: list[dict]) -> None:
        """Recompute dense embeddings if KB is dynamically reindexed."""
        self.sections = sections
        sec_texts = [f"{s['title']}\n{s['text']}" for s in sections]
        self.kb_embeddings = self.embedder.encode(
            sec_texts, normalize_embeddings=True, show_progress_bar=False
        )

    def search(
        self,
        query: str,
        bm25_index,
        action_group: str | None = "A",
        top_k: int = 3,
    ) -> list[tuple[dict, float, float]]:
        """Run BM25 + Dense + RRF + Cross-Encoder Reranker over KB sections."""
        bm25_scored_all = bm25_index.rank_all(query)
        bm25_score_map = dict(bm25_scored_all)

        q_emb = self.embedder.encode([query], normalize_embeddings=True, show_progress_bar=False)[0]
        dense_sims = (self.kb_embeddings @ q_emb).tolist()
        dense_rank = sorted(enumerate(dense_sims), key=lambda x: x[1], reverse=True)

        fused_rank = rrf_fuse([bm25_scored_all, dense_rank])
        candidates = [idx for idx, _ in fused_rank[: self.top_k_rerank]]
        # Keep top-3 BM25 candidates in pool so high-recall lexical matches are never dropped
        for idx, _ in bm25_scored_all[:3]:
            if idx not in candidates:
                candidates.append(idx)

        if action_group:
            candidates = [idx for idx in candidates if self.sections[idx]["action_group"] == action_group]

        if not candidates:
            return []

        pairs = [[query, f"{self.sections[idx]['title']}\n{self.sections[idx]['text']}"] for idx in candidates]
        rerank_scores = self.reranker.predict(pairs)
        reranked = sorted(
            [
                (self.sections[idx], float(r_score), float(bm25_score_map.get(idx, 0.0)))
                for idx, r_score in zip(candidates, rerank_scores)
            ],
            key=lambda x: x[1],
            reverse=True,
        )
        return reranked[:top_k]

