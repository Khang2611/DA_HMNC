package com.vinatrust.bank.support.contracts.enums;

import java.util.Arrays;

/**
 * 6 safety risk flags from banking_helpdesk_dataset_v5.json.
 */
public enum RiskFlag {
    ACCOUNT_TAKEOVER("account_takeover"),
    LOST_CARD("lost_card"),
    OTP_LEAK("otp_leak"),
    PHISHING("phishing"),
    SCAM("scam"),
    UNAUTHORIZED_TX("unauthorized_tx");

    private final String code;

    RiskFlag(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

    public static RiskFlag fromCode(String code) {
        return Arrays.stream(values())
                .filter(flag -> flag.code.equalsIgnoreCase(code))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unknown risk flag: " + code));
    }
}

