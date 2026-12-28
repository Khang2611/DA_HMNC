package com.vinatrust.bank.support.internal.domain;

import com.vinatrust.bank.support.contracts.enums.SupportTeam;
import com.vinatrust.bank.support.contracts.enums.TicketPriority;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Computes SLA acknowledge, warning, and resolution deadlines anchored to Circular 15/2024/TT-NHNN
 * using configurable properties from app.support.sla.
 */
@Component
public class SlaCalculator {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final SlaProperties props;

    public SlaCalculator(SlaProperties props) {
        this.props = props;
    }

    public record SlaDeadlines(Instant ackDeadline, Instant warningAt, Instant resolveDeadline) {
    }

    public SlaDeadlines calculate(Instant createdAt, SupportTeam team, TicketPriority priority) {
        Instant base = createdAt != null ? createdAt : Instant.now();

        if (priority == TicketPriority.P1 || team == SupportTeam.EMERGENCY_FRAUD) {
            Instant ack = base.plus(Duration.ofMinutes(props.p1AcknowledgeMinutes()));
            Instant resolve = base.plus(Duration.ofMinutes(props.p1ResponseMinutes()));
            Instant warning = computeWarning(base, resolve);
            return new SlaDeadlines(ack, warning, resolve);
        }

        Instant ack;
        Instant resolve;
        switch (team) {
            case TRANSFER_DISPUTE_247 -> {
                ack = base.plus(Duration.ofHours(4));
                resolve = addBusinessDays(base, props.transferDisputeBusinessDays());
            }
            case CARD_POS -> {
                ack = base.plus(Duration.ofHours(8));
                resolve = base.plus(Duration.ofDays(props.cardPosClaimDays()));
            }
            case PAYMENT_ACCOUNT -> {
                ack = base.plus(Duration.ofHours(8));
                resolve = addBusinessDays(base, props.paymentAccountBusinessDays());
            }
            case DIGITAL_BANKING_TECH -> {
                ack = base.plus(Duration.ofHours(props.digitalBankingDiagnoseHours()));
                resolve = addBusinessDays(base, props.digitalBankingResolveBusinessDays());
            }
            default -> {
                ack = base.plus(Duration.ofHours(8));
                resolve = base.plus(Duration.ofHours(props.generalAdvisoryHours()));
            }
        }

        return new SlaDeadlines(ack, computeWarning(base, resolve), resolve);
    }

    private Instant computeWarning(Instant base, Instant resolve) {
        long totalMillis = Math.max(1000L, Duration.between(base, resolve).toMillis());
        long warnMillis = Math.round(totalMillis * props.warningThresholdRatio());
        return base.plusMillis(warnMillis);
    }

    private Instant addBusinessDays(Instant start, int businessDays) {
        ZonedDateTime zdt = start.atZone(VN_ZONE);
        int added = 0;
        while (added < businessDays) {
            zdt = zdt.plusDays(1);
            DayOfWeek dow = zdt.getDayOfWeek();
            if (dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY) {
                added++;
            }
        }
        return zdt.toInstant();
    }
}

