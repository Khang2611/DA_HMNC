package com.vinatrust.bank.support.internal.application;

import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.domain.SupportTicket;
import com.vinatrust.bank.support.internal.domain.SupportTicketRepository;
import com.vinatrust.bank.support.internal.domain.TicketEvent;
import com.vinatrust.bank.support.internal.domain.TicketEventRepository;
import com.vinatrust.bank.support.internal.domain.TicketStateMachine;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class SupportSlaScheduler {

    private static final UUID SYSTEM_ACTOR_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final List<TicketStatus> ACTIVE_STATUSES = List.of(
            TicketStatus.ASSIGNED,
            TicketStatus.IN_PROGRESS,
            TicketStatus.PENDING_APPROVAL,
            TicketStatus.SLA_WARNING,
            TicketStatus.REOPENED
    );

    private final SupportTicketRepository ticketRepository;
    private final TicketEventRepository eventRepository;
    private final TicketStateMachine stateMachine;

    public SupportSlaScheduler(
            SupportTicketRepository ticketRepository,
            TicketEventRepository eventRepository,
            TicketStateMachine stateMachine
    ) {
        this.ticketRepository = ticketRepository;
        this.eventRepository = eventRepository;
        this.stateMachine = stateMachine;
    }

    @Scheduled(fixedDelayString = "${app.support.sla.poll-interval-ms:60000}")
    @Transactional
    public void pollSlaDeadlines() {
        checkAndEscalateTickets(Instant.now());
    }

    @Transactional
    public int checkAndEscalateTickets(Instant now) {
        List<SupportTicket> active = ticketRepository.findByStatusInOrderByCreatedAtAsc(ACTIVE_STATUSES);
        int updatedCount = 0;

        for (SupportTicket ticket : active) {
            TicketStatus current = ticket.getStatus();
            if (ticket.getSlaResolveDeadline() != null
                    && !now.isBefore(ticket.getSlaResolveDeadline())
                    && current != TicketStatus.ESCALATED
                    && stateMachine.canTransition(current, TicketStatus.ESCALATED, ticket.getPriority())) {
                ticket.transitionTo(TicketStatus.ESCALATED);
                ticketRepository.save(ticket);
                eventRepository.save(new TicketEvent(
                        UUID.randomUUID(),
                        ticket.getId(),
                        current.name(),
                        TicketStatus.ESCALATED.name(),
                        SYSTEM_ACTOR_ID,
                        "AI_AGENT",
                        "SLA quá hạn xử lý -> tự động leo thang (ESCALATED)",
                        "{}"
                ));
                updatedCount++;
            } else if (ticket.getSlaWarningAt() != null
                    && !now.isBefore(ticket.getSlaWarningAt())
                    && !ticket.isSlaWarned()
                    && current != TicketStatus.SLA_WARNING
                    && current != TicketStatus.ESCALATED
                    && stateMachine.canTransition(current, TicketStatus.SLA_WARNING, ticket.getPriority())) {
                ticket.markSlaWarned();
                ticketRepository.save(ticket);
                eventRepository.save(new TicketEvent(
                        UUID.randomUUID(),
                        ticket.getId(),
                        current.name(),
                        TicketStatus.SLA_WARNING.name(),
                        SYSTEM_ACTOR_ID,
                        "AI_AGENT",
                        "SLA sắp đến hạn -> cảnh báo (SLA_WARNING)",
                        "{}"
                ));
                updatedCount++;
            }
        }
        return updatedCount;
    }
}

