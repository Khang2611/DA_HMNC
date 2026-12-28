package com.vinatrust.bank.support.internal.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TicketApprovalRepository extends JpaRepository<TicketApproval, UUID> {
    List<TicketApproval> findByTicketIdOrderByApprovalRoundDesc(UUID ticketId);

    Optional<TicketApproval> findFirstByTicketIdAndStatusOrderByApprovalRoundDesc(UUID ticketId, String status);

    long countByTicketId(UUID ticketId);
}

