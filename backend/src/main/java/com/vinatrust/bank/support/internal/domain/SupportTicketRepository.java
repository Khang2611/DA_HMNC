package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SupportTicketRepository extends JpaRepository<SupportTicket, UUID> {
    List<SupportTicket> findByCustomerIdOrderByCreatedAtDesc(UUID customerId);

    Optional<SupportTicket> findFirstByConversationIdAndStatusNotInOrderByCreatedAtDesc(
            UUID conversationId, Collection<TicketStatus> excludedStatuses
    );

    List<SupportTicket> findByAssignedTeamOrderByCreatedAtDesc(SupportTeam assignedTeam);

    List<SupportTicket> findByStatusOrderByCreatedAtAsc(TicketStatus status);

    List<SupportTicket> findByAssignedTeamAndStatusOrderByCreatedAtDesc(SupportTeam assignedTeam, TicketStatus status);

    List<SupportTicket> findByStatusInOrderByCreatedAtAsc(Collection<TicketStatus> statuses);

    List<SupportTicket> findAllByOrderByCreatedAtDesc();
}

