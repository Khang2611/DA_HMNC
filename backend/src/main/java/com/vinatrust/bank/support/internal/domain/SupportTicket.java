package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.support.contracts.enums.ActionGroup;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "tickets", schema = "helpdesk")
public class SupportTicket {

    @Id
    private UUID id;

    @Column(name = "ticket_code", nullable = false, unique = true, length = 30)
    private String ticketCode;

    @Column(name = "conversation_id", nullable = false)
    private UUID conversationId;

    @Column(name = "customer_id", nullable = false)
    private UUID customerId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private TicketStatus status;

    @Column(name = "intent", nullable = false, length = 60)
    private String intent;

    @Column(name = "secondary_intent", length = 60)
    private String secondaryIntent;

    @Enumerated(EnumType.STRING)
    @Column(name = "action_group", nullable = false, length = 10)
    private ActionGroup actionGroup;

    @Enumerated(EnumType.STRING)
    @Column(name = "priority", nullable = false, length = 10)
    private TicketPriority priority;

    @Enumerated(EnumType.STRING)
    @Column(name = "assigned_team", nullable = false, length = 40)
    private SupportTeam assignedTeam;

    @Column(name = "assigned_agent_id")
    private UUID assignedAgentId;

    @Column(name = "ai_draft", columnDefinition = "TEXT")
    private String aiDraft;

    @Column(name = "final_reply", columnDefinition = "TEXT")
    private String finalReply;

    @Column(name = "csat_score")
    private Short csatScore;

    @Column(name = "hard_rule_triggered", nullable = false)
    private boolean hardRuleTriggered;

    @Column(name = "confidence")
    private Double confidence;

    @Column(name = "sla_ack_deadline")
    private Instant slaAckDeadline;

    @Column(name = "sla_warning_at")
    private Instant slaWarningAt;

    @Column(name = "sla_resolve_deadline")
    private Instant slaResolveDeadline;

    @Column(name = "sla_warned", nullable = false)
    private boolean slaWarned;

    @Column(name = "first_response_at")
    private Instant firstResponseAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    protected SupportTicket() {
    }

    public SupportTicket(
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
            String aiDraft,
            boolean hardRuleTriggered,
            Double confidence,
            Instant slaAckDeadline,
            Instant slaWarningAt,
            Instant slaResolveDeadline
    ) {
        Instant now = Instant.now();
        this.id = id;
        this.ticketCode = ticketCode;
        this.conversationId = conversationId;
        this.customerId = customerId;
        this.status = status;
        this.intent = intent;
        this.secondaryIntent = secondaryIntent;
        this.actionGroup = actionGroup;
        this.priority = priority;
        this.assignedTeam = assignedTeam;
        this.aiDraft = aiDraft;
        this.hardRuleTriggered = hardRuleTriggered;
        this.confidence = confidence;
        this.slaAckDeadline = slaAckDeadline;
        this.slaWarningAt = slaWarningAt;
        this.slaResolveDeadline = slaResolveDeadline;
        this.slaWarned = false;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getTicketCode() { return ticketCode; }
    public UUID getConversationId() { return conversationId; }
    public UUID getCustomerId() { return customerId; }
    public TicketStatus getStatus() { return status; }
    public String getIntent() { return intent; }
    public ActionGroup getActionGroup() { return actionGroup; }
    public TicketPriority getPriority() { return priority; }
    public SupportTeam getAssignedTeam() { return assignedTeam; }
    public String getAiDraft() { return aiDraft; }
    public Instant getSlaAckDeadline() { return slaAckDeadline; }
    public Instant getSlaResolveDeadline() { return slaResolveDeadline; }
    public Instant getCreatedAt() { return createdAt; }

    public void transitionTo(TicketStatus nextStatus) {
        this.status = nextStatus;
        this.updatedAt = Instant.now();
    }
}

