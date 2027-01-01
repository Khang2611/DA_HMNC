package com.vinatrust.bank.banking.internal.application;

import com.vinatrust.bank.banking.internal.api.dto.AccountLookupResponse;
import com.vinatrust.bank.banking.internal.api.dto.AccountResponse;
import com.vinatrust.bank.banking.internal.api.dto.DepositRequest;
import com.vinatrust.bank.banking.internal.application.mapper.BankingMapper;
import com.vinatrust.bank.banking.internal.domain.Account;
import com.vinatrust.bank.banking.internal.domain.AccountRepository;
import com.vinatrust.bank.banking.internal.domain.AccountStatus;
import com.vinatrust.bank.banking.internal.domain.AuthMethod;
import com.vinatrust.bank.banking.internal.domain.Transaction;
import com.vinatrust.bank.banking.internal.domain.TransactionChannel;
import com.vinatrust.bank.banking.internal.domain.TransactionRepository;
import com.vinatrust.bank.banking.internal.domain.TransactionStatus;
import com.vinatrust.bank.identity.contracts.IdentityQueryContract;
import com.vinatrust.bank.identity.contracts.dto.UserSummaryDto;
import com.vinatrust.bank.shared.exception.BusinessRuleException;
import com.vinatrust.bank.shared.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.util.List;
import java.util.UUID;

@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final BankingMapper bankingMapper;
    private final IdentityQueryContract identityQueryContract;
    private final TransactionRepository transactionRepository;
    private final AccountNotificationService notificationService;
    private final SecureRandom random = new SecureRandom();

    public AccountService(
            AccountRepository accountRepository,
            BankingMapper bankingMapper,
            IdentityQueryContract identityQueryContract,
            TransactionRepository transactionRepository,
            AccountNotificationService notificationService
    ) {
        this.accountRepository = accountRepository;
        this.bankingMapper = bankingMapper;
        this.identityQueryContract = identityQueryContract;
        this.transactionRepository = transactionRepository;
        this.notificationService = notificationService;
    }

    @Transactional
    public List<AccountResponse> getAccountsByUserId(UUID userId) {
        List<Account> existing = accountRepository.findByUserId(userId);
        if (existing.isEmpty()) {
            existing = List.of(createDefaultAccount(userId));
        }
        return existing.stream()
                .map(bankingMapper::toAccountResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public AccountResponse getAccountById(UUID accountId, UUID userId) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new ResourceNotFoundException("Tài khoản không tồn tại"));

        if (!account.getUserId().equals(userId)) {
            throw new BusinessRuleException("Bạn không có quyền truy cập tài khoản này");
        }

        return bankingMapper.toAccountResponse(account);
    }

    @Transactional(readOnly = true)
    public AccountLookupResponse lookupByAccountNumber(String accountNumber) {
        String cleaned = accountNumber == null ? "" : accountNumber.trim();
        Account account = accountRepository.findByAccountNumber(cleaned)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Không tìm thấy tài khoản 7bank: " + cleaned));

        UserSummaryDto owner = identityQueryContract.findUserById(account.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủ tài khoản"));

        String holderName = owner.fullName() != null && !owner.fullName().isBlank()
                ? owner.fullName().toUpperCase()
                : "KHÁCH HÀNG 7BANK";

        return new AccountLookupResponse(
                account.getAccountNumber(),
                holderName,
                account.getStatus().name()
        );
    }

    @Transactional
    public AccountResponse deposit(UUID accountId, DepositRequest request, UUID userId) {
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new ResourceNotFoundException("Tài khoản không tồn tại"));

        if (!account.getUserId().equals(userId)) {
            throw new BusinessRuleException("Bạn không có quyền nạp tiền vào tài khoản này");
        }

        account.credit(request.amount());
        Account saved = accountRepository.save(account);

        String refCode = "DEP" + System.currentTimeMillis() + (1000 + random.nextInt(9000));
        Transaction tx = new Transaction(
                UUID.randomUUID(),
                refCode,
                null,
                saved.getAccountNumber(),
                "7BANK",
                request.amount(),
                BigDecimal.ZERO,
                TransactionChannel.DEPOSIT,
                AuthMethod.NONE,
                "Nạp tiền vào tài khoản " + saved.getAccountNumber(),
                TransactionStatus.SUCCESS
        );
        transactionRepository.save(tx);

        notificationService.recordBalanceChange(
                userId,
                saved.getAccountNumber(),
                "IN",
                request.amount(),
                BigDecimal.ZERO,
                saved.getBalance(),
                "Nạp tiền vào tài khoản",
                refCode
        );

        return bankingMapper.toAccountResponse(saved);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Account createDefaultAccount(UUID userId) {
        String accountNumber;
        do {
            long randNum = 1000000000L + (long) (random.nextDouble() * 9000000000L);
            accountNumber = String.valueOf(randNum);
        } while (accountRepository.existsByAccountNumber(accountNumber));

        Account account = new Account(
                UUID.randomUUID(),
                userId,
                accountNumber,
                BigDecimal.ZERO,
                new BigDecimal("50000000.0000"), // Hạn mức 50 triệu/ngày
                "VND",
                AccountStatus.ACTIVE
        );

        return accountRepository.save(account);
    }
}

