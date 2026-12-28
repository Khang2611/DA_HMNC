package com.vinatrust.bank.support.internal.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.support.sla.enabled", havingValue = "true", matchIfMissing = true)
public class SupportSchedulingConfig {
}

