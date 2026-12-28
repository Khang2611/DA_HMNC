package com.vinatrust.bank.support.internal.infrastructure.ai;

import com.vinatrust.bank.shared.exception.DomainException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Duration;

@Component
public class AiServiceClient {

    private static final Logger log = LoggerFactory.getLogger(AiServiceClient.class);
    private static final String HEADER_API_KEY = "X-Internal-Api-Key";

    private final RestClient restClient;
    private final AiServiceProperties properties;

    public AiServiceClient(AiServiceProperties properties) {
        this.properties = properties;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(30));
        this.restClient = RestClient.builder()
                .baseUrl(properties.serviceUrl())
                .requestFactory(factory)
                .build();
    }

    public AiContracts.TriageResponse triage(AiContracts.TriageRequest request) {
        return post("/v1/triage", request, AiContracts.TriageResponse.class);
    }

    public AiContracts.AnswerResponse answer(AiContracts.AnswerRequest request) {
        return post("/v1/answer", request, AiContracts.AnswerResponse.class);
    }

    public AiContracts.HandoverResponse handover(AiContracts.HandoverRequest request) {
        return post("/v1/handover", request, AiContracts.HandoverResponse.class);
    }

    private <T> T post(String path, Object body, Class<T> responseType) {
        try {
            T res = restClient.post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(HEADER_API_KEY, properties.internalApiKey())
                    .body(body)
                    .retrieve()
                    .body(responseType);
            if (res == null) {
                throw new DomainException("AIService trả về phản hồi rỗng tại " + path);
            }
            return res;
        } catch (Exception ex) {
            log.error("Failed calling AIService {}: {}", path, ex.getMessage());
            throw new DomainException("Dịch vụ Trợ lý AI tạm thời không khả dụng. Vui lòng thử lại sau.");
        }
    }
}

