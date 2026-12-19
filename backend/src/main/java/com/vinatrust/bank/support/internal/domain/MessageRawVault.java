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
@Table(name = "message_raw_vault", schema = "helpdesk")
public class MessageRawVault {

    @Id
    @Column(name = "message_id")
    private UUID messageId;

    @Column(name = "pii_map_encrypted", nullable = false, columnDefinition = "TEXT")
    private String piiMapEncrypted;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "detected_pii_summary", nullable = false, columnDefinition = "jsonb")
    private String detectedPiiSummary = "{}";

    @Column(name = "encrypted_at", nullable = false)
    private Instant encryptedAt;

    protected MessageRawVault() {
    }

    public MessageRawVault(UUID messageId, String piiMapEncrypted, String detectedPiiSummary) {
        this.messageId = messageId;
        this.piiMapEncrypted = piiMapEncrypted;
        this.detectedPiiSummary = detectedPiiSummary != null ? detectedPiiSummary : "{}";
        this.encryptedAt = Instant.now();
    }

    public UUID getMessageId() { return messageId; }
    public String getPiiMapEncrypted() { return piiMapEncrypted; }
    public String getDetectedPiiSummary() { return detectedPiiSummary; }
    public Instant getEncryptedAt() { return encryptedAt; }
}

