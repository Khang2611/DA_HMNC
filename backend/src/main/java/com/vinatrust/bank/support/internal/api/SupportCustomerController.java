package com.vinatrust.bank.support.internal.api;

import com.vinatrust.bank.shared.api.ApiResponse;
import com.vinatrust.bank.shared.util.SecurityUtils;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConfirmSelfServiceRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConfirmSelfServiceResponse;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConversationMessageDto;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.CustomerTicketDto;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.SendSupportMessageRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.SupportChatResponse;
import com.vinatrust.bank.support.internal.application.SupportChatService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/support")
@PreAuthorize("hasRole('CUSTOMER')")
public class SupportCustomerController {

    private final SupportChatService supportChatService;

    public SupportCustomerController(SupportChatService supportChatService) {
        this.supportChatService = supportChatService;
    }

    @PostMapping("/messages")
    public ResponseEntity<ApiResponse<SupportChatResponse>> sendMessage(
            @Valid @RequestBody SendSupportMessageRequest request
    ) {
        UUID customerId = SecurityUtils.getCurrentUserId();
        SupportChatResponse response = supportChatService.sendMessage(customerId, request);
        return ResponseEntity.ok(ApiResponse.success("Xử lý yêu cầu hỗ trợ thành công", response));
    }

    @PostMapping("/messages/{messageId}/confirm")
    public ResponseEntity<ApiResponse<ConfirmSelfServiceResponse>> confirmSelfService(
            @PathVariable UUID messageId,
            @Valid @RequestBody ConfirmSelfServiceRequest request
    ) {
        UUID customerId = SecurityUtils.getCurrentUserId();
        ConfirmSelfServiceResponse response = supportChatService.confirmSelfService(messageId, customerId, request);
        return ResponseEntity.ok(ApiResponse.success("Cập nhật xác nhận hỗ trợ thành công", response));
    }

    @GetMapping("/conversations/{conversationId}/messages")
    public ResponseEntity<ApiResponse<List<ConversationMessageDto>>> getConversationMessages(
            @PathVariable UUID conversationId
    ) {
        UUID customerId = SecurityUtils.getCurrentUserId();
        List<ConversationMessageDto> messages = supportChatService.getConversationMessages(conversationId, customerId);
        return ResponseEntity.ok(ApiResponse.success("Lấy lịch sử hội thoại thành công", messages));
    }

    @GetMapping("/tickets")
    public ResponseEntity<ApiResponse<List<CustomerTicketDto>>> getMyTickets() {
        UUID customerId = SecurityUtils.getCurrentUserId();
        List<CustomerTicketDto> tickets = supportChatService.getCustomerTickets(customerId);
        return ResponseEntity.ok(ApiResponse.success("Lấy danh sách ticket hỗ trợ thành công", tickets));
    }
}

