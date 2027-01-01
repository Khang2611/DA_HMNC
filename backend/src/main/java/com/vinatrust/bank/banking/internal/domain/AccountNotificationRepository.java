package com.vinatrust.bank.banking.internal.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AccountNotificationRepository {

    List<AccountNotification> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<AccountNotification> findById(UUID id);

    AccountNotification save(AccountNotification notification);

    void markAllAsReadByUserId(UUID userId);
}

