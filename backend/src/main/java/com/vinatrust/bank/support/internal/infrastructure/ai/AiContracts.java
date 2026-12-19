package com.vinatrust.bank.support.internal.infrastructure.ai;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Map;

/**
 * Exact snake_case JSON contracts matching AIService/openapi.yaml.
 */
public final class AiContracts {

    private AiContracts() {
    }

    public record ChatTurn(
            String role,
            @JsonProperty("masked_content") String maskedContent
    ) {
    }

    public record ExtractedEntity(
            String type,
            String raw,
            Integer start,
            Integer end,
            @JsonProperty("value_norm") String valueNorm
    ) {
    }

    public record TriageRequest(
            @JsonProperty("session_id") String sessionId,
            String text,
            @JsonProperty("masked_history") List<ChatTurn> maskedHistory
    ) {
    }

    public record TriageResponse(
            @JsonProperty("session_id") String sessionId,
            @JsonProperty("masked_text") String maskedText,
            @JsonProperty("pii_map") Map<String, String> piiMap,
            List<ExtractedEntity> entities,
            String intent,
            @JsonProperty("secondary_intent") String secondaryIntent,
            @JsonProperty("action_group") String actionGroup,
            String priority,
            @JsonProperty("assigned_team") String assignedTeam,
            @JsonProperty("risk_flags") List<String> riskFlags,
            @JsonProperty("hard_rule_triggered") boolean hardRuleTriggered,
            double confidence,
            String route,
            @JsonProperty("block_reason") String blockReason,
            @JsonProperty("missing_info") List<String> missingInfo
    ) {
    }

    public record AnswerRequest(
            @JsonProperty("session_id") String sessionId,
            @JsonProperty("masked_text") String maskedText,
            String intent,
            @JsonProperty("action_group") String actionGroup,
            @JsonProperty("masked_history") List<ChatTurn> maskedHistory
    ) {
    }

    public record UsedNumber(String raw, String value, String unit) {
    }

    public record AnswerResponse(
            @JsonProperty("session_id") String sessionId,
            String answer,
            @JsonProperty("ai_transparency_label") String aiTransparencyLabel,
            List<String> citations,
            @JsonProperty("used_numbers") List<UsedNumber> usedNumbers,
            @JsonProperty("fact_check_passed") boolean factCheckPassed,
            @JsonProperty("fallback_to_c") boolean fallbackToC,
            @JsonProperty("fallback_reason") String fallbackReason,
            @JsonProperty("self_service_steps") List<String> selfServiceSteps,
            @JsonProperty("deep_link_screen") String deepLinkScreen
    ) {
    }

    public record HandoverRequest(
            @JsonProperty("session_id") String sessionId,
            @JsonProperty("masked_text") String maskedText,
            @JsonProperty("triage_result") TriageResponse triageResult,
            @JsonProperty("masked_history") List<ChatTurn> maskedHistory
    ) {
    }

    public record TriageCard(
            String summary,
            String intent,
            @JsonProperty("action_group") String actionGroup,
            String priority,
            @JsonProperty("assigned_team") String assignedTeam,
            @JsonProperty("risk_flags") List<String> riskFlags,
            List<ExtractedEntity> entities,
            @JsonProperty("missing_info") List<String> missingInfo
    ) {
    }

    public record SimilarTicketItem(
            @JsonProperty("ticket_id") String ticketId,
            String intent,
            String priority,
            @JsonProperty("customer_summary") String customerSummary,
            @JsonProperty("resolution_steps") List<String> resolutionSteps,
            @JsonProperty("agent_response_masked") String agentResponseMasked,
            @JsonProperty("similarity_score") double similarityScore
    ) {
    }

    public record HandoverResponse(
            @JsonProperty("session_id") String sessionId,
            @JsonProperty("triage_card") TriageCard triageCard,
            @JsonProperty("similar_tickets") List<SimilarTicketItem> similarTickets,
            @JsonProperty("draft_reply") String draftReply,
            @JsonProperty("safety_note") String safetyNote
    ) {
    }
}

