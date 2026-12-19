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
@Table(name = "ai_triage_logs", schema = "helpdesk")
public class AiTriageLog {

    @Id
    private UUID id;

    @Column(name = "conversation_id", nullable = false)
    private UUID conversationId;

    @Column(name = "message_id", nullable = false)
    private UUID messageId;

    @Column(name = "predicted_intent", nullable = false, length = 60)
    private String predictedIntent;

    @Column(name = "secondary_intent", length = 60)
    private String secondaryIntent;

    @Column(name = "raw_confidence", nullable = false)
    private double rawConfidence;

    @Column(name = "temperature_t", nullable = false)
    private double temperatureT = 1.0;

    @Column(name = "calibrated_confidence", nullable = false)
    private double calibratedConfidence;

    @Column(name = "predicted_action_group", nullable = false, length = 10)
    private String predictedActionGroup;

    @Column(name = "predicted_priority", nullable = false, length = 10)
    private String predictedPriority;

    @Column(name = "assigned_team", nullable = false, length = 40)
    private String assignedTeam;

    @Column(name = "is_ood", nullable = false)
    private boolean ood;

    @Column(name = "hard_rule_triggered", nullable = false)
    private boolean hardRuleTriggered;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "risk_flags_json", nullable = false, columnDefinition = "jsonb")
    private String riskFlagsJson = "[]";

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "entities_json", nullable = false, columnDefinition = "jsonb")
    private String entitiesJson = "[]";

    @Column(name = "inference_latency_ms", nullable = false)
    private int inferenceLatencyMs;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AiTriageLog() {
    }

    public AiTriageLog(
            UUID id,
            UUID conversationId,
            UUID messageId,
            String predictedIntent,
            String secondaryIntent,
            double rawConfidence,
            double temperatureT,
            double calibratedConfidence,
            String predictedActionGroup,
            String predictedPriority,
            String assignedTeam,
            boolean ood,
            boolean hardRuleTriggered,
            String riskFlagsJson,
            String entitiesJson,
            int inferenceLatencyMs
    ) {
        this.id = id;
        this.conversationId = conversationId;
        this.messageId = messageId;
        this.predictedIntent = predictedIntent;
        this.secondaryIntent = secondaryIntent;
        this.rawConfidence = rawConfidence;
        this.temperatureT = temperatureT;
        this.calibratedConfidence = calibratedConfidence;
        this.predictedActionGroup = predictedActionGroup;
        this.predictedPriority = predictedPriority;
        this.assignedTeam = assignedTeam;
        this.ood = ood;
        this.hardRuleTriggered = hardRuleTriggered;
        this.riskFlagsJson = riskFlagsJson != null ? riskFlagsJson : "[]";
        this.entitiesJson = entitiesJson != null ? entitiesJson : "[]";
        this.inferenceLatencyMs = Math.max(0, inferenceLatencyMs);
        this.createdAt = Instant.now();
    }
}

