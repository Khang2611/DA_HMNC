package com.vinatrust.bank.support.internal.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface AiTriageLogRepository extends JpaRepository<AiTriageLog, UUID> {
}

