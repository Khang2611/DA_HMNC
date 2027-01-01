package com.vinatrust.bank.banking.internal.api.dto;

public record AccountLookupResponse(
        String accountNumber,
        String accountHolderName,
        String status
) {
}

