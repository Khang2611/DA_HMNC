package com.vinatrust.bank.support.internal.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class SupportDtos {

    private SupportDtos() {
    }

    public record SendSupportMessageRequest(
            UUID conversationId,
            @NotBlank(message = "Nội dung tin nhắn không được để trống")
            @Size(max = 2000, message = "Nội dung tin nhắn tối đa 2000 ký tự")
            String message,
            String channel
    ) {
    }

    public record SupportChatResponse(
            UUID conversationId,
            UUID customerMessageId,
            UUID replyMessageId,
            String route,
            String intent,
            String actionGroup,
            String priority,
            String assignedTeam,
            String replyText,
            String aiTransparencyLabel,
            List<String> citations,
            List<String> selfServiceSteps,
            String deepLinkScreen,
            UUID ticketId,
            String ticketCode,
            Instant slaResolveDeadline,
            boolean blocked,
            String blockReason
    ) {
    }

    public record ConfirmSelfServiceRequest(
            boolean resolved,
            @Min(1) @Max(5) Short csatScore,
            String feedbackNote
    ) {
    }

    public record ConfirmSelfServiceResponse(
            UUID conversationId,
            String status,
            Short csatScore,
            UUID ticketId,
            String ticketCode,
            Instant slaResolveDeadline
    ) {
    }

    public record ConversationMessageDto(
            UUID id,
            int dialogTurn,
            String actorRole,
            String maskedContent,
            boolean aiAssisted,
            String aiTransparencyLabel,
            Instant createdAt
    ) {
    }
}

