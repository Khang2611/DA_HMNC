package com.vinatrust.bank.support.contracts.enums;

import java.util.Arrays;

/**
 * 18 canonical intents from banking_helpdesk_dataset_v5.json.
 */
public enum HelpdeskIntent {
    APP_TECHNICAL_ERROR("app_technical_error"),
    CARD_ISSUANCE_INFO("card_issuance_info"),
    DEBITED_NOT_RECEIVED("debited_not_received"),
    DISPUTE_POLICY_INFO("dispute_policy_info"),
    FEE_INQUIRY("fee_inquiry"),
    INTEREST_RATE_INQUIRY("interest_rate_inquiry"),
    LOAN_PRODUCT_INFO("loan_product_info"),
    LOST_STOLEN_CARD("lost_stolen_card"),
    OTP_PHISHING_SCAM("otp_phishing_scam"),
    OUT_OF_DOMAIN("out_of_domain"),
    SELF_CHANGE_LIMIT("self_change_limit"),
    SELF_CHECK_BALANCE_STMT("self_check_balance_stmt"),
    SELF_LOCK_UNLOCK_CARD("self_lock_unlock_card"),
    SELF_RESET_PIN_PASS("self_reset_pin_pass"),
    SELF_UPDATE_KYC("self_update_kyc"),
    TRANSFER_LIMIT_INFO("transfer_limit_info"),
    UNAUTHORIZED_TRANSACTION("unauthorized_transaction"),
    WRONG_TRANSFER("wrong_transfer");

    private final String code;

    HelpdeskIntent(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

    public static HelpdeskIntent fromCode(String code) {
        return Arrays.stream(values())
                .filter(intent -> intent.code.equalsIgnoreCase(code))
                .findFirst()
                .orElse(OUT_OF_DOMAIN);
    }
}

