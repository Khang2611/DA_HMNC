"""
S2 & S3 — Stage 1 Triage Service:
  - TF-IDF (char_wb + accent-stripped char_wb) + Logistic Regression (3 heads: intent, action_group, priority)
  - Parallel Safety Hard-Rules override (P1 -> Group C)
  - Conservative S3 Decision Gate (OOD / low-confidence -> Group C, Group B priority = NONE)
"""

import json
import logging
from pathlib import Path

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion

from app.core.config import settings
from app.core.enums import ActionGroup, HelpdeskIntent, SupportTeam, TicketPriority
from app.schemas.contracts import RouteDecision, TriageRequest, TriageResponse
from app.services.entities import extract_entities
from app.services.guardrails import run_s1_guardrail
from app.services.hard_rules import evaluate_hard_rules, strip_accents

logger = logging.getLogger(__name__)

INTENT_TO_TEAM: dict[HelpdeskIntent, SupportTeam] = {
    HelpdeskIntent.LOST_STOLEN_CARD: SupportTeam.EMERGENCY_FRAUD,
    HelpdeskIntent.OTP_PHISHING_SCAM: SupportTeam.EMERGENCY_FRAUD,
    HelpdeskIntent.UNAUTHORIZED_TRANSACTION: SupportTeam.EMERGENCY_FRAUD,
    HelpdeskIntent.DEBITED_NOT_RECEIVED: SupportTeam.TRANSFER_DISPUTE_247,
    HelpdeskIntent.WRONG_TRANSFER: SupportTeam.TRANSFER_DISPUTE_247,
    HelpdeskIntent.DISPUTE_POLICY_INFO: SupportTeam.TRANSFER_DISPUTE_247,
    HelpdeskIntent.TRANSFER_LIMIT_INFO: SupportTeam.TRANSFER_DISPUTE_247,
    HelpdeskIntent.CARD_ISSUANCE_INFO: SupportTeam.CARD_POS,
    HelpdeskIntent.SELF_LOCK_UNLOCK_CARD: SupportTeam.CARD_POS,
    HelpdeskIntent.INTEREST_RATE_INQUIRY: SupportTeam.PAYMENT_ACCOUNT,
    HelpdeskIntent.SELF_UPDATE_KYC: SupportTeam.PAYMENT_ACCOUNT,
    HelpdeskIntent.APP_TECHNICAL_ERROR: SupportTeam.DIGITAL_BANKING_TECH,
    HelpdeskIntent.SELF_CHANGE_LIMIT: SupportTeam.DIGITAL_BANKING_TECH,
    HelpdeskIntent.SELF_CHECK_BALANCE_STMT: SupportTeam.DIGITAL_BANKING_TECH,
    HelpdeskIntent.SELF_RESET_PIN_PASS: SupportTeam.DIGITAL_BANKING_TECH,
    HelpdeskIntent.FEE_INQUIRY: SupportTeam.GENERAL_ADVISORY_OOD,
    HelpdeskIntent.LOAN_PRODUCT_INFO: SupportTeam.GENERAL_ADVISORY_OOD,
    HelpdeskIntent.OUT_OF_DOMAIN: SupportTeam.GENERAL_ADVISORY_OOD,
}

CONFIDENCE_THRESHOLD_A = 0.45
CONFIDENCE_THRESHOLD_B = 0.45

INTENT_TO_GROUP: dict[HelpdeskIntent, ActionGroup] = {
    HelpdeskIntent.FEE_INQUIRY: ActionGroup.A,
    HelpdeskIntent.CARD_ISSUANCE_INFO: ActionGroup.A,
    HelpdeskIntent.DISPUTE_POLICY_INFO: ActionGroup.A,
    HelpdeskIntent.TRANSFER_LIMIT_INFO: ActionGroup.A,
    HelpdeskIntent.INTEREST_RATE_INQUIRY: ActionGroup.A,
    HelpdeskIntent.LOAN_PRODUCT_INFO: ActionGroup.A,
    HelpdeskIntent.SELF_CHANGE_LIMIT: ActionGroup.B,
    HelpdeskIntent.SELF_CHECK_BALANCE_STMT: ActionGroup.B,
    HelpdeskIntent.SELF_LOCK_UNLOCK_CARD: ActionGroup.B,
    HelpdeskIntent.SELF_RESET_PIN_PASS: ActionGroup.B,
    HelpdeskIntent.SELF_UPDATE_KYC: ActionGroup.B,
    HelpdeskIntent.APP_TECHNICAL_ERROR: ActionGroup.C,
    HelpdeskIntent.DEBITED_NOT_RECEIVED: ActionGroup.C,
    HelpdeskIntent.LOST_STOLEN_CARD: ActionGroup.C,
    HelpdeskIntent.OTP_PHISHING_SCAM: ActionGroup.C,
    HelpdeskIntent.OUT_OF_DOMAIN: ActionGroup.C,
    HelpdeskIntent.UNAUTHORIZED_TRANSACTION: ActionGroup.C,
    HelpdeskIntent.WRONG_TRANSFER: ActionGroup.C,
}

GROUP_RANK: dict[ActionGroup, int] = {
    ActionGroup.A: 0,
    ActionGroup.B: 1,
    ActionGroup.C: 2,
}


def _build_vectorizer() -> FeatureUnion:
    return FeatureUnion(
        [
            (
                "char_raw",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 5),
                    lowercase=True,
                    sublinear_tf=True,
                    min_df=2,
                ),
            ),
            (
                "char_plain",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 5),
                    preprocessor=strip_accents,
                    sublinear_tf=True,
                    min_df=2,
                ),
            ),
        ]
    )


def train_triage_baseline(dataset_path: Path | None = None, artifact_path: Path | None = None) -> dict:
    """Train TF-IDF + LogisticRegression baseline strictly on split == 'train'."""
    if dataset_path is None:
        aug_path = settings.data_dir / "processed" / "dataset_augmented.json"
        norm_path = settings.data_dir / "processed" / "dataset_normalized.json"
        dataset_path = aug_path if aug_path.exists() else norm_path

    if artifact_path is None:
        artifact_path = Path(__file__).resolve().parents[2] / "artifacts" / "triage_baseline.joblib"

    with open(dataset_path, encoding="utf-8") as f:
        data = json.load(f)

    train_rows = [r for r in data if r["split"] == "train"]
    texts = [run_s1_guardrail(r["text_raw"])[0] for r in train_rows]
    y_intent = [r["intent"] for r in train_rows]
    y_group = [r["action_group"] for r in train_rows]
    y_prio = [r["priority"] if r["priority"] is not None else "NONE" for r in train_rows]

    vectorizer = _build_vectorizer()
    X_train = vectorizer.fit_transform(texts)

    intent_clf = LogisticRegression(max_iter=1500, C=3.0, class_weight="balanced", random_state=42)
    group_clf = LogisticRegression(max_iter=1500, C=2.5, class_weight="balanced", random_state=42)
    prio_clf = LogisticRegression(max_iter=1500, C=2.5, class_weight="balanced", random_state=42)

    intent_clf.fit(X_train, y_intent)
    group_clf.fit(X_train, y_group)
    prio_clf.fit(X_train, y_prio)

    bundle = {
        "vectorizer": vectorizer,
        "intent_clf": intent_clf,
        "group_clf": group_clf,
        "prio_clf": prio_clf,
        "train_samples": len(train_rows),
        "dataset_source": dataset_path.name,
    }
    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, artifact_path)
    return bundle


class TriageService:
    """S2/S3 Triage pipeline: Stage 2 Multi-head PhoBERT (or Stage 1 TF-IDF fallback) + Hard Rules."""

    def __init__(
        self,
        artifact_path: Path | None = None,
        backend: str | None = None,
        phobert_dir: Path | None = None,
    ) -> None:
        self.artifact_path = artifact_path or (
            Path(__file__).resolve().parents[2] / "artifacts" / "triage_baseline.joblib"
        )
        if self.artifact_path.exists():
            self.bundle = joblib.load(self.artifact_path)
        else:
            self.bundle = train_triage_baseline(artifact_path=self.artifact_path)

        self.requested_backend = (backend or settings.triage_backend).lower()
        self.phobert_dir = phobert_dir or settings.phobert_artifact_dir
        self.phobert_model = None
        self.active_backend = "tfidf_lr_v1"

        if self.requested_backend in ("auto", "phobert"):
            self._try_load_phobert()

    def _try_load_phobert(self) -> None:
        try:
            from app.services.phobert_triage import PhoBertTriageModel

            self.phobert_model = PhoBertTriageModel(
                artifact_dir=self.phobert_dir,
                device=settings.device,
            )
            self.active_backend = "phobert_v2"
        except Exception as exc:
            logger.warning(
                "PhoBERT triage unavailable (%s); falling back to TF-IDF baseline.",
                exc,
            )
            self.phobert_model = None
            self.active_backend = "tfidf_lr_v1"

    def _predict_ml_probs(self, masked_text: str) -> dict:
        """Return calibrated probabilities from PhoBERT when active, else TF-IDF baseline."""
        if self.phobert_model is not None:
            try:
                return self.phobert_model.predict_probs(masked_text)
            except Exception as exc:
                logger.warning("PhoBERT inference failed (%s); falling back to TF-IDF.", exc)

        X = self.bundle["vectorizer"].transform([masked_text])
        return {
            "intent_probs": self.bundle["intent_clf"].predict_proba(X)[0],
            "intent_classes": self.bundle["intent_clf"].classes_,
            "group_probs": self.bundle["group_clf"].predict_proba(X)[0],
            "group_classes": self.bundle["group_clf"].classes_,
            "prio_probs": self.bundle["prio_clf"].predict_proba(X)[0],
            "prio_classes": self.bundle["prio_clf"].classes_,
            "ood_threshold": None,
        }

    def predict_raw(self, masked_text: str) -> dict:
        """Predict intent, action_group, priority + apply P1 hard rules (used by eval & runtime)."""
        ml = self._predict_ml_probs(masked_text)

        intent_probs = ml["intent_probs"]
        intent_classes = ml["intent_classes"]
        best_i = int(intent_probs.argmax())
        pred_intent = HelpdeskIntent(intent_classes[best_i])
        intent_conf = float(intent_probs[best_i])

        # Second best intent for multi-intent awareness
        sorted_idx = intent_probs.argsort()[::-1]
        secondary_intent: HelpdeskIntent | None = None
        if len(sorted_idx) > 1 and float(intent_probs[sorted_idx[1]]) >= 0.20:
            secondary_intent = HelpdeskIntent(intent_classes[int(sorted_idx[1])])

        group_probs = ml["group_probs"]
        group_classes = ml["group_classes"]
        best_g = int(group_probs.argmax())
        pred_group = ActionGroup(group_classes[best_g])
        group_conf = float(group_probs[best_g])

        prio_probs = ml["prio_probs"]
        prio_classes = ml["prio_classes"]
        best_p = int(prio_probs.argmax())
        pred_prio = TicketPriority(prio_classes[best_p])

        confidence = min(intent_conf, group_conf)
        thresh_a = ml["ood_threshold"] if ml["ood_threshold"] is not None else CONFIDENCE_THRESHOLD_A
        thresh_b = ml["ood_threshold"] if ml["ood_threshold"] is not None else CONFIDENCE_THRESHOLD_B

        # S2 Safety Hard-Rules always override ML
        hard_triggered, risk_flags, override_intent = evaluate_hard_rules(masked_text)
        if hard_triggered:
            pred_group = ActionGroup.C
            pred_prio = TicketPriority.P1
            if override_intent is not None:
                pred_intent = override_intent
            assigned_team = SupportTeam.EMERGENCY_FRAUD
            confidence = max(confidence, 0.99)
        else:
            # S3 Conservative Multi-Intent Rule (A < B < C) using secondary_intent
            if secondary_intent is not None:
                sec_group = INTENT_TO_GROUP.get(secondary_intent, ActionGroup.C)
                if GROUP_RANK[sec_group] > GROUP_RANK[pred_group]:
                    pred_group = sec_group
                    if sec_group == ActionGroup.C:
                        pred_intent = secondary_intent
                        if pred_intent in (
                            HelpdeskIntent.LOST_STOLEN_CARD,
                            HelpdeskIntent.OTP_PHISHING_SCAM,
                            HelpdeskIntent.UNAUTHORIZED_TRANSACTION,
                        ):
                            pred_prio = TicketPriority.P1
                        elif pred_intent in (
                            HelpdeskIntent.DEBITED_NOT_RECEIVED,
                            HelpdeskIntent.WRONG_TRANSFER,
                        ):
                            pred_prio = TicketPriority.P2
                        elif pred_intent == HelpdeskIntent.APP_TECHNICAL_ERROR:
                            pred_prio = TicketPriority.P3
                        else:
                            pred_prio = TicketPriority.P4

            # S3 Conservative Gate: OOD or low-confidence -> Group C
            if pred_intent == HelpdeskIntent.OUT_OF_DOMAIN:
                pred_group = ActionGroup.C
                pred_prio = TicketPriority.P4
            elif pred_group == ActionGroup.A and group_conf < thresh_a:
                pred_group = ActionGroup.C
                pred_prio = TicketPriority.P3
            elif pred_group == ActionGroup.B and group_conf < thresh_b:
                pred_group = ActionGroup.C
                pred_prio = TicketPriority.P3

            # Enforce Group B -> priority NONE, Group C -> never NONE
            if pred_group == ActionGroup.B:
                pred_prio = TicketPriority.NONE
            elif pred_group == ActionGroup.C and pred_prio == TicketPriority.NONE:
                pred_prio = TicketPriority.P3
            elif pred_group == ActionGroup.A and pred_prio == TicketPriority.NONE:
                pred_prio = TicketPriority.P4

            assigned_team = INTENT_TO_TEAM.get(pred_intent, SupportTeam.GENERAL_ADVISORY_OOD)

        return {
            "intent": pred_intent,
            "secondary_intent": secondary_intent,
            "action_group": pred_group,
            "priority": pred_prio,
            "assigned_team": assigned_team,
            "risk_flags": risk_flags,
            "hard_rule_triggered": hard_triggered,
            "confidence": round(confidence, 4),
        }

    def process(self, req: TriageRequest) -> TriageResponse:
        """Run full S1 -> S2 -> S3 pipeline for POST /v1/triage."""
        masked_text, pii_map, blocked, block_reason = run_s1_guardrail(req.text)
        entities = extract_entities(masked_text)

        if blocked:
            return TriageResponse(
                session_id=req.session_id,
                masked_text=masked_text,
                pii_map=pii_map,
                entities=entities,
                intent=HelpdeskIntent.OUT_OF_DOMAIN,
                secondary_intent=None,
                action_group=ActionGroup.C,
                priority=TicketPriority.P4,
                assigned_team=SupportTeam.GENERAL_ADVISORY_OOD,
                risk_flags=[],
                hard_rule_triggered=False,
                confidence=1.0,
                route=RouteDecision.BLOCKED,
                block_reason=block_reason,
                missing_info=[],
            )

        # Combine with latest customer turn if current message is short follow-up
        text_for_triage = masked_text
        if len(masked_text.split()) <= 3 and req.masked_history:
            prev_customer = [t.masked_content for t in req.masked_history if t.role == "customer"]
            if prev_customer:
                text_for_triage = f"{prev_customer[-1]} {masked_text}"

        res = self.predict_raw(text_for_triage)
        route = RouteDecision(res["action_group"].value)

        return TriageResponse(
            session_id=req.session_id,
            masked_text=masked_text,
            pii_map=pii_map,
            entities=entities,
            intent=res["intent"],
            secondary_intent=res["secondary_intent"],
            action_group=res["action_group"],
            priority=res["priority"],
            assigned_team=res["assigned_team"],
            risk_flags=res["risk_flags"],
            hard_rule_triggered=res["hard_rule_triggered"],
            confidence=res["confidence"],
            route=route,
            block_reason=None,
            missing_info=[],
        )

