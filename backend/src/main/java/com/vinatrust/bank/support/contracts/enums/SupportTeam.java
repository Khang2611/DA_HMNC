package com.vinatrust.bank.support.contracts.enums;

import java.util.Arrays;

/**
 * 6 specialized support teams bridging dataset v5 labels and report names.
 */
public enum SupportTeam {
    EMERGENCY_FRAUD("An ninh và gian lận", "Đội ứng cứu khẩn cấp và gian lận"),
    TRANSFER_DISPUTE_247("Chuyển tiền và tra soát", "Đội tra soát chuyển tiền 24/7"),
    CARD_POS("Thẻ và thanh toán", "Đội nghiệp vụ thẻ và POS"),
    PAYMENT_ACCOUNT("Tài khoản", "Đội tài khoản thanh toán"),
    DIGITAL_BANKING_TECH("Ngân hàng số", "Đội kỹ thuật Digital Banking"),
    GENERAL_ADVISORY_OOD("Chăm sóc chung", "Đội tư vấn và ngoại lệ (OOD)");

    private final String datasetLabel;
    private final String reportLabel;

    SupportTeam(String datasetLabel, String reportLabel) {
        this.datasetLabel = datasetLabel;
        this.reportLabel = reportLabel;
    }

    public String getDatasetLabel() {
        return datasetLabel;
    }

    public String getReportLabel() {
        return reportLabel;
    }

    public static SupportTeam fromDatasetLabel(String label) {
        return Arrays.stream(values())
                .filter(team -> team.datasetLabel.equalsIgnoreCase(label))
                .findFirst()
                .orElse(GENERAL_ADVISORY_OOD);
    }
}

