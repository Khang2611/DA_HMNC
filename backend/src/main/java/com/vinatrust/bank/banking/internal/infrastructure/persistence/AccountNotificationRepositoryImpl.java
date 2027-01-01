package com.vinatrust.bank.banking.internal.infrastructure.persistence;

import com.vinatrust.bank.banking.internal.domain.AccountNotification;
import com.vinatrust.bank.banking.internal.domain.AccountNotificationRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class AccountNotificationRepositoryImpl implements AccountNotificationRepository {

    private final JpaAccountNotificationRepository jpaRepository;

    public AccountNotificationRepositoryImpl(JpaAccountNotificationRepository jpaRepository) {
        this.jpaRepository = jpaRepository;
    }

    @Override
    public List<AccountNotification> findByUserIdOrderByCreatedAtDesc(UUID userId) {
        return jpaRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    @Override
    public Optional<AccountNotification> findById(UUID id) {
        return jpaRepository.findById(id);
    }

    @Override
    public AccountNotification save(AccountNotification notification) {
        return jpaRepository.save(notification);
    }

    @Override
    public void markAllAsReadByUserId(UUID userId) {
        jpaRepository.markAllAsReadByUserId(userId);
    }
}

