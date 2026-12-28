import { apiRequest } from './apiClient';

export interface SendSupportMessagePayload {
  conversationId?: string;
  message: string;
  channel?: 'MOBILE_APP' | 'WEB_WIDGET' | 'SUPPORT_FORM';
}

export interface SupportChatApiResponse {
  conversationId: string;
  customerMessageId: string;
  replyMessageId: string;
  route: 'A' | 'B' | 'C' | 'BLOCKED';
  intent: string;
  actionGroup: 'A' | 'B' | 'C';
  priority: 'P1' | 'P2' | 'P3' | 'P4' | 'NONE';
  assignedTeam: string;
  replyText: string;
  aiTransparencyLabel?: string;
  citations?: string[];
  selfServiceSteps?: string[];
  deepLinkScreen?: string;
  ticketId?: string;
  ticketCode?: string;
  slaResolveDeadline?: string;
  blocked: boolean;
  blockReason?: string;
}

export interface ConfirmSelfServicePayload {
  resolved: boolean;
  csatScore?: number;
  feedbackNote?: string;
}

export interface ConfirmSelfServiceApiResponse {
  conversationId: string;
  status: string;
  csatScore?: number;
  ticketId?: string;
  ticketCode?: string;
  slaResolveDeadline?: string;
}

export async function sendSupportMessage(
  payload: SendSupportMessagePayload,
): Promise<SupportChatApiResponse> {
  return apiRequest<SupportChatApiResponse>('/api/v1/support/messages', {
    method: 'POST',
    body: JSON.stringify({
      conversationId: payload.conversationId ?? null,
      message: payload.message,
      channel: payload.channel ?? 'MOBILE_APP',
    }),
  });
}

export async function confirmSelfService(
  messageId: string,
  payload: ConfirmSelfServicePayload,
): Promise<ConfirmSelfServiceApiResponse> {
  return apiRequest<ConfirmSelfServiceApiResponse>(
    `/api/v1/support/messages/${messageId}/confirm`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export interface ConversationHistoryMessage {
  id: string;
  dialogTurn: number;
  actorRole: string;
  maskedContent: string;
  aiAssisted: boolean;
  aiTransparencyLabel?: string | null;
  createdAt: string;
}

export async function getConversationMessages(
  conversationId: string,
): Promise<ConversationHistoryMessage[]> {
  return apiRequest<ConversationHistoryMessage[]>(
    `/api/v1/support/conversations/${conversationId}/messages`,
  );
}

export interface CustomerTicket {
  id: string;
  ticketCode: string;
  conversationId: string;
  status: string;
  intent: string;
  actionGroup: 'A' | 'B' | 'C';
  priority: string;
  assignedTeam: string;
  assignedTeamLabel: string;
  finalReply?: string | null;
  csatScore?: number | null;
  slaResolveDeadline?: string | null;
  firstResponseAt?: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
}

export async function getMyTickets(): Promise<CustomerTicket[]> {
  return apiRequest<CustomerTicket[]>('/api/v1/support/tickets');
}

