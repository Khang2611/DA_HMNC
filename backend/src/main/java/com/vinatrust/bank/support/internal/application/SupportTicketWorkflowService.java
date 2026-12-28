package com.vinatrust.bank.support.internal.application;

import com.vinatrust.bank.banking.contracts.BankingSupportContract;
import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.shared.exception.ResourceNotFoundException;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConversationMessageDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.AdminSlaOverviewDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ApprovalDecisionRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.CustomerBankingSnapshotDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.HandoverPackageDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ReplyTicketRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.SubmitApprovalRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketApprovalDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketDetailDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketEventDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketSummaryDto;
import com.vinatrust.bank.support.internal.domain.AiFeedbackLog;
import com.vinatrust.bank.support.internal.domain.AiFeedbackLogRepository;
import com.vinatrust.bank.support.internal.domain.SupportMessage;
import com.vinatrust.bank.support.internal.domain.SupportMessageRepository;
import com.vinatrust.bank.support.internal.domain.SupportTicket;
import com.vinatrust.bank.support.internal.domain.SupportTicketRepository;
import com.vinatrust.bank.support.internal.domain.TicketApproval;
import com.vinatrust.bank.support.internal.domain.TicketApprovalRepository;
import com.vinatrust.bank.support.internal.domain.TicketEvent;
import com.vinatrust.bank.support.internal.domain.TicketEventRepository;
import com.vinatrust.bank.support.internal.domain.TicketHandoverPackage;
import com.vinatrust.bank.support.internal.domain.TicketHandoverPackageRepository;
import com.vinatrust.bank.support.internal.domain.TicketStateMachine;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SupportTicketWorkflowService {

    private final SupportTicketRepository ticketRepository;
    private final TicketHandoverPackageRepository handoverRepository;
    private final SupportMessageRepository messageRepository;
    private final TicketEventRepository eventRepository;
    private final TicketApprovalRepository approvalRepository;
    private final AiFeedbackLogRepository feedbackLogRepository;
    private final TicketStateMachine stateMachine;
    private final BankingSupportContract bankingSupportContract;

    public SupportTicketWorkflowService(
            SupportTicketRepository ticketRepository,
            TicketHandoverPackageRepository handoverRepository,
            SupportMessageRepository messageRepository,
            TicketEventRepository eventRepository,
            TicketApprovalRepository approvalRepository,
            AiFeedbackLogRepository feedbackLogRepository,
            TicketStateMachine stateMachine,
            BankingSupportContract bankingSupportContract
    ) {
        this.ticketRepository = ticketRepository;
        this.handoverRepository = handoverRepository;
        this.messageRepository = messageRepository;
        this.eventRepository = eventRepository;
        this.approvalRepository = approvalRepository;
        this.feedbackLogRepository = feedbackLogRepository;
        this.stateMachine = stateMachine;
        this.bankingSupportContract = bankingSupportContract;
    }

    @Transactional(readOnly = true)
    public List<TicketSummaryDto> listTickets(SupportTeam team, TicketStatus status) {
        List<SupportTicket> tickets;
        if (team != null && status != null) {
            tickets = ticketRepository.findByAssignedTeamAndStatusOrderByCreatedAtDesc(team, status);
        } else if (team != null) {
            tickets = ticketRepository.findByAssignedTeamOrderByCreatedAtDesc(team);
        } else if (status != null) {
            tickets = ticketRepository.findByStatusOrderByCreatedAtAsc(status);
        } else {
            tickets = ticketRepository.findAllByOrderByCreatedAtDesc();
        }
        return tickets.stream().map(this::toSummaryDto).toList();
    }

    @Transactional(readOnly = true)
    public TicketDetailDto getTicketDetail(UUID ticketId) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        HandoverPackageDto handoverDto = handoverRepository.findByTicketId(ticketId)
                .map(this::toHandoverDto)
                .orElse(null);

        List<ConversationMessageDto> messages = messageRepository
                .findByConversationIdOrderByDialogTurnAsc(ticket.getConversationId())
                .stream()
                .map(this::toMessageDto)
                .toList();

        List<TicketEventDto> events = eventRepository.findByTicketIdOrderByCreatedAtAsc(ticketId)
                .stream()
                .map(this::toEventDto)
                .toList();

        List<TicketApprovalDto> approvals = approvalRepository.findByTicketIdOrderByApprovalRoundDesc(ticketId)
                .stream()
                .map(this::toApprovalDto)
                .toList();

        return new TicketDetailDto(toSummaryDto(ticket), handoverDto, messages, events, approvals);
    }

    @Transactional
    public TicketSummaryDto claimTicket(UUID ticketId, UUID agentId, String actorRole) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.IN_PROGRESS, ticket.getPriority());

        ticket.assignAgent(agentId);
        ticket.transitionTo(TicketStatus.IN_PROGRESS);
        ticketRepository.save(ticket);

        recordEvent(ticketId, prev, TicketStatus.IN_PROGRESS, agentId, actorRole, "Nhân viên tiếp nhận xử lý ticket");
        return toSummaryDto(ticket);
    }

    @Transactional
    public TicketSummaryDto replyToTicket(UUID ticketId, UUID agentId, ReplyTicketRequest request) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        if (ticket.getPriority() == TicketPriority.P1) {
            throw new BusinessRuleException(
                    "Ticket P1 bắt buộc phải gửi Trưởng nhóm phê duyệt (Maker-Checker) trước khi phản hồi khách hàng"
            );
        }

        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.AGENT_ANSWERED, ticket.getPriority());

        ticket.assignAgent(agentId);
        ticket.completeAgentReply(request.replyText());
        ticketRepository.save(ticket);

        appendAgentMessage(ticket.getConversationId(), agentId, "AGENT", request.replyText());
        recordEvent(
                ticketId,
                prev,
                TicketStatus.AGENT_ANSWERED,
                agentId,
                "AGENT",
                request.note() != null ? request.note() : "Nhân viên đã gửi phản hồi cho khách hàng"
        );
        recordS8Feedback(ticket, request.replyText(), agentId);
        return toSummaryDto(ticket);
    }

    @Transactional
    public TicketApprovalDto submitP1ForApproval(UUID ticketId, UUID makerAgentId, SubmitApprovalRequest request) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.PENDING_APPROVAL, ticket.getPriority());

        ticket.assignAgent(makerAgentId);
        ticket.transitionTo(TicketStatus.PENDING_APPROVAL);
        ticketRepository.save(ticket);

        int nextRound = (int) approvalRepository.countByTicketId(ticketId) + 1;
        TicketApproval approval = new TicketApproval(
                UUID.randomUUID(),
                ticketId,
                nextRound,
                makerAgentId,
                request.proposedReply()
        );
        approvalRepository.save(approval);

        recordEvent(
                ticketId,
                prev,
                TicketStatus.PENDING_APPROVAL,
                makerAgentId,
                "AGENT",
                request.note() != null ? request.note() : "Gửi Trưởng nhóm phê duyệt P1 (vòng " + nextRound + ")"
        );
        return toApprovalDto(approval);
    }

    @Transactional
    public TicketSummaryDto approveP1Ticket(UUID ticketId, UUID checkerLeadId, ApprovalDecisionRequest request) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        TicketApproval pending = approvalRepository
                .findFirstByTicketIdAndStatusOrderByApprovalRoundDesc(ticketId, "PENDING")
                .orElseThrow(() -> new BusinessRuleException("Không có yêu cầu phê duyệt PENDING cho ticket này"));

        if (pending.getMakerAgentId().equals(checkerLeadId)) {
            throw new BusinessRuleException(
                    "Vi phạm Maker-Checker: Trưởng nhóm phê duyệt không được trùng với nhân viên đã soạn phản hồi"
            );
        }

        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.AGENT_ANSWERED, ticket.getPriority());

        pending.approve(checkerLeadId);
        approvalRepository.save(pending);

        ticket.completeAgentReply(pending.getProposedReply());
        ticketRepository.save(ticket);

        appendAgentMessage(ticket.getConversationId(), checkerLeadId, "TEAM_LEAD", pending.getProposedReply());
        recordEvent(
                ticketId,
                prev,
                TicketStatus.AGENT_ANSWERED,
                checkerLeadId,
                "TEAM_LEAD",
                request != null && request.note() != null
                        ? request.note()
                        : "Trưởng nhóm đã phê duyệt phản hồi P1 (vòng " + pending.getApprovalRound() + ")"
        );
        recordS8Feedback(ticket, pending.getProposedReply(), checkerLeadId);
        return toSummaryDto(ticket);
    }

    @Transactional
    public TicketApprovalDto rejectP1Ticket(UUID ticketId, UUID checkerLeadId, ApprovalDecisionRequest request) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        TicketApproval pending = approvalRepository
                .findFirstByTicketIdAndStatusOrderByApprovalRoundDesc(ticketId, "PENDING")
                .orElseThrow(() -> new BusinessRuleException("Không có yêu cầu phê duyệt PENDING cho ticket này"));

        if (pending.getMakerAgentId().equals(checkerLeadId)) {
            throw new BusinessRuleException(
                    "Vi phạm Maker-Checker: Trưởng nhóm từ chối không được trùng với nhân viên đã soạn phản hồi"
            );
        }

        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.IN_PROGRESS, ticket.getPriority());

        String reason = (request != null && request.rejectReason() != null && !request.rejectReason().isBlank())
                ? request.rejectReason()
                : "Cần bổ sung thông tin xác minh trước khi gửi khách hàng";
        pending.reject(checkerLeadId, reason);
        approvalRepository.save(pending);

        ticket.transitionTo(TicketStatus.IN_PROGRESS);
        ticketRepository.save(ticket);

        recordEvent(
                ticketId,
                prev,
                TicketStatus.IN_PROGRESS,
                checkerLeadId,
                "TEAM_LEAD",
                "Trưởng nhóm từ chối phê duyệt P1: " + reason
        );
        return toApprovalDto(pending);
    }

    @Transactional(readOnly = true)
    public AdminSlaOverviewDto getAdminSlaOverview() {
        List<SupportTicket> all = ticketRepository.findAll();
        long p1 = 0;
        long pendingApproval = 0;
        long slaWarning = 0;
        long escalated = 0;
        long closed = 0;
        Map<String, Long> byTeam = new LinkedHashMap<>();
        Map<String, Long> byStatus = new LinkedHashMap<>();

        for (SupportTicket t : all) {
            if (t.getPriority() == TicketPriority.P1) {
                p1++;
            }
            TicketStatus st = t.getStatus();
            if (st == TicketStatus.PENDING_APPROVAL) {
                pendingApproval++;
            } else if (st == TicketStatus.SLA_WARNING) {
                slaWarning++;
            } else if (st == TicketStatus.ESCALATED) {
                escalated++;
            } else if (st == TicketStatus.CLOSED || st == TicketStatus.LABELED_S8) {
                closed++;
            }
            byTeam.merge(t.getAssignedTeam().name(), 1L, Long::sum);
            byStatus.merge(st.name(), 1L, Long::sum);
        }

        long open = all.size() - closed;
        return new AdminSlaOverviewDto(
                all.size(),
                open,
                p1,
                pendingApproval,
                slaWarning,
                escalated,
                closed,
                byTeam,
                byStatus
        );
    }

    @Transactional(readOnly = true)
    public List<TicketEventDto> getRecentAuditEvents() {
        return eventRepository.findTop100ByOrderByCreatedAtDesc()
                .stream()
                .map(this::toEventDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public CustomerBankingSnapshotDto getCustomerBankingSnapshot(UUID ticketId) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        return new CustomerBankingSnapshotDto(
                bankingSupportContract.getCustomerAccounts(ticket.getCustomerId()),
                bankingSupportContract.getCustomerCards(ticket.getCustomerId())
        );
    }

    @Transactional
    public void freezeCustomerAccount(UUID ticketId, UUID accountId, UUID actorId, String actorRole, String reason) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        assertBankingActionAllowed(ticket, actorRole);
        String note = (reason != null && !reason.isBlank()) ? reason : "Phong tỏa tài khoản theo xử lý ticket " + ticket.getTicketCode();
        bankingSupportContract.freezeAccount(accountId, note);
        recordEvent(ticketId, ticket.getStatus(), ticket.getStatus(), actorId, actorRole, "BANKING_ACTION: FREEZE_ACCOUNT (" + accountId + ") - " + note);
    }

    @Transactional
    public void unfreezeCustomerAccount(UUID ticketId, UUID accountId, UUID actorId, String actorRole, String reason) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        assertBankingActionAllowed(ticket, actorRole);
        String note = (reason != null && !reason.isBlank()) ? reason : "Mở phong tỏa tài khoản theo xử lý ticket " + ticket.getTicketCode();
        bankingSupportContract.unfreezeAccount(accountId, note);
        recordEvent(ticketId, ticket.getStatus(), ticket.getStatus(), actorId, actorRole, "BANKING_ACTION: UNFREEZE_ACCOUNT (" + accountId + ") - " + note);
    }

    @Transactional
    public void lockCustomerCard(UUID ticketId, UUID cardId, UUID actorId, String actorRole, String reason) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        assertBankingActionAllowed(ticket, actorRole);
        String note = (reason != null && !reason.isBlank()) ? reason : "Tạm khóa thẻ theo xử lý ticket " + ticket.getTicketCode();
        bankingSupportContract.lockCard(cardId, note);
        recordEvent(ticketId, ticket.getStatus(), ticket.getStatus(), actorId, actorRole, "BANKING_ACTION: LOCK_CARD (" + cardId + ") - " + note);
    }

    @Transactional
    public void unlockCustomerCard(UUID ticketId, UUID cardId, UUID actorId, String actorRole, String reason) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        assertBankingActionAllowed(ticket, actorRole);
        String note = (reason != null && !reason.isBlank()) ? reason : "Mở khóa thẻ theo xử lý ticket " + ticket.getTicketCode();
        bankingSupportContract.unlockCard(cardId, note);
        recordEvent(ticketId, ticket.getStatus(), ticket.getStatus(), actorId, actorRole, "BANKING_ACTION: UNLOCK_CARD (" + cardId + ") - " + note);
    }

    @Transactional
    public void permanentlyLockCustomerCard(UUID ticketId, UUID cardId, UUID actorId, String actorRole, String reason) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        assertBankingActionAllowed(ticket, actorRole);
        String note = (reason != null && !reason.isBlank()) ? reason : "Khóa thẻ vĩnh viễn theo xử lý ticket " + ticket.getTicketCode();
        bankingSupportContract.permanentlyLockCard(cardId, note);
        recordEvent(ticketId, ticket.getStatus(), ticket.getStatus(), actorId, actorRole, "BANKING_ACTION: PERMANENT_LOCK_CARD (" + cardId + ") - " + note);
    }

    @Transactional
    public TicketSummaryDto closeTicket(UUID ticketId, UUID actorId, String actorRole, String note) {
        SupportTicket ticket = findTicketOrThrow(ticketId);
        TicketStatus prev = ticket.getStatus();
        stateMachine.assertTransition(prev, TicketStatus.CLOSED, ticket.getPriority());
        ticket.closeTicket();
        ticketRepository.save(ticket);
        recordEvent(ticketId, prev, TicketStatus.CLOSED, actorId, actorRole, note != null ? note : "Đóng ticket sau khi xử lý xong");
        return toSummaryDto(ticket);
    }

    @Transactional
    public ConversationMessageDto sendStaffChatMessage(UUID ticketId, UUID actorId, String actorRole, String message) {
        if (message == null || message.isBlank()) {
            throw new BusinessRuleException("Nội dung tin nhắn tư vấn không được để trống");
        }
        SupportTicket ticket = findTicketOrThrow(ticketId);
        if (ticket.getStatus() == TicketStatus.ASSIGNED
                && stateMachine.canTransition(TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, ticket.getPriority())) {
            ticket.assignAgent(actorId);
            ticket.transitionTo(TicketStatus.IN_PROGRESS);
            ticketRepository.save(ticket);
            recordEvent(ticketId, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, actorId, actorRole, "Nhân viên bắt đầu tư vấn trực tiếp");
        }

        List<SupportMessage> existing = messageRepository.findByConversationIdOrderByDialogTurnAsc(ticket.getConversationId());
        int nextTurn = existing.isEmpty() ? 1 : existing.getLast().getDialogTurn() + 1;
        SupportMessage msg = new SupportMessage(
                UUID.randomUUID(),
                ticket.getConversationId(),
                nextTurn,
                actorId,
                actorRole,
                message.trim(),
                false,
                null,
                "[]",
                "NOT_APPLICABLE"
        );
        messageRepository.save(msg);
        return toMessageDto(msg);
    }

    private void assertBankingActionAllowed(SupportTicket ticket, String actorRole) {
        if (ticket.getPriority() == TicketPriority.P1
                && ticket.getStatus() != TicketStatus.AGENT_ANSWERED
                && !"TEAM_LEAD".equals(actorRole)) {
            throw new BusinessRuleException(
                    "Thao tác Core Banking cho ca P1 yêu cầu Trưởng nhóm (TEAM_LEAD) hoặc phải qua phê duyệt Maker-Checker trước"
            );
        }
    }

    private SupportTicket findTicketOrThrow(UUID ticketId) {
        return ticketRepository.findById(ticketId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy ticket: " + ticketId));
    }

    private void appendAgentMessage(UUID conversationId, UUID actorId, String actorRole, String content) {
        List<SupportMessage> existing = messageRepository.findByConversationIdOrderByDialogTurnAsc(conversationId);
        int nextTurn = existing.isEmpty() ? 1 : existing.getLast().getDialogTurn() + 1;
        SupportMessage msg = new SupportMessage(
                UUID.randomUUID(),
                conversationId,
                nextTurn,
                actorId,
                actorRole,
                content,
                false,
                null,
                "[]",
                "NOT_APPLICABLE"
        );
        messageRepository.save(msg);
    }

    private void recordEvent(
            UUID ticketId,
            TicketStatus fromStatus,
            TicketStatus toStatus,
            UUID actorId,
            String actorRole,
            String note
    ) {
        TicketEvent event = new TicketEvent(
                UUID.randomUUID(),
                ticketId,
                fromStatus != null ? fromStatus.name() : null,
                toStatus.name(),
                actorId,
                actorRole,
                note,
                "{}"
        );
        eventRepository.save(event);
    }

    private void recordS8Feedback(SupportTicket ticket, String finalReply, UUID reviewerId) {
        if (feedbackLogRepository.findByTicketId(ticket.getId()).isPresent()) {
            return;
        }
        String draft = ticket.getAiDraft() != null ? ticket.getAiDraft() : "";
        String finalTxt = finalReply != null ? finalReply : "";
        int distChars = levenshteinChars(draft, finalTxt);
        int maxLen = Math.max(draft.length(), finalTxt.length());
        double ratio = maxLen > 0 ? Math.min(1.0, (double) distChars / maxLen) : 0.0;
        int distWords = Math.abs(
                (draft.isBlank() ? 0 : draft.trim().split("\\s+").length)
                        - (finalTxt.isBlank() ? 0 : finalTxt.trim().split("\\s+").length)
        );

        AiFeedbackLog log = new AiFeedbackLog(
                UUID.randomUUID(),
                ticket.getId(),
                ticket.getIntent(),
                ticket.getActionGroup().name(),
                ticket.getPriority().name(),
                distChars,
                distWords,
                ratio,
                reviewerId
        );
        feedbackLogRepository.save(log);
    }

    private static int levenshteinChars(String a, String b) {
        if (a.equals(b)) {
            return 0;
        }
        int m = Math.min(a.length(), 800);
        int n = Math.min(b.length(), 800);
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            for (int j = 1; j <= n; j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }

    private TicketSummaryDto toSummaryDto(SupportTicket t) {
        return new TicketSummaryDto(
                t.getId(),
                t.getTicketCode(),
                t.getConversationId(),
                t.getCustomerId(),
                t.getStatus(),
                t.getIntent(),
                t.getSecondaryIntent(),
                t.getActionGroup(),
                t.getPriority(),
                t.getAssignedTeam(),
                t.getAssignedAgentId(),
                t.isHardRuleTriggered(),
                t.getConfidence(),
                t.getSlaAckDeadline(),
                t.getSlaWarningAt(),
                t.getSlaResolveDeadline(),
                t.isSlaWarned(),
                t.getFirstResponseAt(),
                t.getCreatedAt(),
                t.getUpdatedAt()
        );
    }

    private HandoverPackageDto toHandoverDto(TicketHandoverPackage h) {
        return new HandoverPackageDto(
                h.getTriageCardJson(),
                h.getSimilarTicketsJson(),
                h.getDraftReply(),
                h.getSafetyNote(),
                h.getModelVersion(),
                h.getCreatedAt()
        );
    }

    private ConversationMessageDto toMessageDto(SupportMessage m) {
        return new ConversationMessageDto(
                m.getId(),
                m.getDialogTurn(),
                m.getActorRole(),
                m.getMaskedContent(),
                m.isAiAssisted(),
                m.getAiTransparencyLabel(),
                m.getCreatedAt()
        );
    }

    private TicketEventDto toEventDto(TicketEvent e) {
        return new TicketEventDto(
                e.getId(),
                e.getTicketId(),
                e.getFromStatus(),
                e.getToStatus(),
                e.getActorId(),
                e.getActorRole(),
                e.getNote(),
                e.getMetadataJson(),
                e.getCreatedAt()
        );
    }

    private TicketApprovalDto toApprovalDto(TicketApproval a) {
        return new TicketApprovalDto(
                a.getId(),
                a.getTicketId(),
                a.getApprovalRound(),
                a.getMakerAgentId(),
                a.getCheckerLeadId(),
                a.getStatus(),
                a.getProposedReply(),
                a.getRejectReason(),
                a.getCreatedAt(),
                a.getReviewedAt()
        );
    }
}

