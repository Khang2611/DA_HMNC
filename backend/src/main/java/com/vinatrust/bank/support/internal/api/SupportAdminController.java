package com.vinatrust.bank.support.internal.api;

import com.vinatrust.bank.shared.api.ApiResponse;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.AdminSlaOverviewDto;
import com.vinatrust.bank.support.internal.api.dto.SupportStaffDtos.TicketEventDto;
import com.vinatrust.bank.support.internal.application.SupportTicketWorkflowService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/support/admin")
@PreAuthorize("hasRole('ADMIN')")
public class SupportAdminController {

    private final SupportTicketWorkflowService workflowService;

    public SupportAdminController(SupportTicketWorkflowService workflowService) {
        this.workflowService = workflowService;
    }

    @GetMapping("/sla-overview")
    public ResponseEntity<ApiResponse<AdminSlaOverviewDto>> getSlaOverview() {
        return ResponseEntity.ok(ApiResponse.success("Thống kê SLA thành công", workflowService.getAdminSlaOverview()));
    }

    @GetMapping("/audit-events")
    public ResponseEntity<ApiResponse<List<TicketEventDto>>> getRecentAuditEvents() {
        return ResponseEntity.ok(ApiResponse.success("Lấy nhật ký kiểm toán thành công", workflowService.getRecentAuditEvents()));
    }
}

