package com.vinatrust.bank.support.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "conversations", schema = "helpdesk")
public class SupportConversation {

    @Id
    private UUID id;

    @Column(name = "customer_id", nullable = false)
    private UUID customerId;

    @Column(name = "channel", nullable = false, length = 20)
    private String channel = "MOBILE_APP";

    @Column(name = "status", nullable = false, length = 30)
    private String status = "NEW";

    @Column(name = "turn_count", nullable = false)
    private int turnCount = 0;

    @Column(name = "csat_score")
    private Short csatScore;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    protected SupportConversation() {
    }

    public SupportConversation(UUID id, UUID customerId, String channel) {
        Instant now = Instant.now();
        this.id = id;
        this.customerId = customerId;
        this.channel = channel != null ? channel : "MOBILE_APP";
        this.status = "ACTIVE";
        this.turnCount = 0;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public String getChannel() { return channel; }
    public String getStatus() { return status; }
    public int getTurnCount() { return turnCount; }
    public Short getCsatScore() { return csatScore; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getClosedAt() { return closedAt; }

    public int incrementTurn() {
        this.turnCount += 1;
        this.updatedAt = Instant.now();
        return this.turnCount;
    }

    public void updateStatus(String status) {
        this.status = status;
        this.updatedAt = Instant.now();
        if ("CLOSED".equals(status)) {
            this.closedAt = this.updatedAt;
        }
    }

    public void setCsatScore(Short csatScore) {
        this.csatScore = csatScore;
        this.updatedAt = Instant.now();
    }
}

