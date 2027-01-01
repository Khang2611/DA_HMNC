package com.vinatrust.bank.identity.internal.infrastructure.seed;

import com.vinatrust.bank.identity.internal.domain.Role;
import com.vinatrust.bank.identity.internal.domain.User;
import com.vinatrust.bank.identity.internal.domain.UserRepository;
import com.vinatrust.bank.identity.internal.domain.UserStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Component
@Order(1)
public class IdentityDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(IdentityDataSeeder.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.seed.admin.username:admin}")
    private String adminUsername;

    @Value("${app.seed.admin.password:7BankAdmin@2026}")
    private String adminPassword;

    @Value("${app.seed.admin.email:admin@7bank.vn}")
    private String adminEmail;

    @Value("${app.seed.admin.phone:0900000001}")
    private String adminPhone;

    @Value("${app.seed.ai-agent.username:vinatrust_ai_bot}")
    private String aiAgentUsername = "vinatrust_ai_bot";

    @Value("${app.seed.ai-agent.email:ai-bot@vinatrust.vn}")
    private String aiAgentEmail = "ai-bot@vinatrust.vn";

    @Value("${app.seed.ai-agent.phone:0900000002}")
    private String aiAgentPhone = "0900000002";

    @Value("${app.seed.agent.username:agent1}")
    private String agentUsername = "agent1";

    @Value("${app.seed.agent.password:Agent@2026}")
    private String agentPassword = "Agent@2026";

    @Value("${app.seed.agent.email:agent1@vinatrust.vn}")
    private String agentEmail = "agent1@vinatrust.vn";

    @Value("${app.seed.agent.phone:0900000003}")
    private String agentPhone = "0900000003";

    @Value("${app.seed.team-lead.username:lead1}")
    private String teamLeadUsername = "lead1";

    @Value("${app.seed.team-lead.password:Lead@2026}")
    private String teamLeadPassword = "Lead@2026";

    @Value("${app.seed.team-lead.email:lead1@vinatrust.vn}")
    private String teamLeadEmail = "lead1@vinatrust.vn";

    @Value("${app.seed.team-lead.phone:0900000004}")
    private String teamLeadPhone = "0900000004";

    public IdentityDataSeeder(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        seedAdmin();
        seedAiAgent();
        seedStaffAccount(agentUsername, agentEmail, agentPhone, agentPassword, "Nhân Viên Hỗ Trợ (Agent 1)", Role.AGENT);
        seedStaffAccount(teamLeadUsername, teamLeadEmail, teamLeadPhone, teamLeadPassword, "Trưởng Nhóm Kiểm Duyệt (Lead 1)", Role.TEAM_LEAD);
    }

    private void seedAdmin() {
        // Idempotent check: Ensure only 1 ADMIN account is created
        if (userRepository.existsByRole(Role.ADMIN) || userRepository.existsByUsername(adminUsername)) {
            log.info("ADMIN account already exists. Skipping ADMIN seeding.");
            return;
        }

        String passwordHash = passwordEncoder.encode(adminPassword);

        User admin = new User(
                UUID.randomUUID(),
                adminUsername.trim().toLowerCase(),
                adminEmail.trim().toLowerCase(),
                adminPhone.trim(),
                "Quản Trị Viên Hệ Thống",
                null,
                passwordHash,
                null,
                Role.ADMIN,
                UserStatus.ACTIVE,
                "VERIFIED",
                true, // kycBiometricVerified
                true, // emailVerified
                null,
                null
        );

        userRepository.save(admin);
        log.info("Successfully seeded default ADMIN account: username='{}', email='{}', role=[{}]",
                adminUsername, adminEmail, Role.ADMIN);
    }

    private void seedAiAgent() {
        if (userRepository.existsByRole(Role.AI_AGENT) || userRepository.existsByUsername(aiAgentUsername)) {
            log.info("AI_AGENT service account already exists. Skipping AI_AGENT seeding.");
            return;
        }

        // Random unguessable password; interactive login is blocked for Role.AI_AGENT
        String randomDisabledPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());

        User aiAgent = new User(
                UUID.randomUUID(),
                aiAgentUsername.trim().toLowerCase(),
                aiAgentEmail.trim().toLowerCase(),
                aiAgentPhone.trim(),
                "VinaTrust AI Helpdesk Bot",
                null,
                randomDisabledPasswordHash,
                null,
                Role.AI_AGENT,
                UserStatus.ACTIVE,
                "VERIFIED",
                true,
                true,
                null,
                null
        );

        userRepository.save(aiAgent);
        log.info("Successfully seeded AI_AGENT service account: username='{}', role=[{}]",
                aiAgentUsername, Role.AI_AGENT);
    }

    private void seedStaffAccount(
            String username,
            String email,
            String phone,
            String rawPassword,
            String fullName,
            Role role
    ) {
        String normalizedUsername = username.trim().toLowerCase();
        if (userRepository.existsByRole(role) || userRepository.existsByUsername(normalizedUsername)) {
            log.info("{} account already exists. Skipping seeding.", role);
            return;
        }

        User staff = new User(
                UUID.randomUUID(),
                normalizedUsername,
                email.trim().toLowerCase(),
                phone.trim(),
                fullName,
                null,
                passwordEncoder.encode(rawPassword),
                null,
                role,
                UserStatus.ACTIVE,
                "VERIFIED",
                true,
                true,
                null,
                null
        );
        userRepository.save(staff);
        log.info("Successfully seeded {} account: username='{}', email='{}'", role, normalizedUsername, email);
    }
}
