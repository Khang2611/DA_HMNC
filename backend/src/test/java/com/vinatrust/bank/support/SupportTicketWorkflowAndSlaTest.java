package com.vinatrust.bank.support;

import com.vinatrust.bank.banking.contracts.BankingSupportContract;
import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.support.contracts.enums.ActionGroup;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ApprovalDecisionRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ReplyTicketRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.SubmitApprovalRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketSummaryDto;
import com.vinatrust.bank.support.internal.application.SupportSlaScheduler;
import com.vinatrust.bank.support.internal.application.SupportTicketWorkflowService;
import com.vinatrust.bank.support.internal.domain.AiFeedbackLogRepository;
import com.vinatrust.bank.support.internal.domain.SupportMessageRepository;
import com.vinatrust.bank.support.internal.domain.SupportTicket;
import com.vinatrust.bank.support.internal.domain.SupportTicketRepository;
import com.vinatrust.bank.support.internal.domain.TicketApproval;
import com.vinatrust.bank.support.internal.domain.TicketApprovalRepository;
import com.vinatrust.bank.support.internal.domain.TicketEventRepository;
import com.vinatrust.bank.support.internal.domain.TicketHandoverPackageRepository;
import com.vinatrust.bank.support.internal.domain.TicketStateMachine;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SupportTicketWorkflowAndSlaTest {

    @Mock private SupportTicketRepository ticketRepository;
    @Mock private TicketHandoverPackageRepository handoverRepository;
    @Mock private SupportMessageRepository messageRepository;
    @Mock private TicketEventRepository eventRepository;
    @Mock private TicketApprovalRepository approvalRepository;
    @Mock private AiFeedbackLogRepository feedbackLogRepository;
    @Mock private BankingSupportContract bankingSupportContract;

    private TicketStateMachine stateMachine;
    private SupportTicketWorkflowService workflowService;
    private SupportSlaScheduler slaScheduler;

    @BeforeEach
    void setUp() {
        stateMachine = new TicketStateMachine();
        workflowService = new SupportTicketWorkflowService(
                ticketRepository,
                handoverRepository,
                messageRepository,
                eventRepository,
                approvalRepository,
                feedbackLogRepository,
                stateMachine,
                bankingSupportContract
        );
        slaScheduler = new SupportSlaScheduler(ticketRepository, eventRepository, stateMachine);
    }

    private SupportTicket buildTicket(TicketStatus status, TicketPriority priority, Instant warnAt, Instant resolveAt) {
        return new SupportTicket(
                UUID.randomUUID(),
                "VTB-2026-0001",
                UUID.randomUUID(),
                UUID.randomUUID(),
                status,
                "lost_stolen_card",
                null,
                ActionGroup.C,
                priority,
                SupportTeam.EMERGENCY_FRAUD,
                "Bản nháp AI đề xuất khóa thẻ khẩn cấp.",
                priority == TicketPriority.P1,
                0.95,
                Instant.now().plus(15, ChronoUnit.MINUTES),
                warnAt,
                resolveAt
        );
    }

    @Test
    void p1CannotBypassApprovalAndMakerCannotSelfApprove() {
        UUID makerAgentId = UUID.randomUUID();
        UUID checkerLeadId = UUID.randomUUID();
        SupportTicket p1 = buildTicket(TicketStatus.IN_PROGRESS, TicketPriority.P1, null, null);

        when(ticketRepository.findById(p1.getId())).thenReturn(Optional.of(p1));

        // 1. Direct reply on P1 must be blocked
        assertThrows(
                BusinessRuleException.class,
                () -> workflowService.replyToTicket(p1.getId(), makerAgentId, new ReplyTicketRequest("Đã khóa thẻ", null))
        );

        // 2. Submit P1 for approval
        when(approvalRepository.countByTicketId(p1.getId())).thenReturn(0L);
        var approvalDto = workflowService.submitP1ForApproval(
                p1.getId(), makerAgentId, new SubmitApprovalRequest("Đề xuất khóa thẻ khẩn cấp cho khách.", "Check P1")
        );
        assertEquals(TicketStatus.PENDING_APPROVAL, p1.getStatus());
        assertEquals(1, approvalDto.approvalRound());

        // 3. Same agent trying to approve own P1 submission must fail Maker-Checker check
        TicketApproval pending = new TicketApproval(
                approvalDto.id(), p1.getId(), 1, makerAgentId, "Đề xuất khóa thẻ khẩn cấp cho khách."
        );
        when(approvalRepository.findFirstByTicketIdAndStatusOrderByApprovalRoundDesc(p1.getId(), "PENDING"))
                .thenReturn(Optional.of(pending));

        assertThrows(
                BusinessRuleException.class,
                () -> workflowService.approveP1Ticket(p1.getId(), makerAgentId, new ApprovalDecisionRequest("Tự duyệt", null))
        );

        // 4. Different TEAM_LEAD approves P1 -> transitions to AGENT_ANSWERED
        when(messageRepository.findByConversationIdOrderByDialogTurnAsc(p1.getConversationId())).thenReturn(List.of());
        when(feedbackLogRepository.findByTicketId(p1.getId())).thenReturn(Optional.empty());

        TicketSummaryDto approved = workflowService.approveP1Ticket(
                p1.getId(), checkerLeadId, new ApprovalDecisionRequest("Đã xác minh, đồng ý gửi", null)
        );
        assertEquals(TicketStatus.AGENT_ANSWERED, approved.status());
        assertEquals("APPROVED", pending.getStatus());
        verify(feedbackLogRepository, times(1)).save(any());
    }

    @Test
    void nonP1AgentReplyTransitionsAndLogsFeedback() {
        UUID agentId = UUID.randomUUID();
        SupportTicket p2 = buildTicket(TicketStatus.ASSIGNED, TicketPriority.P2, null, null);

        when(ticketRepository.findById(p2.getId())).thenReturn(Optional.of(p2));
        when(messageRepository.findByConversationIdOrderByDialogTurnAsc(p2.getConversationId())).thenReturn(List.of());
        when(feedbackLogRepository.findByTicketId(p2.getId())).thenReturn(Optional.empty());

        workflowService.claimTicket(p2.getId(), agentId, "AGENT");
        assertEquals(TicketStatus.IN_PROGRESS, p2.getStatus());

        TicketSummaryDto answered = workflowService.replyToTicket(
                p2.getId(), agentId, new ReplyTicketRequest("Ngân hàng đã ghi nhận tra soát giao dịch của Quý khách.", null)
        );
        assertEquals(TicketStatus.AGENT_ANSWERED, answered.status());
        verify(messageRepository, times(1)).save(any());
        verify(feedbackLogRepository, times(1)).save(any());
    }

    @Test
    void slaSchedulerTriggersWarningAndEscalatedOnSimulatedClock() {
        Instant base = Instant.parse("2026-12-28T10:00:00Z");
        SupportTicket tWarn = buildTicket(
                TicketStatus.ASSIGNED,
                TicketPriority.P2,
                base.plus(10, ChronoUnit.MINUTES),
                base.plus(60, ChronoUnit.MINUTES)
        );
        SupportTicket tEsc = buildTicket(
                TicketStatus.IN_PROGRESS,
                TicketPriority.P1,
                base.plus(5, ChronoUnit.MINUTES),
                base.plus(15, ChronoUnit.MINUTES)
        );

        when(ticketRepository.findByStatusInOrderByCreatedAtAsc(any())).thenReturn(List.of(tWarn, tEsc));

        // Simulate clock at base + 20 minutes: tWarn >= warnAt -> SLA_WARNING; tEsc >= resolveAt -> ESCALATED
        int updated = slaScheduler.checkAndEscalateTickets(base.plus(20, ChronoUnit.MINUTES));
        assertEquals(2, updated);
        assertEquals(TicketStatus.SLA_WARNING, tWarn.getStatus());
        assertTrue(tWarn.isSlaWarned());
        assertEquals(TicketStatus.ESCALATED, tEsc.getStatus());
        verify(eventRepository, times(2)).save(any());
    }
}

