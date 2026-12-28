package com.vinatrust.bank.support.internal.domain;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.support.sla")
public record SlaProperties(
        double warningThresholdRatio,
        int p1AcknowledgeMinutes,
        int p1ResponseMinutes,
        int transferDisputeBusinessDays,
        int cardPosClaimDays,
        int paymentAccountBusinessDays,
        int digitalBankingDiagnoseHours,
        int digitalBankingResolveBusinessDays,
        int generalAdvisoryHours
) {
    public SlaProperties {
        if (warningThresholdRatio <= 0 || warningThresholdRatio >= 1) warningThresholdRatio = 0.75;
        if (p1AcknowledgeMinutes <= 0) p1AcknowledgeMinutes = 5;
        if (p1ResponseMinutes <= 0) p1ResponseMinutes = 15;
        if (transferDisputeBusinessDays <= 0) transferDisputeBusinessDays = 4;
        if (cardPosClaimDays <= 0) cardPosClaimDays = 60;
        if (paymentAccountBusinessDays <= 0) paymentAccountBusinessDays = 30;
        if (digitalBankingDiagnoseHours <= 0) digitalBankingDiagnoseHours = 24;
        if (digitalBankingResolveBusinessDays <= 0) digitalBankingResolveBusinessDays = 3;
        if (generalAdvisoryHours <= 0) generalAdvisoryHours = 48;
    }
}

