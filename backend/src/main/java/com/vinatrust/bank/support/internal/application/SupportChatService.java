package com.vinatrust.bank.support.internal.application;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vinatrust.bank.identity.contracts.IdentityQueryContract;
import com.vinatrust.bank.identity.contracts.dto.UserSummaryDto;
import com.vinatrust.bank.shared.exception.ResourceNotFoundException;
import com.vinatrust.bank.support.contracts.enums.ActionGroup;
import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConfirmSelfServiceRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConfirmSelfServiceResponse;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.ConversationMessageDto;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.CustomerTicketDto;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.SendSupportMessageRequest;
import com.vinatrust.bank.support.internal.api.dto.SupportDtos.SupportChatResponse;
import com.vinatrust.bank.support.internal.domain.AiTriageLog;
import com.vinatrust.bank.support.internal.domain.AiTriageLogRepository;
import com.vinatrust.bank.support.internal.domain.MessageRawVault;
import com.vinatrust.bank.support.internal.domain.MessageRawVaultRepository;
import com.vinatrust.bank.support.internal.domain.PiiVaultCryptoService;
import com.vinatrust.bank.support.internal.domain.SlaCalculator;
import com.vinatrust.bank.support.internal.domain.SupportConversation;
import com.vinatrust.bank.support.internal.domain.SupportConversationRepository;
import com.vinatrust.bank.support.internal.domain.SupportMessage;
import com.vinatrust.bank.support.internal.domain.SupportMessageRepository;
import com.vinatrust.bank.support.internal.domain.SupportTicket;
import com.vinatrust.bank.support.internal.domain.SupportTicketRepository;
import com.vinatrust.bank.support.internal.domain.TicketEvent;
import com.vinatrust.bank.support.internal.domain.TicketEventRepository;
import com.vinatrust.bank.support.internal.domain.TicketHandoverPackage;
import com.vinatrust.bank.support.internal.domain.TicketHandoverPackageRepository;
import com.vinatrust.bank.support.internal.domain.TicketStateMachine;
import com.vinatrust.bank.support.internal.infrastructure.ai.AiContracts;
import com.vinatrust.bank.support.internal.infrastructure.ai.AiServiceClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SupportChatService {

    private static final String AI_LABEL = "Nội dung có AI hỗ trợ";
    private static final DateTimeFormatter CODE_FMT = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);

    private final SupportConversationRepository conversationRepo;
    private final SupportMessageRepository messageRepo;
    private final MessageRawVaultRepository rawVaultRepo;
    private final AiTriageLogRepository triageLogRepo;
    private final SupportTicketRepository ticketRepo;
    private final TicketHandoverPackageRepository handoverRepo;
    private final TicketEventRepository ticketEventRepo;
    private final TicketStateMachine stateMachine;
    private final SlaCalculator slaCalculator;
    private final PiiVaultCryptoService vaultCrypto;
    private final AiServiceClient aiClient;
    private final IdentityQueryContract identityQuery;
    private final ObjectMapper objectMapper;
    private final String aiAgentUsername;

    public SupportChatService(
            SupportConversationRepository conversationRepo,
            SupportMessageRepository messageRepo,
            MessageRawVaultRepository rawVaultRepo,
            AiTriageLogRepository triageLogRepo,
            SupportTicketRepository ticketRepo,
            TicketHandoverPackageRepository handoverRepo,
            TicketEventRepository ticketEventRepo,
            TicketStateMachine stateMachine,
            SlaCalculator slaCalculator,
            PiiVaultCryptoService vaultCrypto,
            AiServiceClient aiClient,
            IdentityQueryContract identityQuery,
            ObjectMapper objectMapper,
            @Value("${app.seed.ai-agent.username:vinatrust_ai_bot}") String aiAgentUsername
    ) {
        this.conversationRepo = conversationRepo;
        this.messageRepo = messageRepo;
        this.rawVaultRepo = rawVaultRepo;
        this.triageLogRepo = triageLogRepo;
        this.ticketRepo = ticketRepo;
        this.handoverRepo = handoverRepo;
        this.ticketEventRepo = ticketEventRepo;
        this.stateMachine = stateMachine;
        this.slaCalculator = slaCalculator;
        this.vaultCrypto = vaultCrypto;
        this.aiClient = aiClient;
        this.identityQuery = identityQuery;
        this.objectMapper = objectMapper;
        this.aiAgentUsername = aiAgentUsername;
    }

    @Transactional
    public SupportChatResponse sendMessage(UUID customerId, SendSupportMessageRequest req) {
        SupportConversation conv = resolveConversation(customerId, req.conversationId(), req.channel());
        List<AiContracts.ChatTurn> maskedHistory = buildMaskedHistory(conv.getId());

        long t0 = System.currentTimeMillis();
        AiContracts.TriageResponse triage = aiClient.triage(
                new AiContracts.TriageRequest(conv.getId().toString(), req.message(), maskedHistory)
        );
        int latencyMs = (int) Math.max(0, System.currentTimeMillis() - t0);

        int customerTurn = conv.incrementTurn();
        SupportMessage customerMsg = new SupportMessage(
                UUID.randomUUID(),
                conv.getId(),
                customerTurn,
                customerId,
                "CUSTOMER",
                triage.maskedText(),
                false,
                null,
                "[]",
                "NOT_APPLICABLE"
        );
        messageRepo.save(customerMsg);

        if (triage.piiMap() != null && !triage.piiMap().isEmpty()) {
            String encryptedPii = vaultCrypto.encrypt(toJson(triage.piiMap()));
            String summary = toJson(Map.of("token_count", triage.piiMap().size(), "tokens", triage.piiMap().keySet()));
            rawVaultRepo.save(new MessageRawVault(customerMsg.getId(), encryptedPii, summary));
        }

        triageLogRepo.save(new AiTriageLog(
                UUID.randomUUID(),
                conv.getId(),
                customerMsg.getId(),
                triage.intent(),
                triage.secondaryIntent(),
                triage.confidence(),
                1.0,
                triage.confidence(),
                triage.actionGroup(),
                triage.priority(),
                triage.assignedTeam(),
                "out_of_domain".equalsIgnoreCase(triage.intent()),
                triage.hardRuleTriggered(),
                toJson(triage.riskFlags()),
                toJson(triage.entities()),
                latencyMs
        ));

        UUID aiActorId = resolveAiActorId();

        // 0. If conversation already has an active human ticket, route customer message straight to it
        var activeTicketOpt = ticketRepo.findFirstByConversationIdAndStatusNotInOrderByCreatedAtDesc(
                conv.getId(),
                List.of(TicketStatus.CLOSED, TicketStatus.LABELED_S8)
        );
        if (activeTicketOpt.isPresent() && !"BLOCKED".equalsIgnoreCase(triage.route())) {
            SupportTicket activeTicket = activeTicketOpt.get();
            String ack = "Tin nhắn của Quý khách đã được chuyển tới chuyên viên đang xử lý hồ sơ "
                    + activeTicket.getTicketCode() + ".";
            return new SupportChatResponse(
                    conv.getId(),
                    customerMsg.getId(),
                    customerMsg.getId(),
                    "C",
                    activeTicket.getIntent(),
                    "C",
                    activeTicket.getPriority().name(),
                    activeTicket.getAssignedTeam().name(),
                    ack,
                    null,
                    List.of(),
                    List.of(),
                    null,
                    activeTicket.getId(),
                    activeTicket.getTicketCode(),
                    activeTicket.getSlaResolveDeadline(),
                    false,
                    null
            );
        }

        // 1. Blocked by S1 Prompt Injection Guardrail
        if ("BLOCKED".equalsIgnoreCase(triage.route())) {
            conv.updateStatus("BLOCKED_GUARD");
            conversationRepo.save(conv);
            String blockReply = "Yêu cầu không thể xử lý vì vi phạm quy tắc an toàn hệ thống. Phiên hỗ trợ đã được ghi nhận kiểm toán.";
            SupportMessage botMsg = saveBotMessage(conv, aiActorId, blockReply, null, List.of(), "NOT_APPLICABLE");
            return new SupportChatResponse(
                    conv.getId(), customerMsg.getId(), botMsg.getId(),
                    "BLOCKED", triage.intent(), "C", triage.priority(), triage.assignedTeam(),
                    blockReply, null, List.of(), List.of(), null,
                    null, null, null, true, triage.blockReason()
            );
        }

        // 2. Group A (Auto-RAG) or Group B (Self-Service)
        if ("A".equalsIgnoreCase(triage.route()) || "B".equalsIgnoreCase(triage.route())) {
            AiContracts.AnswerResponse answer = aiClient.answer(
                    new AiContracts.AnswerRequest(
                            conv.getId().toString(),
                            triage.maskedText(),
                            triage.intent(),
                            triage.route().toUpperCase(),
                            maskedHistory
                    )
            );

            if (!answer.fallbackToC()) {
                conv.updateStatus("AUTO_ANSWERED");
                conversationRepo.save(conv);
                String factStatus = "A".equalsIgnoreCase(triage.route())
                        ? (answer.factCheckPassed() ? "PASSED" : "FAILED")
                        : "NOT_APPLICABLE";
                String label = answer.aiTransparencyLabel() != null ? answer.aiTransparencyLabel() : AI_LABEL;

                SupportMessage botMsg = saveBotMessage(
                        conv, aiActorId, answer.answer(), label, answer.citations(), factStatus
                );
                return new SupportChatResponse(
                        conv.getId(), customerMsg.getId(), botMsg.getId(),
                        triage.route(), triage.intent(), triage.actionGroup(), triage.priority(), triage.assignedTeam(),
                        answer.answer(), label,
                        answer.citations() != null ? answer.citations() : List.of(),
                        answer.selfServiceSteps() != null ? answer.selfServiceSteps() : List.of(),
                        answer.deepLinkScreen(),
                        null, null, null, false, null
                );
            }
        }

        // 3. Group C (or fallback from S4-A) -> S5 Handover & Ticket Creation
        return createGroupCTicket(conv, customerId, aiActorId, customerMsg.getId(), triage, maskedHistory);
    }

    @Transactional
    public ConfirmSelfServiceResponse confirmSelfService(
            UUID messageId,
            UUID customerId,
            ConfirmSelfServiceRequest req
    ) {
        SupportMessage msg = messageRepo.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("SupportMessage", "id", messageId));
        SupportConversation conv = conversationRepo.findByIdAndCustomerId(msg.getConversationId(), customerId)
                .orElseThrow(() -> new ResourceNotFoundException("SupportConversation", "id", msg.getConversationId()));

        if (req.resolved()) {
            if (req.csatScore() != null) {
                conv.setCsatScore(req.csatScore());
            }
            conv.updateStatus("CLOSED");
            conversationRepo.save(conv);
            return new ConfirmSelfServiceResponse(conv.getId(), "CLOSED", conv.getCsatScore(), null, null, null);
        }

        // Customer clicked "Cần hỗ trợ thêm" -> escalate to Group C ticket
        List<AiContracts.ChatTurn> maskedHistory = buildMaskedHistory(conv.getId());
        String note = req.feedbackNote() != null && !req.feedbackNote().isBlank()
                ? req.feedbackNote()
                : "Khách hàng cần hỗ trợ thêm sau khi tự thao tác hướng dẫn Nhóm B.";
        AiContracts.TriageResponse triage = aiClient.triage(
                new AiContracts.TriageRequest(conv.getId().toString(), note, maskedHistory)
        );
        AiContracts.TriageResponse escalatedTriage = new AiContracts.TriageResponse(
                triage.sessionId(), triage.maskedText(), triage.piiMap(), triage.entities(),
                triage.intent(), triage.secondaryIntent(), "C",
                "NONE".equalsIgnoreCase(triage.priority()) ? "P3" : triage.priority(),
                triage.assignedTeam(), triage.riskFlags(), triage.hardRuleTriggered(),
                triage.confidence(), "C", null, triage.missingInfo()
        );
        UUID aiActorId = resolveAiActorId();
        SupportChatResponse ticketRes = createGroupCTicket(conv, customerId, aiActorId, msg.getId(), escalatedTriage, maskedHistory);
        return new ConfirmSelfServiceResponse(
                conv.getId(), "ESCALATED", null, ticketRes.ticketId(), ticketRes.ticketCode(), ticketRes.slaResolveDeadline()
        );
    }

    @Transactional(readOnly = true)
    public List<ConversationMessageDto> getConversationMessages(UUID conversationId, UUID customerId) {
        conversationRepo.findByIdAndCustomerId(conversationId, customerId)
                .orElseThrow(() -> new ResourceNotFoundException("SupportConversation", "id", conversationId));
        return messageRepo.findByConversationIdOrderByDialogTurnAsc(conversationId).stream()
                .map(m -> new ConversationMessageDto(
                        m.getId(), m.getDialogTurn(), m.getActorRole(), m.getMaskedContent(),
                        m.isAiAssisted(), m.getAiTransparencyLabel(), m.getCreatedAt()
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CustomerTicketDto> getCustomerTickets(UUID customerId) {
        return ticketRepo.findByCustomerIdOrderByCreatedAtDesc(customerId).stream()
                .map(t -> new CustomerTicketDto(
                        t.getId(),
                        t.getTicketCode(),
                        t.getConversationId(),
                        t.getStatus(),
                        t.getIntent(),
                        t.getActionGroup(),
                        t.getPriority(),
                        t.getAssignedTeam(),
                        t.getAssignedTeam().getReportLabel(),
                        t.getFinalReply(),
                        t.getCsatScore(),
                        t.getSlaResolveDeadline(),
                        t.getFirstResponseAt(),
                        t.getCreatedAt(),
                        t.getUpdatedAt(),
                        t.getClosedAt()
                ))
                .toList();
    }

    private SupportChatResponse createGroupCTicket(
            SupportConversation conv,
            UUID customerId,
            UUID aiActorId,
            UUID customerMsgId,
            AiContracts.TriageResponse triage,
            List<AiContracts.ChatTurn> maskedHistory
    ) {
        AiContracts.HandoverResponse handover = aiClient.handover(
                new AiContracts.HandoverRequest(conv.getId().toString(), triage.maskedText(), triage, maskedHistory)
        );

        SupportTeam team = SupportTeam.valueOf(triage.assignedTeam());
        TicketPriority priority = "NONE".equalsIgnoreCase(triage.priority())
                ? TicketPriority.P3
                : TicketPriority.valueOf(triage.priority());

        Instant now = Instant.now();
        SlaCalculator.SlaDeadlines sla = slaCalculator.calculate(now, team, priority);

        stateMachine.assertTransition(TicketStatus.NEW, TicketStatus.MASKED_SCREENED, priority);
        stateMachine.assertTransition(TicketStatus.MASKED_SCREENED, TicketStatus.TRIAGED, priority);
        stateMachine.assertTransition(TicketStatus.TRIAGED, TicketStatus.ASSIGNED, priority);

        UUID ticketId = UUID.randomUUID();
        String ticketCode = "VTB-" + CODE_FMT.format(now) + "-" + ticketId.toString().substring(0, 6).toUpperCase();

        SupportTicket ticket = new SupportTicket(
                ticketId, ticketCode, conv.getId(), customerId,
                TicketStatus.ASSIGNED, triage.intent(), triage.secondaryIntent(),
                ActionGroup.C, priority, team,
                handover.draftReply(), triage.hardRuleTriggered(), triage.confidence(),
                sla.ackDeadline(), sla.warningAt(), sla.resolveDeadline()
        );
        ticketRepo.save(ticket);

        handoverRepo.save(new TicketHandoverPackage(
                UUID.randomUUID(),
                ticketId,
                toJson(handover.triageCard()),
                toJson(handover.similarTickets()),
                handover.draftReply(),
                handover.safetyNote(),
                "stage1-tfidf-bm25"
        ));

        ticketEventRepo.save(new TicketEvent(
                UUID.randomUUID(), ticketId, TicketStatus.TRIAGED.name(), TicketStatus.ASSIGNED.name(),
                aiActorId, "AI_AGENT",
                "Khởi tạo ticket và bàn giao cho đội " + team.getReportLabel(),
                toJson(Map.of("priority", priority.name(), "hard_rule_triggered", triage.hardRuleTriggered()))
        ));

        conv.updateStatus("ESCALATED");
        conversationRepo.save(conv);

        String replyText = String.format(
                "Yêu cầu của Quý khách đã được chuyển đến %s với mã ticket %s (Mức ưu tiên: %s). Chuyên viên sẽ phản hồi theo cam kết SLA.",
                team.getReportLabel(), ticketCode, priority.name()
        );
        SupportMessage botMsg = saveBotMessage(conv, aiActorId, replyText, AI_LABEL, List.of(), "NOT_APPLICABLE");

        return new SupportChatResponse(
                conv.getId(), customerMsgId, botMsg.getId(),
                "C", triage.intent(), "C", priority.name(), team.name(),
                replyText, AI_LABEL, List.of(), List.of(), null,
                ticketId, ticketCode, sla.resolveDeadline(), false, null
        );
    }

    private SupportConversation resolveConversation(UUID customerId, UUID conversationId, String channel) {
        if (conversationId != null) {
            return conversationRepo.findByIdAndCustomerId(conversationId, customerId)
                    .orElseThrow(() -> new ResourceNotFoundException("SupportConversation", "id", conversationId));
        }
        SupportConversation created = new SupportConversation(UUID.randomUUID(), customerId, channel);
        return conversationRepo.save(created);
    }

    private List<AiContracts.ChatTurn> buildMaskedHistory(UUID conversationId) {
        List<SupportMessage> msgs = messageRepo.findByConversationIdOrderByDialogTurnAsc(conversationId);
        int fromIdx = Math.max(0, msgs.size() - 6);
        return msgs.subList(fromIdx, msgs.size()).stream()
                .map(m -> new AiContracts.ChatTurn(
                        "CUSTOMER".equals(m.getActorRole()) ? "customer" : "assistant",
                        m.getMaskedContent()
                ))
                .toList();
    }

    private SupportMessage saveBotMessage(
            SupportConversation conv,
            UUID aiActorId,
            String text,
            String label,
            List<String> citations,
            String factCheckStatus
    ) {
        int turn = conv.incrementTurn();
        conversationRepo.save(conv);
        SupportMessage msg = new SupportMessage(
                UUID.randomUUID(),
                conv.getId(),
                turn,
                aiActorId,
                "AI_AGENT",
                text,
                label != null,
                label,
                toJson(citations != null ? citations : List.of()),
                factCheckStatus
        );
        return messageRepo.save(msg);
    }

    private UUID resolveAiActorId() {
        return identityQuery.findUserByUsername(aiAgentUsername)
                .map(UserSummaryDto::id)
                .orElseThrow(() -> new IllegalStateException(
                        "Tài khoản hệ thống AI_AGENT chưa được khởi tạo: " + aiAgentUsername
                ));
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }
}

