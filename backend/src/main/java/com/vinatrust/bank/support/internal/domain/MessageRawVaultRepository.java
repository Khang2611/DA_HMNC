package com.vinatrust.bank.support.internal.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface MessageRawVaultRepository extends JpaRepository<MessageRawVault, UUID> {
}

