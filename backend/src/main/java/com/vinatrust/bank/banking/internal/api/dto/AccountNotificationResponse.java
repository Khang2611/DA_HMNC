package com.vinatrust.bank.banking.internal.api.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record AccountNotificationResponse(
        UUID id,
        String accountNumber,
        String direction,
        BigDecimal amount,
        BigDecimal fee,
        BigDecimal balanceAfter,
        String title,
        String message,
        String referenceCode,
        boolean read,
        Instant createdAt
) {
}

