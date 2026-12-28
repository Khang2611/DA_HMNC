"""
Stage 2 Multi-head PhoBERT Inference & Temperature Scaling Wrapper.

Matches `MultiHeadPhoBert` in `train_phobert_colab.py` (3 linear heads over
mean-pooled `vinai/phobert-base-v2` hidden states) and loads the exported
`phobert_triage` artifact (`model_state.pt`, `triage_config.json`, `tokenizer/`).
"""

import json
import logging
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from transformers import AutoConfig, AutoModel, AutoTokenizer

try:
    from underthesea import word_tokenize as vi_word_tokenize
except ImportError:
    vi_word_tokenize = None

logger = logging.getLogger(__name__)


def segment_vietnamese(text: str) -> str:
    """PhoBERT expects word-segmented Vietnamese text (underscores joining syllables)."""
    if vi_word_tokenize is None:
        return text
    return vi_word_tokenize(text, format="text")


class MultiHeadPhoBert(nn.Module):
    """Shared PhoBERT backbone with 3 linear heads (intent, action_group, priority)."""

    def __init__(
        self,
        model_name: str,
        num_intents: int,
        num_groups: int,
        num_priorities: int,
        dropout: float = 0.2,
    ) -> None:
        super().__init__()
        self.config = AutoConfig.from_pretrained(model_name)
        self.encoder = AutoModel.from_pretrained(model_name, config=self.config)
        hidden = self.config.hidden_size
        self.dropout = nn.Dropout(dropout)
        self.intent_head = nn.Linear(hidden, num_intents)
        self.group_head = nn.Linear(hidden, num_groups)
        self.prio_head = nn.Linear(hidden, num_priorities)

    def forward(
        self, input_ids: torch.Tensor, attention_mask: torch.Tensor
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        out = self.encoder(input_ids=input_ids, attention_mask=attention_mask)
        mask = attention_mask.unsqueeze(-1).expand(out.last_hidden_state.size()).float()
        pooled = torch.sum(out.last_hidden_state * mask, dim=1) / torch.clamp(mask.sum(dim=1), min=1e-9)
        feat = self.dropout(pooled)
        return self.intent_head(feat), self.group_head(feat), self.prio_head(feat)


class PhoBertTriageModel:
    """Loads calibrated Multi-head PhoBERT artifact for S2/S3 triage."""

    def __init__(self, artifact_dir: Path, device: str = "auto") -> None:
        self.artifact_dir = Path(artifact_dir)
        config_path = self.artifact_dir / "triage_config.json"
        state_path = self.artifact_dir / "model_state.pt"
        tokenizer_dir = self.artifact_dir / "tokenizer"

        if not config_path.exists() or not state_path.exists():
            raise FileNotFoundError(f"PhoBERT artifact missing in {self.artifact_dir}")

        with open(config_path, encoding="utf-8") as f:
            self.cfg = json.load(f)

        self.intent_labels: list[str] = self.cfg["intent_labels"]
        self.group_labels: list[str] = self.cfg["group_labels"]
        self.priority_labels: list[str] = self.cfg["priority_labels"]
        self.max_len: int = int(self.cfg.get("max_len", 128))
        self.temperatures: dict[str, float] = self.cfg.get(
            "temperatures", {"intent": 1.0, "group": 1.0, "priority": 1.0}
        )
        self.ood_threshold: float = float(self.cfg.get("ood_threshold", 0.85))
        self.best_seed = self.cfg.get("best_seed")

        if device == "auto":
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        else:
            self.device = torch.device(device)

        tok_source = str(tokenizer_dir) if tokenizer_dir.exists() else self.cfg["model_name"]
        self.tokenizer = AutoTokenizer.from_pretrained(tok_source)

        self.model = MultiHeadPhoBert(
            model_name=self.cfg["model_name"],
            num_intents=len(self.intent_labels),
            num_groups=len(self.group_labels),
            num_priorities=len(self.priority_labels),
        )
        state_dict = torch.load(state_path, map_location=self.device, weights_only=True)
        self.model.load_state_dict(state_dict)
        self.model.to(self.device)
        self.model.eval()
        logger.info(
            "Loaded PhoBERT triage model (seed=%s, device=%s, ood_threshold=%.4f)",
            self.best_seed,
            self.device,
            self.ood_threshold,
        )

    @torch.no_grad()
    def predict_probs(self, text: str) -> dict:
        """Return temperature-scaled probability arrays for intent, group, and priority."""
        segmented = segment_vietnamese(text)
        enc = self.tokenizer(
            [segmented],
            truncation=True,
            padding="max_length",
            max_length=self.max_len,
            return_tensors="pt",
        )
        input_ids = enc["input_ids"].to(self.device)
        attention_mask = enc["attention_mask"].to(self.device)

        li, lg, lp = self.model(input_ids, attention_mask)
        t_intent = max(float(self.temperatures.get("intent", 1.0)), 1e-3)
        t_group = max(float(self.temperatures.get("group", 1.0)), 1e-3)
        t_prio = max(float(self.temperatures.get("priority", 1.0)), 1e-3)

        intent_probs = F.softmax(li / t_intent, dim=-1).squeeze(0).cpu().numpy()
        group_probs = F.softmax(lg / t_group, dim=-1).squeeze(0).cpu().numpy()
        prio_probs = F.softmax(lp / t_prio, dim=-1).squeeze(0).cpu().numpy()

        return {
            "intent_probs": intent_probs,
            "intent_classes": self.intent_labels,
            "group_probs": group_probs,
            "group_classes": self.group_labels,
            "prio_probs": prio_probs,
            "prio_classes": self.priority_labels,
            "ood_threshold": self.ood_threshold,
        }

