package com.vinatrust.bank.banking.internal.infrastructure.persistence;

import com.vinatrust.bank.banking.internal.domain.Transaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface JpaTransactionRepository extends JpaRepository<Transaction, UUID> {

    Optional<Transaction> findByReferenceCode(String referenceCode);

    List<Transaction> findByFromAccountId(UUID accountId);

    List<Transaction> findByFromAccountIdOrderByCreatedAtDesc(UUID accountId);

    @Query("""
            SELECT t FROM Transaction t
            WHERE t.fromAccountId = :accountId
               OR (t.toAccountNumber = :accountNumber AND t.toBankCode IN ('7BANK', '970403', 'VINATRUST'))
            ORDER BY t.createdAt DESC
            """)
    List<Transaction> findAccountHistory(
            @Param("accountId") UUID accountId,
            @Param("accountNumber") String accountNumber
    );
}

