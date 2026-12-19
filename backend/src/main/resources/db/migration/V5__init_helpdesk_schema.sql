-- =============================================================================
-- Migration V5: Initialize Helpdesk Schema (11 Tables, 3NF, Zero-PII Vault,
--               15-State Lifecycle, Multi-Round Maker-Checker, Append-Only Audit)
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS helpdesk;

-- 1. Support Conversations (S0)
CREATE TABLE IF NOT EXISTS helpdesk.conversations (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL,
    channel VARCHAR(20) NOT NULL DEFAULT 'MOBILE_APP',
    status VARCHAR(30) NOT NULL DEFAULT 'NEW',
    turn_count INTEGER NOT NULL DEFAULT 0,
    csat_score SMALLINT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_conv_channel CHECK (channel IN ('MOBILE_APP', 'WEB_WIDGET', 'SUPPORT_FORM')),
    CONSTRAINT chk_conv_status CHECK (status IN ('NEW', 'ACTIVE', 'BLOCKED_GUARD', 'AUTO_ANSWERED', 'ESCALATED', 'CLOSED')),
    CONSTRAINT chk_conv_csat CHECK (csat_score IS NULL OR (csat_score >= 1 AND csat_score <= 5))
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_conversations_customer_id
    ON helpdesk.conversations(customer_id);

-- 2. Conversation Messages (Zero-PII: stores ONLY masked_content)
CREATE TABLE IF NOT EXISTS helpdesk.messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES helpdesk.conversations(id) ON DELETE CASCADE,
    dialog_turn INTEGER NOT NULL DEFAULT 1,
    actor_id UUID NOT NULL,
    actor_role VARCHAR(30) NOT NULL,
    masked_content TEXT NOT NULL,
    is_ai_assisted BOOLEAN NOT NULL DEFAULT FALSE,
    ai_transparency_label VARCHAR(100),
    citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    fact_check_status VARCHAR(20) NOT NULL DEFAULT 'NOT_APPLICABLE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_msg_actor_role CHECK (actor_role IN ('CUSTOMER', 'AI_AGENT', 'AGENT', 'TEAM_LEAD', 'ADMIN')),
    CONSTRAINT chk_msg_fact_check CHECK (fact_check_status IN ('PASSED', 'FAILED', 'NOT_APPLICABLE')),
    CONSTRAINT chk_msg_transparency CHECK (NOT is_ai_assisted OR (ai_transparency_label IS NOT NULL AND LENGTH(TRIM(ai_transparency_label)) > 0))
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_messages_conversation_id
    ON helpdesk.messages(conversation_id, dialog_turn ASC);

-- 3. Isolated Zero-PII Vault (1:1 with messages; strictly restricted from AI/Analytics)
CREATE TABLE IF NOT EXISTS helpdesk.message_raw_vault (
    message_id UUID PRIMARY KEY REFERENCES helpdesk.messages(id) ON DELETE CASCADE,
    pii_map_encrypted TEXT NOT NULL,
    detected_pii_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    encrypted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. AI Triage Telemetry Logs (S2-S3: ML inference, calibration & OOD metrics)
CREATE TABLE IF NOT EXISTS helpdesk.ai_triage_logs (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES helpdesk.conversations(id) ON DELETE CASCADE,
    message_id UUID NOT NULL REFERENCES helpdesk.messages(id) ON DELETE CASCADE,
    predicted_intent VARCHAR(60) NOT NULL,
    secondary_intent VARCHAR(60),
    raw_confidence DOUBLE PRECISION NOT NULL,
    temperature_t DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    calibrated_confidence DOUBLE PRECISION NOT NULL,
    predicted_action_group VARCHAR(10) NOT NULL,
    predicted_priority VARCHAR(10) NOT NULL,
    assigned_team VARCHAR(40) NOT NULL,
    is_ood BOOLEAN NOT NULL DEFAULT FALSE,
    hard_rule_triggered BOOLEAN NOT NULL DEFAULT FALSE,
    risk_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    entities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    inference_latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_triage_action CHECK (predicted_action_group IN ('A', 'B', 'C')),
    CONSTRAINT chk_triage_prio CHECK (predicted_priority IN ('P1', 'P2', 'P3', 'P4', 'NONE'))
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_triage_logs_conv
    ON helpdesk.ai_triage_logs(conversation_id);

-- 5. Support Tickets (15-state FSM, 6 teams, 5 priorities, SLA deadlines)
CREATE TABLE IF NOT EXISTS helpdesk.tickets (
    id UUID PRIMARY KEY,
    ticket_code VARCHAR(30) NOT NULL UNIQUE,
    conversation_id UUID NOT NULL REFERENCES helpdesk.conversations(id),
    customer_id UUID NOT NULL,
    status VARCHAR(30) NOT NULL,
    intent VARCHAR(60) NOT NULL,
    secondary_intent VARCHAR(60),
    action_group VARCHAR(10) NOT NULL,
    priority VARCHAR(10) NOT NULL,
    assigned_team VARCHAR(40) NOT NULL,
    assigned_agent_id UUID,
    ai_draft TEXT,
    final_reply TEXT,
    csat_score SMALLINT,
    hard_rule_triggered BOOLEAN NOT NULL DEFAULT FALSE,
    confidence DOUBLE PRECISION,
    sla_ack_deadline TIMESTAMP WITH TIME ZONE,
    sla_warning_at TIMESTAMP WITH TIME ZONE,
    sla_resolve_deadline TIMESTAMP WITH TIME ZONE,
    sla_warned BOOLEAN NOT NULL DEFAULT FALSE,
    first_response_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_ticket_status CHECK (status IN (
        'NEW', 'MASKED_SCREENED', 'TRIAGED', 'AUTO_ANSWERED', 'BLOCKED_GUARD',
        'ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL', 'AGENT_ANSWERED',
        'AWAITING_CONFIRM', 'REOPENED', 'SLA_WARNING', 'ESCALATED', 'CLOSED', 'LABELED_S8'
    )),
    CONSTRAINT chk_ticket_action_group CHECK (action_group IN ('A', 'B', 'C')),
    CONSTRAINT chk_ticket_priority CHECK (priority IN ('P1', 'P2', 'P3', 'P4', 'NONE')),
    CONSTRAINT chk_ticket_team CHECK (assigned_team IN (
        'EMERGENCY_FRAUD', 'TRANSFER_DISPUTE_247', 'CARD_POS',
        'PAYMENT_ACCOUNT', 'DIGITAL_BANKING_TECH', 'GENERAL_ADVISORY_OOD'
    )),
    CONSTRAINT chk_csat_range CHECK (csat_score IS NULL OR (csat_score >= 1 AND csat_score <= 5))
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_status ON helpdesk.tickets(status);
CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_team_priority ON helpdesk.tickets(assigned_team, priority);
CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_status_team ON helpdesk.tickets(status, assigned_team);
CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_customer_id ON helpdesk.tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_conversation_id ON helpdesk.tickets(conversation_id);
CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_sla_deadline ON helpdesk.tickets(sla_resolve_deadline)
    WHERE status IN ('ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL', 'REOPENED', 'SLA_WARNING');

-- 6. S5 Handover Packages (1:1 with tickets)
CREATE TABLE IF NOT EXISTS helpdesk.ticket_handover_packages (
    id UUID PRIMARY KEY,
    ticket_id UUID NOT NULL UNIQUE REFERENCES helpdesk.tickets(id) ON DELETE CASCADE,
    triage_card_json JSONB NOT NULL,
    similar_tickets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    draft_reply TEXT NOT NULL,
    safety_note TEXT,
    model_version VARCHAR(60) NOT NULL DEFAULT 'stage1-tfidf-bm25',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7. Multi-Round Maker-Checker Approvals for P1 Incidents (S6)
CREATE TABLE IF NOT EXISTS helpdesk.ticket_approvals (
    id UUID PRIMARY KEY,
    ticket_id UUID NOT NULL REFERENCES helpdesk.tickets(id) ON DELETE CASCADE,
    approval_round INTEGER NOT NULL DEFAULT 1,
    maker_agent_id UUID NOT NULL,
    checker_lead_id UUID,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    proposed_reply TEXT NOT NULL,
    reject_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_approval_round CHECK (approval_round >= 1),
    CONSTRAINT chk_approval_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    CONSTRAINT chk_p1_maker_checker CHECK (checker_lead_id IS NULL OR maker_agent_id <> checker_lead_id),
    CONSTRAINT uq_ticket_approval_round UNIQUE (ticket_id, approval_round)
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_approvals_ticket
    ON helpdesk.ticket_approvals(ticket_id, approval_round DESC);

-- 8. Append-Only Ticket Events & Audit Log (S5-S8)
-- Note: Trigger intentionally blocks DELETE (including ON DELETE CASCADE from tickets)
-- so physical deletion of tickets is forbidden; tickets must close via CLOSED / LABELED_S8.
CREATE TABLE IF NOT EXISTS helpdesk.ticket_events (
    id UUID PRIMARY KEY,
    ticket_id UUID NOT NULL REFERENCES helpdesk.tickets(id) ON DELETE CASCADE,
    from_status VARCHAR(30),
    to_status VARCHAR(30) NOT NULL,
    actor_id UUID NOT NULL,
    actor_role VARCHAR(30) NOT NULL,
    note TEXT,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_event_actor_role CHECK (actor_role IN ('AI_AGENT', 'CUSTOMER', 'AGENT', 'TEAM_LEAD', 'ADMIN'))
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_ticket_events_ticket_id
    ON helpdesk.ticket_events(ticket_id, created_at ASC);

CREATE OR REPLACE FUNCTION helpdesk.fn_prevent_audit_tampering()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Security violation: helpdesk.ticket_events is append-only (UPDATE/DELETE forbidden).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_ticket_event_tampering ON helpdesk.ticket_events;
CREATE TRIGGER trg_prevent_ticket_event_tampering
    BEFORE UPDATE OR DELETE ON helpdesk.ticket_events
    FOR EACH ROW EXECUTE FUNCTION helpdesk.fn_prevent_audit_tampering();

-- 9. S8 Active Learning & Edit Distance Feedback Logs
CREATE TABLE IF NOT EXISTS helpdesk.ai_feedback_logs (
    id UUID PRIMARY KEY,
    ticket_id UUID NOT NULL UNIQUE REFERENCES helpdesk.tickets(id) ON DELETE CASCADE,
    ground_truth_intent VARCHAR(60) NOT NULL,
    ground_truth_action_group VARCHAR(10) NOT NULL,
    ground_truth_priority VARCHAR(10) NOT NULL,
    edit_distance_chars INTEGER NOT NULL DEFAULT 0,
    edit_distance_words INTEGER NOT NULL DEFAULT 0,
    edit_ratio DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    reviewer_id UUID NOT NULL,
    cohen_kappa_verified BOOLEAN NOT NULL DEFAULT FALSE,
    used_for_training BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_feedback_action_group CHECK (ground_truth_action_group IN ('A', 'B', 'C')),
    CONSTRAINT chk_feedback_priority CHECK (ground_truth_priority IN ('P1', 'P2', 'P3', 'P4', 'NONE')),
    CONSTRAINT chk_feedback_ratio CHECK (edit_ratio >= 0.0 AND edit_ratio <= 1.0)
);

-- 10. Knowledge Base Documents & 3NF Normalized Key Numbers (UC-09 & S4-A Fact-Checker)
CREATE TABLE IF NOT EXISTS helpdesk.knowledge_base_docs (
    doc_id VARCHAR(40) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(60) NOT NULL,
    content TEXT NOT NULL,
    action_group VARCHAR(10) NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by UUID,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_kb_action_group CHECK (action_group IN ('A', 'B', 'C'))
);

CREATE TABLE IF NOT EXISTS helpdesk.kb_key_numbers (
    id UUID PRIMARY KEY,
    doc_id VARCHAR(40) NOT NULL REFERENCES helpdesk.knowledge_base_docs(doc_id) ON DELETE CASCADE,
    numeric_value NUMERIC(18, 4) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    context_label VARCHAR(120)
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_kb_key_numbers_doc
    ON helpdesk.kb_key_numbers(doc_id);

-- 11. Safety Hard-Rules Config (UC-09)
CREATE TABLE IF NOT EXISTS helpdesk.hard_rules (
    id UUID PRIMARY KEY,
    rule_code VARCHAR(60) NOT NULL UNIQUE,
    keyword_pattern TEXT NOT NULL,
    risk_flag VARCHAR(40) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by UUID,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
