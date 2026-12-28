package com.vinatrust.bank.banking.internal.application;

import com.vinatrust.bank.banking.contracts.BankingSupportContract;
import com.vinatrust.bank.banking.contracts.dto.AccountOverviewDto;
import com.vinatrust.bank.banking.contracts.dto.CardOverviewDto;
import com.vinatrust.bank.banking.contracts.events.CardStatusChangedEvent;
import com.vinatrust.bank.banking.internal.application.mapper.BankingMapper;
import com.vinatrust.bank.banking.internal.domain.Account;
import com.vinatrust.bank.banking.internal.domain.AccountRepository;
import com.vinatrust.bank.banking.internal.domain.Card;
import com.vinatrust.bank.banking.internal.domain.CardRepository;
import com.vinatrust.bank.banking.internal.domain.CardStatus;
import com.vinatrust.bank.shared.exception.ResourceNotFoundException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class BankingSupportContractImpl implements BankingSupportContract {

    private final AccountRepository accountRepository;
    private final CardRepository cardRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final BankingMapper bankingMapper;

    public BankingSupportContractImpl(
            AccountRepository accountRepository,
            CardRepository cardRepository,
            ApplicationEventPublisher eventPublisher,
            BankingMapper bankingMapper
    ) {
        this.accountRepository = accountRepository;
        this.cardRepository = cardRepository;
        this.eventPublisher = eventPublisher;
        this.bankingMapper = bankingMapper;
    }

    @Override
    @Transactional
    public void freezeAccount(UUID accountId, String reason) {
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new ResourceNotFoundException("Tài khoản không tồn tại"));
        account.freeze(reason);
        accountRepository.save(account);

        for (Card card : cardRepository.findByAccountId(accountId)) {
            if (card.getStatus() == CardStatus.ACTIVE) {
                String oldStatus = card.getStatus().name();
                card.lockByBank();
                cardRepository.save(card);
                eventPublisher.publishEvent(new CardStatusChangedEvent(
                        card.getId(),
                        card.getUserId(),
                        oldStatus,
                        card.getStatus().name(),
                        reason,
                        Instant.now()
                ));
            }
        }
    }

    @Override
    @Transactional
    public void unfreezeAccount(UUID accountId, String reason) {
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new ResourceNotFoundException("Tài khoản không tồn tại"));
        account.unfreeze();
        accountRepository.save(account);

        for (Card card : cardRepository.findByAccountId(accountId)) {
            if (card.getStatus() == CardStatus.LOCKED) {
                String oldStatus = card.getStatus().name();
                card.unlockByBank();
                cardRepository.save(card);
                eventPublisher.publishEvent(new CardStatusChangedEvent(
                        card.getId(),
                        card.getUserId(),
                        oldStatus,
                        card.getStatus().name(),
                        reason,
                        Instant.now()
                ));
            }
        }
    }

    @Override
    @Transactional
    public void lockCard(UUID cardId, String reason) {
        Card card = cardRepository.findById(cardId)
                .orElseThrow(() -> new ResourceNotFoundException("Thẻ không tồn tại"));
        String oldStatus = card.getStatus().name();
        card.lockByBank();
        cardRepository.save(card);

        eventPublisher.publishEvent(new CardStatusChangedEvent(
                card.getId(),
                card.getUserId(),
                oldStatus,
                card.getStatus().name(),
                reason,
                Instant.now()
        ));
    }

    @Override
    @Transactional
    public void unlockCard(UUID cardId, String reason) {
        Card card = cardRepository.findById(cardId)
                .orElseThrow(() -> new ResourceNotFoundException("Thẻ không tồn tại"));
        String oldStatus = card.getStatus().name();
        card.unlockByBank();
        cardRepository.save(card);

        eventPublisher.publishEvent(new CardStatusChangedEvent(
                card.getId(),
                card.getUserId(),
                oldStatus,
                card.getStatus().name(),
                reason,
                Instant.now()
        ));
    }

    @Override
    @Transactional
    public void permanentlyLockCard(UUID cardId, String reason) {
        Card card = cardRepository.findById(cardId)
                .orElseThrow(() -> new ResourceNotFoundException("Thẻ không tồn tại"));
        String oldStatus = card.getStatus().name();
        card.reportLost();
        cardRepository.save(card);

        eventPublisher.publishEvent(new CardStatusChangedEvent(
                card.getId(),
                card.getUserId(),
                oldStatus,
                card.getStatus().name(),
                reason,
                Instant.now()
        ));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<AccountOverviewDto> getAccountOverview(UUID accountId) {
        return accountRepository.findById(accountId)
                .map(bankingMapper::toAccountOverviewDto);
    }

    @Override
    @Transactional(readOnly = true)
    public List<AccountOverviewDto> getCustomerAccounts(UUID userId) {
        return accountRepository.findByUserId(userId)
                .stream()
                .map(bankingMapper::toAccountOverviewDto)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<CardOverviewDto> getCustomerCards(UUID userId) {
        return cardRepository.findByUserId(userId)
                .stream()
                .map(c -> new CardOverviewDto(
                        c.getId(),
                        c.getUserId(),
                        c.getAccountId(),
                        c.getCardNumberMasked(),
                        c.getCardLast4(),
                        c.getCardType().name(),
                        c.getStatus().name()
                ))
                .toList();
    }
}

