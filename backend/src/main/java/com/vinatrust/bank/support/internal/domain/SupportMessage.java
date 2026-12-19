package com.vinatrust.bank.support.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "messages", schema = "helpdesk")
public class SupportMessage {

    @Id
    private UUID id;

    @Column(name = "conversation_id", nullable = false)
    private UUID conversationId;

    @Column(name = "dialog_turn", nullable = false)
    private int dialogTurn;

    @Column(name = "actor_id", nullable = false)
    private UUID actorId;

    @Column(name = "actor_role", nullable = false, length = 30)
    private String actorRole;

    @Column(name = "masked_content", nullable = false, columnDefinition = "TEXT")
    private String maskedContent;

    @Column(name = "is_ai_assisted", nullable = false)
    private boolean aiAssisted;

    @Column(name = "ai_transparency_label", length = 100)
    private String aiTransparencyLabel;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "citations_json", nullable = false, columnDefinition = "jsonb")
    private String citationsJson = "[]";

    @Column(name = "fact_check_status", nullable = false, length = 20)
    private String factCheckStatus = "NOT_APPLICABLE";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected SupportMessage() {
    }

    public SupportMessage(
            UUID id,
            UUID conversationId,
            int dialogTurn,
            UUID actorId,
            String actorRole,
            String maskedContent,
            boolean aiAssisted,
            String aiTransparencyLabel,
            String citationsJson,
            String factCheckStatus
    ) {
        this.id = id;
        this.conversationId = conversationId;
        this.dialogTurn = dialogTurn;
        this.actorId = actorId;
        this.actorRole = actorRole;
        this.maskedContent = maskedContent;
        this.aiAssisted = aiAssisted;
        this.aiTransparencyLabel = aiTransparencyLabel;
        this.citationsJson = citationsJson != null ? citationsJson : "[]";
        this.factCheckStatus = factCheckStatus != null ? factCheckStatus : "NOT_APPLICABLE";
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getConversationId() { return conversationId; }
    public int getDialogTurn() { return dialogTurn; }
    public UUID getActorId() { return actorId; }
    public String getActorRole() { return actorRole; }
    public String getMaskedContent() { return maskedContent; }
    public boolean isAiAssisted() { return aiAssisted; }
    public String getAiTransparencyLabel() { return aiTransparencyLabel; }
    public String getCitationsJson() { return citationsJson; }
    public String getFactCheckStatus() { return factCheckStatus; }
    public Instant getCreatedAt() { return createdAt; }
}

