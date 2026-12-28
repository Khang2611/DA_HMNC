package com.vinatrust.bank.banking.contracts.dto;

import java.util.UUID;

public record CardOverviewDto(
        UUID cardId,
        UUID userId,
        UUID accountId,
        String cardNumberMasked,
        String cardLast4,
        String cardType,
        String status
) {
}

