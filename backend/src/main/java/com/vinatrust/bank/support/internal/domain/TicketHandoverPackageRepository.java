package com.vinatrust.bank.support.internal.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface TicketHandoverPackageRepository extends JpaRepository<TicketHandoverPackage, UUID> {
    Optional<TicketHandoverPackage> findByTicketId(UUID ticketId);
}

