package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Enforces the 15-state Ticket Finite State Machine (Report Section 7.1)
 * including the P1 Maker-Checker constraint (IN_PROGRESS -> PENDING_APPROVAL).
 */
@Component
public class TicketStateMachine {

    private final Map<TicketStatus, Set<TicketStatus>> transitions = new EnumMap<>(TicketStatus.class);

    public TicketStateMachine() {
        transitions.put(TicketStatus.NEW, EnumSet.of(TicketStatus.MASKED_SCREENED, TicketStatus.BLOCKED_GUARD));
        transitions.put(TicketStatus.MASKED_SCREENED, EnumSet.of(TicketStatus.TRIAGED, TicketStatus.BLOCKED_GUARD));
        transitions.put(TicketStatus.TRIAGED, EnumSet.of(TicketStatus.AUTO_ANSWERED, TicketStatus.ASSIGNED));
        transitions.put(TicketStatus.AUTO_ANSWERED, EnumSet.of(TicketStatus.AWAITING_CONFIRM, TicketStatus.ASSIGNED, TicketStatus.CLOSED));
        transitions.put(TicketStatus.BLOCKED_GUARD, EnumSet.of(TicketStatus.CLOSED));
        transitions.put(TicketStatus.ASSIGNED, EnumSet.of(TicketStatus.IN_PROGRESS, TicketStatus.SLA_WARNING, TicketStatus.ESCALATED));
        transitions.put(TicketStatus.IN_PROGRESS, EnumSet.of(TicketStatus.PENDING_APPROVAL, TicketStatus.AGENT_ANSWERED, TicketStatus.SLA_WARNING, TicketStatus.ESCALATED));
        transitions.put(TicketStatus.PENDING_APPROVAL, EnumSet.of(TicketStatus.AGENT_ANSWERED, TicketStatus.IN_PROGRESS, TicketStatus.SLA_WARNING, TicketStatus.ESCALATED));
        transitions.put(TicketStatus.AGENT_ANSWERED, EnumSet.of(TicketStatus.AWAITING_CONFIRM, TicketStatus.CLOSED));
        transitions.put(TicketStatus.AWAITING_CONFIRM, EnumSet.of(TicketStatus.CLOSED, TicketStatus.REOPENED));
        transitions.put(TicketStatus.REOPENED, EnumSet.of(TicketStatus.IN_PROGRESS, TicketStatus.ASSIGNED));
        transitions.put(TicketStatus.SLA_WARNING, EnumSet.of(TicketStatus.IN_PROGRESS, TicketStatus.PENDING_APPROVAL, TicketStatus.AGENT_ANSWERED, TicketStatus.ESCALATED));
        transitions.put(TicketStatus.ESCALATED, EnumSet.of(TicketStatus.IN_PROGRESS, TicketStatus.PENDING_APPROVAL, TicketStatus.AGENT_ANSWERED));
        transitions.put(TicketStatus.CLOSED, EnumSet.of(TicketStatus.LABELED_S8, TicketStatus.REOPENED));
        transitions.put(TicketStatus.LABELED_S8, EnumSet.noneOf(TicketStatus.class));
    }

    public boolean canTransition(TicketStatus from, TicketStatus to, TicketPriority priority) {
        if (from == null || to == null) {
            return false;
        }
        Set<TicketStatus> allowed = transitions.getOrDefault(from, EnumSet.noneOf(TicketStatus.class));
        if (!allowed.contains(to)) {
            return false;
        }
        // P1 incidents cannot bypass PENDING_APPROVAL directly from IN_PROGRESS
        if (priority == TicketPriority.P1 && from == TicketStatus.IN_PROGRESS && to == TicketStatus.AGENT_ANSWERED) {
            return false;
        }
        return true;
    }

    public void assertTransition(TicketStatus from, TicketStatus to, TicketPriority priority) {
        if (!canTransition(from, to, priority)) {
            throw new BusinessRuleException(
                    "Chuyển trạng thái Ticket không hợp lệ: " + from + " -> " + to + " (priority=" + priority + ")"
            );
        }
    }
}

