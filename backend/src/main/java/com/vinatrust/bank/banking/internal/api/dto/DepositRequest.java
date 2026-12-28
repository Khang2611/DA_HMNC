package com.vinatrust.bank.banking.internal.api.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record DepositRequest(
    @NotNull(message = "Số tiền nạp không được để trống")
    @DecimalMin(value = "10000.0", message = "Số tiền nạp tối thiểu là 10.000 ₫")
    @DecimalMax(value = "500000000.0", message = "Số tiền nạp tối đa mỗi lần là 500.000.000 ₫")
    BigDecimal amount,

    String description
) {
}

