"""
Export Multi-head PhoBERT (`model_state.pt`) to ONNX FP32 (`model_fp32.onnx`)
and verify numerical equivalence against PyTorch FP32.
"""

from pathlib import Path
import json
import sys

import numpy as np
import onnxruntime as ort
import torch
from transformers import AutoTokenizer

AISERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AISERVICE_DIR))

from app.services.phobert_triage import MultiHeadPhoBert, segment_vietnamese


def export_and_verify(artifact_dir: Path) -> Path:
    config_path = artifact_dir / "triage_config.json"
    state_path = artifact_dir / "model_state.pt"
    tokenizer_dir = artifact_dir / "tokenizer"
    onnx_path = artifact_dir / "model_fp32.onnx"

    with open(config_path, encoding="utf-8") as f:
        cfg = json.load(f)

    max_len = int(cfg.get("max_len", 128))
    tok_source = str(tokenizer_dir) if tokenizer_dir.exists() else cfg["model_name"]
    tokenizer = AutoTokenizer.from_pretrained(tok_source)

    cfg_source = str(artifact_dir) if (artifact_dir / "config.json").exists() else cfg["model_name"]
    model = MultiHeadPhoBert(
        model_name=cfg["model_name"],
        num_intents=len(cfg["intent_labels"]),
        num_groups=len(cfg["group_labels"]),
        num_priorities=len(cfg["priority_labels"]),
        config_source=cfg_source,
    )
    if not (artifact_dir / "config.json").exists():
        model.config.save_pretrained(artifact_dir)
    state_dict = torch.load(state_path, map_location="cpu", weights_only=True)
    model.load_state_dict(state_dict)
    model.eval()

    sample_texts = [
        "chuyển tiền nhanh liên ngân hàng dưới 500k có mất phí không",
        "tôi bị mất thẻ và nghi ngờ bị lộ OTP cần khóa khẩn cấp",
        "làm sao để đổi hạn mức chuyển khoản trên app",
    ]
    dummy = tokenizer(
        [segment_vietnamese(sample_texts[0])],
        truncation=True,
        padding="max_length",
        max_length=max_len,
        return_tensors="pt",
    )

    print(f"Exporting PhoBERT FP32 ONNX to {onnx_path} ...")
    torch.onnx.export(
        model,
        (dummy["input_ids"], dummy["attention_mask"]),
        str(onnx_path),
        input_names=["input_ids", "attention_mask"],
        output_names=["intent_logits", "group_logits", "prio_logits"],
        dynamic_axes={
            "input_ids": {0: "batch_size", 1: "seq_len"},
            "attention_mask": {0: "batch_size", 1: "seq_len"},
            "intent_logits": {0: "batch_size"},
            "group_logits": {0: "batch_size"},
            "prio_logits": {0: "batch_size"},
        },
        opset_version=17,
        do_constant_folding=True,
        dynamo=False,
    )

    # Verify ONNX Runtime FP32 output matches PyTorch FP32
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    max_diff = 0.0
    with torch.no_grad():
        for text in sample_texts:
            enc = tokenizer(
                [segment_vietnamese(text)],
                truncation=True,
                padding="max_length",
                max_length=max_len,
                return_tensors="pt",
            )
            pt_outs = model(enc["input_ids"], enc["attention_mask"])
            ort_outs = sess.run(
                None,
                {
                    "input_ids": enc["input_ids"].numpy().astype(np.int64),
                    "attention_mask": enc["attention_mask"].numpy().astype(np.int64),
                },
            )
            for p_out, o_out in zip(pt_outs, ort_outs):
                diff = float(np.max(np.abs(p_out.numpy() - o_out)))
                max_diff = max(max_diff, diff)
                assert int(np.argmax(p_out.numpy())) == int(np.argmax(o_out))

    size_mb = onnx_path.stat().st_size / (1024 * 1024)
    print(f"Exported {onnx_path.name} ({size_mb:.1f} MB). Max abs diff vs PyTorch FP32: {max_diff:.2e}")
    return onnx_path


if __name__ == "__main__":
    export_and_verify(AISERVICE_DIR / "artifacts" / "phobert_triage")

