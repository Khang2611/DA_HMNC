package com.vinatrust.bank.support.contracts.enums;

/**
 * 15 canonical ticket lifecycle states (Report Section 7.1).
 */
public enum TicketStatus {
    NEW,
    MASKED_SCREENED,
    TRIAGED,
    AUTO_ANSWERED,
    BLOCKED_GUARD,
    ASSIGNED,
    IN_PROGRESS,
    PENDING_APPROVAL,
    AGENT_ANSWERED,
    AWAITING_CONFIRM,
    REOPENED,
    SLA_WARNING,
    ESCALATED,
    CLOSED,
    LABELED_S8
}

