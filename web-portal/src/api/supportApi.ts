import { axiosClient } from './axiosClient';
import { ApiResponse } from '../types/api';
import {
  AdminSlaOverviewDto,
  ConfirmSelfServiceRequest,
  ConfirmSelfServiceResponse,
  ConversationMessageDto,
  CustomerBankingSnapshotDto,
  CustomerTicketDto,
  SendSupportMessageRequest,
  SupportChatResponse,
  SupportTeam,
  TicketApprovalDto,
  TicketDetailDto,
  TicketEventDto,
  TicketStatus,
  TicketSummaryDto,
} from '../types/support';

export const supportApi = {
  // Customer Chat & Self-service
  sendMessage: async (data: SendSupportMessageRequest) => {
    const response = await axiosClient.post<ApiResponse<SupportChatResponse>>('/support/messages', {
      ...data,
      channel: data.channel || 'WEB_WIDGET',
    });
    return response.data;
  },

  confirmSelfService: async (messageId: string, data: ConfirmSelfServiceRequest) => {
    const response = await axiosClient.post<ApiResponse<ConfirmSelfServiceResponse>>(
      `/support/messages/${messageId}/confirm`,
      data
    );
    return response.data;
  },

  getConversationMessages: async (conversationId: string) => {
    const response = await axiosClient.get<ApiResponse<ConversationMessageDto[]>>(
      `/support/conversations/${conversationId}/messages`
    );
    return response.data;
  },

  getMyTickets: async () => {
    const response = await axiosClient.get<ApiResponse<CustomerTicketDto[]>>('/support/tickets');
    return response.data;
  },

  // Staff Queue & Ticket Operations (AGENT / TEAM_LEAD / ADMIN)
  listTickets: async (team?: SupportTeam, status?: TicketStatus) => {
    const params: Record<string, string> = {};
    if (team) params.team = team;
    if (status) params.status = status;
    const response = await axiosClient.get<ApiResponse<TicketSummaryDto[]>>('/support/staff/tickets', { params });
    return response.data;
  },

  getTicketDetail: async (ticketId: string) => {
    const response = await axiosClient.get<ApiResponse<TicketDetailDto>>(`/support/staff/tickets/${ticketId}`);
    return response.data;
  },

  claimTicket: async (ticketId: string) => {
    const response = await axiosClient.post<ApiResponse<TicketSummaryDto>>(`/support/staff/tickets/${ticketId}/claim`);
    return response.data;
  },

  replyToTicket: async (ticketId: string, replyText: string, note?: string) => {
    const response = await axiosClient.post<ApiResponse<TicketSummaryDto>>(
      `/support/staff/tickets/${ticketId}/reply`,
      { replyText, note }
    );
    return response.data;
  },

  submitForApproval: async (ticketId: string, proposedReply: string, note?: string) => {
    const response = await axiosClient.post<ApiResponse<TicketApprovalDto>>(
      `/support/staff/tickets/${ticketId}/submit-approval`,
      { proposedReply, note }
    );
    return response.data;
  },

  sendStaffChat: async (ticketId: string, replyText: string) => {
    const response = await axiosClient.post<ApiResponse<ConversationMessageDto>>(
      `/support/staff/tickets/${ticketId}/chat`,
      { replyText }
    );
    return response.data;
  },

  closeTicket: async (ticketId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<TicketSummaryDto>>(
      `/support/staff/tickets/${ticketId}/close`,
      { reason }
    );
    return response.data;
  },

  // Staff Banking Actions on Ticket
  getCustomerBanking: async (ticketId: string) => {
    const response = await axiosClient.get<ApiResponse<CustomerBankingSnapshotDto>>(
      `/support/staff/tickets/${ticketId}/banking`
    );
    return response.data;
  },

  freezeAccount: async (ticketId: string, accountId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(
      `/support/staff/tickets/${ticketId}/accounts/${accountId}/freeze`,
      { reason }
    );
    return response.data;
  },

  unfreezeAccount: async (ticketId: string, accountId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(
      `/support/staff/tickets/${ticketId}/accounts/${accountId}/unfreeze`,
      { reason }
    );
    return response.data;
  },

  lockCustomerCard: async (ticketId: string, cardId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(
      `/support/staff/tickets/${ticketId}/cards/${cardId}/lock`,
      { reason }
    );
    return response.data;
  },

  unlockCustomerCard: async (ticketId: string, cardId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(
      `/support/staff/tickets/${ticketId}/cards/${cardId}/unlock`,
      { reason }
    );
    return response.data;
  },

  permanentlyLockCard: async (ticketId: string, cardId: string, reason?: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(
      `/support/staff/tickets/${ticketId}/cards/${cardId}/lock-permanent`,
      { reason }
    );
    return response.data;
  },

  // Team Lead P1 Maker-Checker
  approveP1Ticket: async (ticketId: string, note?: string) => {
    const response = await axiosClient.post<ApiResponse<TicketSummaryDto>>(
      `/support/tickets/${ticketId}/approve`,
      { note }
    );
    return response.data;
  },

  rejectP1Ticket: async (ticketId: string, rejectReason: string, note?: string) => {
    const response = await axiosClient.post<ApiResponse<TicketApprovalDto>>(
      `/support/tickets/${ticketId}/reject`,
      { rejectReason, note }
    );
    return response.data;
  },

  // Admin SLA & Audit
  getSlaOverview: async () => {
    const response = await axiosClient.get<ApiResponse<AdminSlaOverviewDto>>('/support/admin/sla-overview');
    return response.data;
  },

  getRecentAuditEvents: async () => {
    const response = await axiosClient.get<ApiResponse<TicketEventDto[]>>('/support/admin/audit-events');
    return response.data;
  },
};

