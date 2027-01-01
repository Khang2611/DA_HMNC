package com.vinatrust.bank.banking.internal.application;

import com.vinatrust.bank.banking.internal.api.dto.AccountNotificationResponse;
import com.vinatrust.bank.banking.internal.domain.AccountNotification;
import com.vinatrust.bank.banking.internal.domain.AccountNotificationRepository;
import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.shared.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class AccountNotificationService {

    private final AccountNotificationRepository notificationRepository;

    public AccountNotificationService(AccountNotificationRepository notificationRepository) {
        this.notificationRepository = notificationRepository;
    }

    @Transactional
    public void recordBalanceChange(
            UUID userId,
            String accountNumber,
            String direction,
            BigDecimal amount,
            BigDecimal fee,
            BigDecimal balanceAfter,
            String detailMessage,
            String referenceCode
    ) {
        String sign = "IN".equalsIgnoreCase(direction) ? "+" : "-";
        BigDecimal effectiveDelta = "IN".equalsIgnoreCase(direction)
                ? amount
                : amount.add(fee != null ? fee : BigDecimal.ZERO);

        String title = ("IN".equalsIgnoreCase(direction) ? "Biến động số dư: +" : "Biến động số dư: -")
                + formatVnd(effectiveDelta);

        String message = String.format(
                "TK %s %s%s. %s. Số dư hiện tại: %s",
                accountNumber,
                sign,
                formatVnd(effectiveDelta),
                detailMessage,
                formatVnd(balanceAfter)
        );

        AccountNotification notif = new AccountNotification(
                UUID.randomUUID(),
                userId,
                accountNumber,
                direction.toUpperCase(),
                amount,
                fee != null ? fee : BigDecimal.ZERO,
                balanceAfter,
                title,
                message,
                referenceCode
        );
        notificationRepository.save(notif);
    }

    @Transactional(readOnly = true)
    public List<AccountNotificationResponse> getMyNotifications(UUID userId) {
        return notificationRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public void markAsRead(UUID notificationId, UUID userId) {
        AccountNotification notif = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Thông báo không tồn tại"));

        if (!notif.getUserId().equals(userId)) {
            throw new BusinessRuleException("Bạn không có quyền truy cập thông báo này");
        }

        notif.markAsRead();
        notificationRepository.save(notif);
    }

    @Transactional
    public void markAllAsRead(UUID userId) {
        notificationRepository.markAllAsReadByUserId(userId);
    }

    private AccountNotificationResponse toResponse(AccountNotification n) {
        return new AccountNotificationResponse(
                n.getId(),
                n.getAccountNumber(),
                n.getDirection(),
                n.getAmount(),
                n.getFee(),
                n.getBalanceAfter(),
                n.getTitle(),
                n.getMessage(),
                n.getReferenceCode(),
                n.isRead(),
                n.getCreatedAt()
        );
    }

    private String formatVnd(BigDecimal amount) {
        NumberFormat nf = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"));
        nf.setMaximumFractionDigits(0);
        return nf.format(amount) + " ₫";
    }
}

