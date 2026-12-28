package com.vinatrust.bank.support.internal.api;

import com.vinatrust.bank.shared.api.ApiResponse;
import com.vinatrust.bank.shared.util.SecurityUtils;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConversationMessageDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.BankingActionRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.CustomerBankingSnapshotDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ReplyTicketRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.SubmitApprovalRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketApprovalDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketDetailDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketSummaryDto;
import com.vinatrust.bank.support.internal.application.SupportTicketWorkflowService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/support/staff")
@PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD', 'ADMIN')")
public class SupportStaffController {

    private final SupportTicketWorkflowService workflowService;

    public SupportStaffController(SupportTicketWorkflowService workflowService) {
        this.workflowService = workflowService;
    }

    @GetMapping("/tickets")
    public ResponseEntity<ApiResponse<List<TicketSummaryDto>>> listTickets(
            @RequestParam(required = false) SupportTeam team,
            @RequestParam(required = false) TicketStatus status
    ) {
        List<TicketSummaryDto> tickets = workflowService.listTickets(team, status);
        return ResponseEntity.ok(ApiResponse.success("Lấy danh sách ticket thành công", tickets));
    }

    @GetMapping("/tickets/{ticketId}")
    public ResponseEntity<ApiResponse<TicketDetailDto>> getTicketDetail(@PathVariable UUID ticketId) {
        TicketDetailDto detail = workflowService.getTicketDetail(ticketId);
        return ResponseEntity.ok(ApiResponse.success("Lấy chi tiết ticket thành công", detail));
    }

    @PostMapping("/tickets/{ticketId}/claim")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<TicketSummaryDto>> claimTicket(@PathVariable UUID ticketId) {
        UUID agentId = SecurityUtils.getCurrentUserId();
        TicketSummaryDto updated = workflowService.claimTicket(ticketId, agentId, "AGENT");
        return ResponseEntity.ok(ApiResponse.success("Tiếp nhận ticket thành công", updated));
    }

    @PostMapping("/tickets/{ticketId}/reply")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<TicketSummaryDto>> replyToTicket(
            @PathVariable UUID ticketId,
            @Valid @RequestBody ReplyTicketRequest request
    ) {
        UUID agentId = SecurityUtils.getCurrentUserId();
        TicketSummaryDto updated = workflowService.replyToTicket(ticketId, agentId, request);
        return ResponseEntity.ok(ApiResponse.success("Gửi phản hồi ticket thành công", updated));
    }

    @PostMapping("/tickets/{ticketId}/submit-approval")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<TicketApprovalDto>> submitForApproval(
            @PathVariable UUID ticketId,
            @Valid @RequestBody SubmitApprovalRequest request
    ) {
        UUID makerAgentId = SecurityUtils.getCurrentUserId();
        TicketApprovalDto approval = workflowService.submitP1ForApproval(ticketId, makerAgentId, request);
        return ResponseEntity.ok(ApiResponse.success("Gửi yêu cầu phê duyệt P1 thành công", approval));
    }

    @GetMapping("/tickets/{ticketId}/banking")
    public ResponseEntity<ApiResponse<CustomerBankingSnapshotDto>> getCustomerBanking(@PathVariable UUID ticketId) {
        return ResponseEntity.ok(ApiResponse.success(
                "Lấy thông tin tài khoản và thẻ khách hàng thành công",
                workflowService.getCustomerBankingSnapshot(ticketId)
        ));
    }

    @PostMapping("/tickets/{ticketId}/accounts/{accountId}/freeze")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<Void>> freezeAccount(
            @PathVariable UUID ticketId,
            @PathVariable UUID accountId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        workflowService.freezeCustomerAccount(
                ticketId,
                accountId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Phong tỏa tài khoản khách hàng thành công", null));
    }

    @PostMapping("/tickets/{ticketId}/accounts/{accountId}/unfreeze")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<Void>> unfreezeAccount(
            @PathVariable UUID ticketId,
            @PathVariable UUID accountId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        workflowService.unfreezeCustomerAccount(
                ticketId,
                accountId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Mở phong tỏa tài khoản khách hàng thành công", null));
    }

    @PostMapping("/tickets/{ticketId}/cards/{cardId}/lock")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<Void>> lockCard(
            @PathVariable UUID ticketId,
            @PathVariable UUID cardId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        workflowService.lockCustomerCard(
                ticketId,
                cardId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Tạm khóa thẻ khách hàng thành công", null));
    }

    @PostMapping("/tickets/{ticketId}/cards/{cardId}/unlock")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<Void>> unlockCard(
            @PathVariable UUID ticketId,
            @PathVariable UUID cardId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        workflowService.unlockCustomerCard(
                ticketId,
                cardId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Mở khóa thẻ khách hàng thành công", null));
    }

    @PostMapping("/tickets/{ticketId}/cards/{cardId}/lock-permanent")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<Void>> permanentlyLockCard(
            @PathVariable UUID ticketId,
            @PathVariable UUID cardId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        workflowService.permanentlyLockCustomerCard(
                ticketId,
                cardId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Khóa thẻ khách hàng vĩnh viễn thành công", null));
    }

    @PostMapping("/tickets/{ticketId}/close")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<TicketSummaryDto>> closeTicket(
            @PathVariable UUID ticketId,
            @RequestBody(required = false) BankingActionRequest request
    ) {
        TicketSummaryDto closed = workflowService.closeTicket(
                ticketId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request != null ? request.reason() : null
        );
        return ResponseEntity.ok(ApiResponse.success("Đóng ticket thành công", closed));
    }

    @PostMapping("/tickets/{ticketId}/chat")
    @PreAuthorize("hasAnyRole('AGENT', 'TEAM_LEAD')")
    public ResponseEntity<ApiResponse<ConversationMessageDto>> sendStaffChat(
            @PathVariable UUID ticketId,
            @Valid @RequestBody ReplyTicketRequest request
    ) {
        ConversationMessageDto msg = workflowService.sendStaffChatMessage(
                ticketId,
                SecurityUtils.getCurrentUserId(),
                resolveStaffRole(),
                request.replyText()
        );
        return ResponseEntity.ok(ApiResponse.success("Gửi tin nhắn tư vấn thành công", msg));
    }

    private String resolveStaffRole() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getAuthorities().stream().anyMatch(a -> "ROLE_TEAM_LEAD".equals(a.getAuthority()))) {
            return "TEAM_LEAD";
        }
        return "AGENT";
    }
}

