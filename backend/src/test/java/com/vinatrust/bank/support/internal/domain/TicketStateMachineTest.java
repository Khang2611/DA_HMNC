package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TicketStateMachineTest {

    private final TicketStateMachine fsm = new TicketStateMachine();

    @Test
    void allowsHappyPathIntakeToAssigned() {
        assertTrue(fsm.canTransition(TicketStatus.NEW, TicketStatus.MASKED_SCREENED, TicketPriority.P2));
        assertTrue(fsm.canTransition(TicketStatus.MASKED_SCREENED, TicketStatus.TRIAGED, TicketPriority.P2));
        assertTrue(fsm.canTransition(TicketStatus.TRIAGED, TicketStatus.ASSIGNED, TicketPriority.P2));
        assertTrue(fsm.canTransition(TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketPriority.P2));
        assertTrue(fsm.canTransition(TicketStatus.IN_PROGRESS, TicketStatus.AGENT_ANSWERED, TicketPriority.P2));
    }

    @Test
    void blocksP1FromBypassingTeamLeadApproval() {
        assertFalse(fsm.canTransition(TicketStatus.IN_PROGRESS, TicketStatus.AGENT_ANSWERED, TicketPriority.P1));
        assertThrows(
                BusinessRuleException.class,
                () -> fsm.assertTransition(TicketStatus.IN_PROGRESS, TicketStatus.AGENT_ANSWERED, TicketPriority.P1)
        );
        // Must go through PENDING_APPROVAL first
        assertTrue(fsm.canTransition(TicketStatus.IN_PROGRESS, TicketStatus.PENDING_APPROVAL, TicketPriority.P1));
        assertTrue(fsm.canTransition(TicketStatus.PENDING_APPROVAL, TicketStatus.AGENT_ANSWERED, TicketPriority.P1));
    }

    @Test
    void blocksTransitionsOutOfTerminalLabeledS8State() {
        for (TicketStatus target : TicketStatus.values()) {
            assertFalse(fsm.canTransition(TicketStatus.LABELED_S8, target, TicketPriority.P3));
        }
    }
}

