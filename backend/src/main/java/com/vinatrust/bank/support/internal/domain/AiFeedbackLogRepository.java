package com.vinatrust.bank.support.internal.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface AiFeedbackLogRepository extends JpaRepository<AiFeedbackLog, UUID> {
    Optional<AiFeedbackLog> findByTicketId(UUID ticketId);
}

