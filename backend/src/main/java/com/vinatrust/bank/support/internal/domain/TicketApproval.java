package com.vinatrust.bank.support.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "ticket_approvals", schema = "helpdesk")
public class TicketApproval {

    @Id
    private UUID id;

    @Column(name = "ticket_id", nullable = false)
    private UUID ticketId;

    @Column(name = "approval_round", nullable = false)
    private int approvalRound;

    @Column(name = "maker_agent_id", nullable = false)
    private UUID makerAgentId;

    @Column(name = "checker_lead_id")
    private UUID checkerLeadId;

    @Column(name = "status", nullable = false, length = 20)
    private String status;

    @Column(name = "proposed_reply", nullable = false, columnDefinition = "TEXT")
    private String proposedReply;

    @Column(name = "reject_reason", columnDefinition = "TEXT")
    private String rejectReason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    protected TicketApproval() {
    }

    public TicketApproval(UUID id, UUID ticketId, int approvalRound, UUID makerAgentId, String proposedReply) {
        this.id = id;
        this.ticketId = ticketId;
        this.approvalRound = approvalRound;
        this.makerAgentId = makerAgentId;
        this.status = "PENDING";
        this.proposedReply = proposedReply;
        this.createdAt = Instant.now();
    }

    public void approve(UUID checkerLeadId) {
        this.checkerLeadId = checkerLeadId;
        this.status = "APPROVED";
        this.reviewedAt = Instant.now();
    }

    public void reject(UUID checkerLeadId, String reason) {
        this.checkerLeadId = checkerLeadId;
        this.status = "REJECTED";
        this.rejectReason = reason;
        this.reviewedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getTicketId() { return ticketId; }
    public int getApprovalRound() { return approvalRound; }
    public UUID getMakerAgentId() { return makerAgentId; }
    public UUID getCheckerLeadId() { return checkerLeadId; }
    public String getStatus() { return status; }
    public String getProposedReply() { return proposedReply; }
    public String getRejectReason() { return rejectReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getReviewedAt() { return reviewedAt; }
}

