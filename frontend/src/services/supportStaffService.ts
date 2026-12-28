import { apiRequest } from './apiClient';

export type SupportTeam =
  | 'EMERGENCY_FRAUD'
  | 'TRANSFER_DISPUTE_247'
  | 'CARD_POS'
  | 'PAYMENT_ACCOUNT'
  | 'DIGITAL_BANKING_TECH'
  | 'GENERAL_ADVISORY_OOD';

export type TicketStatus =
  | 'NEW'
  | 'MASKED_SCREENED'
  | 'TRIAGED'
  | 'AUTO_ANSWERED'
  | 'BLOCKED_GUARD'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_APPROVAL'
  | 'AGENT_ANSWERED'
  | 'AWAITING_CONFIRM'
  | 'REOPENED'
  | 'SLA_WARNING'
  | 'ESCALATED'
  | 'CLOSED'
  | 'LABELED_S8';

export type TicketPriority = 'P1' | 'P2' | 'P3' | 'P4' | 'NONE';

export interface TicketSummary {
  id: string;
  ticketCode: string;
  conversationId: string;
  customerId: string;
  status: TicketStatus;
  intent: string;
  secondaryIntent?: string | null;
  actionGroup: 'A' | 'B' | 'C';
  priority: TicketPriority;
  assignedTeam: SupportTeam;
  assignedAgentId?: string | null;
  hardRuleTriggered: boolean;
  confidence?: number | null;
  slaAckDeadline?: string | null;
  slaWarningAt?: string | null;
  slaResolveDeadline?: string | null;
  slaWarned: boolean;
  firstResponseAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HandoverPackage {
  triageCardJson: string;
  similarTicketsJson: string;
  draftReply: string;
  safetyNote?: string | null;
  modelVersion: string;
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  dialogTurn: number;
  actorRole: string;
  maskedContent: string;
  aiAssisted: boolean;
  aiTransparencyLabel?: string | null;
  createdAt: string;
}

export interface TicketEvent {
  id: string;
  ticketId: string;
  fromStatus?: string | null;
  toStatus: string;
  actorId: string;
  actorRole: string;
  note?: string | null;
  metadataJson: string;
  createdAt: string;
}

export interface TicketApproval {
  id: string;
  ticketId: string;
  approvalRound: number;
  makerAgentId: string;
  checkerLeadId?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  proposedReply: string;
  rejectReason?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface TicketDetail {
  ticket: TicketSummary;
  handover?: HandoverPackage | null;
  messages: ConversationMessage[];
  events: TicketEvent[];
  approvals: TicketApproval[];
}

export interface AdminSlaOverview {
  totalTickets: number;
  openTickets: number;
  p1Tickets: number;
  pendingApprovalTickets: number;
  slaWarningTickets: number;
  escalatedTickets: number;
  closedTickets: number;
  byTeam: Record<string, number>;
  byStatus: Record<string, number>;
}

export async function listStaffTickets(team?: SupportTeam, status?: TicketStatus): Promise<TicketSummary[]> {
  const params = new URLSearchParams();
  if (team) params.set('team', team);
  if (status) params.set('status', status);
  const qs = params.toString();
  return apiRequest<TicketSummary[]>(`/api/v1/support/staff/tickets${qs ? `?${qs}` : ''}`);
}

export async function getStaffTicketDetail(ticketId: string): Promise<TicketDetail> {
  return apiRequest<TicketDetail>(`/api/v1/support/staff/tickets/${ticketId}`);
}

export async function claimTicket(ticketId: string): Promise<TicketSummary> {
  return apiRequest<TicketSummary>(`/api/v1/support/staff/tickets/${ticketId}/claim`, {
    method: 'POST',
  });
}

export async function replyToTicket(
  ticketId: string,
  replyText: string,
  note?: string,
): Promise<TicketSummary> {
  return apiRequest<TicketSummary>(`/api/v1/support/staff/tickets/${ticketId}/reply`, {
    method: 'POST',
    body: JSON.stringify({ replyText, note }),
  });
}

export async function submitP1Approval(
  ticketId: string,
  proposedReply: string,
  note?: string,
): Promise<TicketApproval> {
  return apiRequest<TicketApproval>(`/api/v1/support/staff/tickets/${ticketId}/submit-approval`, {
    method: 'POST',
    body: JSON.stringify({ proposedReply, note }),
  });
}

export async function approveP1Ticket(ticketId: string, note?: string): Promise<TicketSummary> {
  return apiRequest<TicketSummary>(`/api/v1/support/tickets/${ticketId}/approve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function rejectP1Ticket(
  ticketId: string,
  rejectReason: string,
): Promise<TicketApproval> {
  return apiRequest<TicketApproval>(`/api/v1/support/tickets/${ticketId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ rejectReason }),
  });
}

export async function getAdminSlaOverview(): Promise<AdminSlaOverview> {
  return apiRequest<AdminSlaOverview>('/api/v1/support/admin/sla-overview');
}

export async function getAdminAuditEvents(): Promise<TicketEvent[]> {
  return apiRequest<TicketEvent[]>('/api/v1/support/admin/audit-events');
}

export interface CustomerAccountOverview {
  accountId: string;
  userId: string;
  accountNumber: string;
  balance: number;
  dailyLimit: number;
  currency: string;
  status: string;
}

export interface CustomerCardOverview {
  cardId: string;
  userId: string;
  accountId: string;
  cardNumberMasked: string;
  cardLast4: string;
  cardType: string;
  status: string;
}

export interface CustomerBankingSnapshot {
  accounts: CustomerAccountOverview[];
  cards: CustomerCardOverview[];
}

export async function getCustomerBankingSnapshot(ticketId: string): Promise<CustomerBankingSnapshot> {
  return apiRequest<CustomerBankingSnapshot>(`/api/v1/support/staff/tickets/${ticketId}/banking`);
}

export async function freezeCustomerAccount(
  ticketId: string,
  accountId: string,
  reason?: string,
): Promise<void> {
  await apiRequest<void>(`/api/v1/support/staff/tickets/${ticketId}/accounts/${accountId}/freeze`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function unfreezeCustomerAccount(
  ticketId: string,
  accountId: string,
  reason?: string,
): Promise<void> {
  await apiRequest<void>(`/api/v1/support/staff/tickets/${ticketId}/accounts/${accountId}/unfreeze`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function lockCustomerCard(
  ticketId: string,
  cardId: string,
  reason?: string,
): Promise<void> {
  await apiRequest<void>(`/api/v1/support/staff/tickets/${ticketId}/cards/${cardId}/lock`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function unlockCustomerCard(
  ticketId: string,
  cardId: string,
  reason?: string,
): Promise<void> {
  await apiRequest<void>(`/api/v1/support/staff/tickets/${ticketId}/cards/${cardId}/unlock`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function permanentlyLockCustomerCard(
  ticketId: string,
  cardId: string,
  reason?: string,
): Promise<void> {
  await apiRequest<void>(`/api/v1/support/staff/tickets/${ticketId}/cards/${cardId}/lock-permanent`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function closeTicketOnServer(ticketId: string, reason?: string): Promise<TicketSummary> {
  return apiRequest<TicketSummary>(`/api/v1/support/staff/tickets/${ticketId}/close`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function sendStaffChatMessage(
  ticketId: string,
  message: string,
): Promise<ConversationMessage> {
  return apiRequest<ConversationMessage>(`/api/v1/support/staff/tickets/${ticketId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ replyText: message }),
  });
}

