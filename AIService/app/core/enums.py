from enum import Enum


class TicketStatus(str, Enum):
    """15 canonical ticket lifecycle states (Report Section 7.1)."""

    NEW = "NEW"
    MASKED_SCREENED = "MASKED_SCREENED"
    TRIAGED = "TRIAGED"
    AUTO_ANSWERED = "AUTO_ANSWERED"
    BLOCKED_GUARD = "BLOCKED_GUARD"
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    AGENT_ANSWERED = "AGENT_ANSWERED"
    AWAITING_CONFIRM = "AWAITING_CONFIRM"
    REOPENED = "REOPENED"
    SLA_WARNING = "SLA_WARNING"
    ESCALATED = "ESCALATED"
    CLOSED = "CLOSED"
    LABELED_S8 = "LABELED_S8"


class ActionGroup(str, Enum):
    """Triage routing groups following conservative rule A < B < C."""

    A = "A"  # Auto-RAG public banking info
    B = "B"  # Self-service app guidance (no private data lookup)
    C = "C"  # Human agent handover & ticket workflow


class TicketPriority(str, Enum):
    """5 priority classes (NONE represents null for Group B self-service)."""

    P1 = "P1"
    P2 = "P2"
    P3 = "P3"
    P4 = "P4"
    NONE = "NONE"


class SupportTeam(str, Enum):
    """6 specialized support teams (canonical enum bridging dataset v5 and report)."""

    EMERGENCY_FRAUD = "EMERGENCY_FRAUD"
    TRANSFER_DISPUTE_247 = "TRANSFER_DISPUTE_247"
    CARD_POS = "CARD_POS"
    PAYMENT_ACCOUNT = "PAYMENT_ACCOUNT"
    DIGITAL_BANKING_TECH = "DIGITAL_BANKING_TECH"
    GENERAL_ADVISORY_OOD = "GENERAL_ADVISORY_OOD"


DATASET_TEAM_TO_ENUM: dict[str, SupportTeam] = {
    "An ninh và gian lận": SupportTeam.EMERGENCY_FRAUD,
    "Chuyển tiền và tra soát": SupportTeam.TRANSFER_DISPUTE_247,
    "Thẻ và thanh toán": SupportTeam.CARD_POS,
    "Tài khoản": SupportTeam.PAYMENT_ACCOUNT,
    "Ngân hàng số": SupportTeam.DIGITAL_BANKING_TECH,
    "Chăm sóc chung": SupportTeam.GENERAL_ADVISORY_OOD,
}

ENUM_TO_DATASET_TEAM: dict[SupportTeam, str] = {v: k for k, v in DATASET_TEAM_TO_ENUM.items()}

ENUM_TO_REPORT_TEAM: dict[SupportTeam, str] = {
    SupportTeam.EMERGENCY_FRAUD: "Đội ứng cứu khẩn cấp và gian lận",
    SupportTeam.TRANSFER_DISPUTE_247: "Đội tra soát chuyển tiền 24/7",
    SupportTeam.CARD_POS: "Đội nghiệp vụ thẻ và POS",
    SupportTeam.PAYMENT_ACCOUNT: "Đội tài khoản thanh toán",
    SupportTeam.DIGITAL_BANKING_TECH: "Đội kỹ thuật Digital Banking",
    SupportTeam.GENERAL_ADVISORY_OOD: "Đội tư vấn và ngoại lệ (OOD)",
}


class HelpdeskIntent(str, Enum):
    """18 canonical intents from banking_helpdesk_dataset_v5.json."""

    APP_TECHNICAL_ERROR = "app_technical_error"
    CARD_ISSUANCE_INFO = "card_issuance_info"
    DEBITED_NOT_RECEIVED = "debited_not_received"
    DISPUTE_POLICY_INFO = "dispute_policy_info"
    FEE_INQUIRY = "fee_inquiry"
    INTEREST_RATE_INQUIRY = "interest_rate_inquiry"
    LOAN_PRODUCT_INFO = "loan_product_info"
    LOST_STOLEN_CARD = "lost_stolen_card"
    OTP_PHISHING_SCAM = "otp_phishing_scam"
    OUT_OF_DOMAIN = "out_of_domain"
    SELF_CHANGE_LIMIT = "self_change_limit"
    SELF_CHECK_BALANCE_STMT = "self_check_balance_stmt"
    SELF_LOCK_UNLOCK_CARD = "self_lock_unlock_card"
    SELF_RESET_PIN_PASS = "self_reset_pin_pass"
    SELF_UPDATE_KYC = "self_update_kyc"
    TRANSFER_LIMIT_INFO = "transfer_limit_info"
    UNAUTHORIZED_TRANSACTION = "unauthorized_transaction"
    WRONG_TRANSFER = "wrong_transfer"


class RiskFlag(str, Enum):
    """6 safety risk flags from banking_helpdesk_dataset_v5.json."""

    ACCOUNT_TAKEOVER = "account_takeover"
    LOST_CARD = "lost_card"
    OTP_LEAK = "otp_leak"
    PHISHING = "phishing"
    SCAM = "scam"
    UNAUTHORIZED_TX = "unauthorized_tx"

