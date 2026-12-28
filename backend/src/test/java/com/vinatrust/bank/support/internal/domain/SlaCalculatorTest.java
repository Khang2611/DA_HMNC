package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SlaCalculatorTest {

    private final SlaProperties props = new SlaProperties(0.75, 5, 15, 4, 60, 30, 24, 3, 48);
    private final SlaCalculator calculator = new SlaCalculator(props);

    @Test
    void p1EmergencyHas5MinAckAnd15MinResolve() {
        Instant base = Instant.parse("2026-12-21T02:00:00Z");
        SlaCalculator.SlaDeadlines sla = calculator.calculate(base, SupportTeam.EMERGENCY_FRAUD, TicketPriority.P1);

        assertEquals(5, Duration.between(base, sla.ackDeadline()).toMinutes());
        assertEquals(15, Duration.between(base, sla.resolveDeadline()).toMinutes());
        assertTrue(sla.warningAt().isAfter(base) && sla.warningAt().isBefore(sla.resolveDeadline()));
    }

    @Test
    void cardPosHas60DayClaimWindow() {
        Instant base = Instant.parse("2026-12-21T02:00:00Z");
        SlaCalculator.SlaDeadlines sla = calculator.calculate(base, SupportTeam.CARD_POS, TicketPriority.P2);

        assertEquals(60, Duration.between(base, sla.resolveDeadline()).toDays());
    }

    @Test
    void napasDisputeSkipsWeekendIn4BusinessDays() {
        // Monday 2026-12-21 -> +4 business days = Friday 2026-12-25 (4 days)
        Instant monday = Instant.parse("2026-12-21T03:00:00Z");
        SlaCalculator.SlaDeadlines monSla = calculator.calculate(monday, SupportTeam.TRANSFER_DISPUTE_247, TicketPriority.P2);
        assertEquals(4, Duration.between(monday, monSla.resolveDeadline()).toDays());

        // Thursday 2026-12-24 -> +4 business days skips Sat/Sun = Wednesday 2026-12-30 (6 calendar days)
        Instant thursday = Instant.parse("2026-12-24T03:00:00Z");
        SlaCalculator.SlaDeadlines thuSla = calculator.calculate(thursday, SupportTeam.TRANSFER_DISPUTE_247, TicketPriority.P2);
        assertEquals(6, Duration.between(thursday, thuSla.resolveDeadline()).toDays());
    }
}

