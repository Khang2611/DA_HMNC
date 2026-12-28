package com.vinatrust.bank.support;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * RQ5 Security Test: Proves AI_AGENT is strictly blocked (403 Forbidden)
 * from all Core Banking and customer-only endpoints.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AiAgentSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @WithMockUser(username = "vinatrust_ai_bot", roles = {"AI_AGENT"})
    void aiAgentIsForbiddenFromAllBankingEndpoints() throws Exception {
        mockMvc.perform(get("/api/v1/banking/accounts")).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/banking/cards")).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/banking/loans")).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/banking/savings")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/banking/transfers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "vinatrust_ai_bot", roles = {"AI_AGENT"})
    void aiAgentIsForbiddenFromCustomerSupportAndAdminEndpoints() throws Exception {
        mockMvc.perform(post("/api/v1/support/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"hello\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/admin/users")).andExpect(status().isForbidden());
    }
}

