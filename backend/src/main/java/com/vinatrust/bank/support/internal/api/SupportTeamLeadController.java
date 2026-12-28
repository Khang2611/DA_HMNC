package com.vinatrust.bank.support.internal.api;

import com.vinatrust.bank.shared.api.ApiResponse;
import com.vinatrust.bank.shared.util.SecurityUtils;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.ApprovalDecisionRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketApprovalDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketSummaryDto;
import com.vinatrust.bank.support.internal.application.SupportTicketWorkflowService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/support/tickets")
@PreAuthorize("hasRole('TEAM_LEAD')")
public class SupportTeamLeadController {

    private final SupportTicketWorkflowService workflowService;

    public SupportTeamLeadController(SupportTicketWorkflowService workflowService) {
        this.workflowService = workflowService;
    }

    @PostMapping("/{ticketId}/approve")
    public ResponseEntity<ApiResponse<TicketSummaryDto>> approveTicket(
            @PathVariable UUID ticketId,
            @RequestBody(required = false) ApprovalDecisionRequest request
    ) {
        UUID checkerLeadId = SecurityUtils.getCurrentUserId();
        TicketSummaryDto updated = workflowService.approveP1Ticket(ticketId, checkerLeadId, request);
        return ResponseEntity.ok(ApiResponse.success("Phê duyệt phản hồi P1 thành công", updated));
    }

    @PostMapping("/{ticketId}/reject")
    public ResponseEntity<ApiResponse<TicketApprovalDto>> rejectTicket(
            @PathVariable UUID ticketId,
            @RequestBody(required = false) ApprovalDecisionRequest request
    ) {
        UUID checkerLeadId = SecurityUtils.getCurrentUserId();
        TicketApprovalDto rejected = workflowService.rejectP1Ticket(ticketId, checkerLeadId, request);
        return ResponseEntity.ok(ApiResponse.success("Từ chối phản hồi P1 thành công", rejected));
    }
}

