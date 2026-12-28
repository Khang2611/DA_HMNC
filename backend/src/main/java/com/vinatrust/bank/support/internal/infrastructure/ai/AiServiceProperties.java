package com.vinatrust.bank.support.internal.infrastructure.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.ai")
public record AiServiceProperties(
        String serviceUrl,
        String internalApiKey
) {
    public AiServiceProperties {
        if (serviceUrl == null || serviceUrl.isBlank()) {
            serviceUrl = "http://localhost:8000";
        }
        if (internalApiKey == null || internalApiKey.isBlank()) {
            internalApiKey = "vinatrust-internal-ai-dev-key";
        }
    }
}

