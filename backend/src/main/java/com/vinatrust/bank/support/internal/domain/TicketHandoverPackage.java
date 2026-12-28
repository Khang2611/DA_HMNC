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
@Table(name = "ticket_handover_packages", schema = "helpdesk")
public class TicketHandoverPackage {

    @Id
    private UUID id;

    @Column(name = "ticket_id", nullable = false, unique = true)
    private UUID ticketId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "triage_card_json", nullable = false, columnDefinition = "jsonb")
    private String triageCardJson;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "similar_tickets_json", nullable = false, columnDefinition = "jsonb")
    private String similarTicketsJson = "[]";

    @Column(name = "draft_reply", nullable = false, columnDefinition = "TEXT")
    private String draftReply;

    @Column(name = "safety_note", columnDefinition = "TEXT")
    private String safetyNote;

    @Column(name = "model_version", nullable = false, length = 60)
    private String modelVersion = "stage1-tfidf-bm25";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected TicketHandoverPackage() {
    }

    public TicketHandoverPackage(
            UUID id,
            UUID ticketId,
            String triageCardJson,
            String similarTicketsJson,
            String draftReply,
            String safetyNote,
            String modelVersion
    ) {
        this.id = id;
        this.ticketId = ticketId;
        this.triageCardJson = triageCardJson;
        this.similarTicketsJson = similarTicketsJson != null ? similarTicketsJson : "[]";
        this.draftReply = draftReply;
        this.safetyNote = safetyNote;
        this.modelVersion = modelVersion != null ? modelVersion : "stage1-tfidf-bm25";
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getTicketId() { return ticketId; }
    public String getTriageCardJson() { return triageCardJson; }
    public String getSimilarTicketsJson() { return similarTicketsJson; }
    public String getDraftReply() { return draftReply; }
    public String getSafetyNote() { return safetyNote; }
    public String getModelVersion() { return modelVersion; }
    public Instant getCreatedAt() { return createdAt; }
}

