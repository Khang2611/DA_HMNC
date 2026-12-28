package com.vinatrust.bank.support.internal.api.dto;

import com.vinatrust.bank.banking.contracts.dto.AccountOverviewDto;
import com.vinatrust.bank.banking.contracts.dto.CardOverviewDto;
import com.vinatrust.bank.support.contracts.enums.ActionGroup;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConversationMessageDto;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class SupportStaffDtos {

    private SupportStaffDtos() {
    }

    public record TicketSummaryDto(
            UUID id,
            String ticketCode,
            UUID conversationId,
            UUID customerId,
            TicketStatus status,
            String intent,
            String secondaryIntent,
            ActionGroup actionGroup,
            TicketPriority priority,
            SupportTeam assignedTeam,
            UUID assignedAgentId,
            boolean hardRuleTriggered,
            Double confidence,
            Instant slaAckDeadline,
            Instant slaWarningAt,
            Instant slaResolveDeadline,
            boolean slaWarned,
            Instant firstResponseAt,
            Instant createdAt,
            Instant updatedAt
    ) {
    }

    public record HandoverPackageDto(
            String triageCardJson,
            String similarTicketsJson,
            String draftReply,
            String safetyNote,
            String modelVersion,
            Instant createdAt
    ) {
    }

    public record TicketEventDto(
            UUID id,
            UUID ticketId,
            String fromStatus,
            String toStatus,
            UUID actorId,
            String actorRole,
            String note,
            String metadataJson,
            Instant createdAt
    ) {
    }

    public record TicketApprovalDto(
            UUID id,
            UUID ticketId,
            int approvalRound,
            UUID makerAgentId,
            UUID checkerLeadId,
            String status,
            String proposedReply,
            String rejectReason,
            Instant createdAt,
            Instant reviewedAt
    ) {
    }

    public record TicketDetailDto(
            TicketSummaryDto ticket,
            HandoverPackageDto handover,
            List<ConversationMessageDto> messages,
            List<TicketEventDto> events,
            List<TicketApprovalDto> approvals
    ) {
    }

    public record ReplyTicketRequest(
            @NotBlank(message = "Nội dung phản hồi không được để trống")
            String replyText,
            String note
    ) {
    }

    public record SubmitApprovalRequest(
            @NotBlank(message = "Nội dung đề xuất phê duyệt không được để trống")
            String proposedReply,
            String note
    ) {
    }

    public record ApprovalDecisionRequest(
            String note,
            String rejectReason
    ) {
    }

    public record AdminSlaOverviewDto(
            long totalTickets,
            long openTickets,
            long p1Tickets,
            long pendingApprovalTickets,
            long slaWarningTickets,
            long escalatedTickets,
            long closedTickets,
            Map<String, Long> byTeam,
            Map<String, Long> byStatus
    ) {
    }

    public record BankingActionRequest(
            String reason
    ) {
    }

    public record CustomerBankingSnapshotDto(
            List<AccountOverviewDto> accounts,
            List<CardOverviewDto> cards
    ) {
    }
}

