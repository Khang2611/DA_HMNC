package com.vinatrust.bank.support.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "ai_feedback_logs", schema = "helpdesk")
public class AiFeedbackLog {

    @Id
    private UUID id;

    @Column(name = "ticket_id", nullable = false, unique = true)
    private UUID ticketId;

    @Column(name = "ground_truth_intent", nullable = false, length = 60)
    private String groundTruthIntent;

    @Column(name = "ground_truth_action_group", nullable = false, length = 10)
    private String groundTruthActionGroup;

    @Column(name = "ground_truth_priority", nullable = false, length = 10)
    private String groundTruthPriority;

    @Column(name = "edit_distance_chars", nullable = false)
    private int editDistanceChars;

    @Column(name = "edit_distance_words", nullable = false)
    private int editDistanceWords;

    @Column(name = "edit_ratio", nullable = false)
    private double editRatio;

    @Column(name = "reviewer_id", nullable = false)
    private UUID reviewerId;

    @Column(name = "cohen_kappa_verified", nullable = false)
    private boolean cohenKappaVerified = false;

    @Column(name = "used_for_training", nullable = false)
    private boolean usedForTraining = false;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AiFeedbackLog() {
    }

    public AiFeedbackLog(
            UUID id,
            UUID ticketId,
            String groundTruthIntent,
            String groundTruthActionGroup,
            String groundTruthPriority,
            int editDistanceChars,
            int editDistanceWords,
            double editRatio,
            UUID reviewerId
    ) {
        this.id = id;
        this.ticketId = ticketId;
        this.groundTruthIntent = groundTruthIntent;
        this.groundTruthActionGroup = groundTruthActionGroup;
        this.groundTruthPriority = groundTruthPriority;
        this.editDistanceChars = editDistanceChars;
        this.editDistanceWords = editDistanceWords;
        this.editRatio = editRatio;
        this.reviewerId = reviewerId;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getTicketId() { return ticketId; }
    public int getEditDistanceChars() { return editDistanceChars; }
    public int getEditDistanceWords() { return editDistanceWords; }
    public double getEditRatio() { return editRatio; }
}

