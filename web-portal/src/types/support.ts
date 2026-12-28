export type SupportTeam =
  | 'EMERGENCY_FRAUD'
  | 'TRANSFER_DISPUTE_247'
  | 'CARD_POS'
  | 'PAYMENT_ACCOUNT'
  | 'DIGITAL_BANKING_TECH'
  | 'GENERAL_ADVISORY_OOD';

export type TicketPriority = 'P1' | 'P2' | 'P3' | 'P4' | 'NONE';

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

export interface SendSupportMessageRequest {
  conversationId?: string | null;
  message: string;
  channel?: 'WEB_WIDGET' | 'MOBILE_APP' | 'SUPPORT_FORM';
}

export interface SupportChatResponse {
  conversationId: string;
  customerMessageId: string;
  replyMessageId: string;
  route: string;
  intent: string;
  actionGroup: 'A' | 'B' | 'C' | string;
  priority: TicketPriority;
  assignedTeam: SupportTeam | string;
  replyText: string;
  aiTransparencyLabel?: string | null;
  citations?: string[];
  selfServiceSteps?: string[];
  deepLinkScreen?: string | null;
  ticketId?: string | null;
  ticketCode?: string | null;
  slaResolveDeadline?: string | null;
  blocked: boolean;
  blockReason?: string | null;
}

export interface ConfirmSelfServiceRequest {
  resolved: boolean;
  csatScore?: number;
  feedbackNote?: string;
}

export interface ConfirmSelfServiceResponse {
  conversationId: string;
  status: string;
  csatScore?: number | null;
  ticketId?: string | null;
  ticketCode?: string | null;
  slaResolveDeadline?: string | null;
}

export interface ConversationMessageDto {
  id: string;
  dialogTurn: number;
  actorRole: string;
  maskedContent: string;
  aiAssisted: boolean;
  aiTransparencyLabel?: string | null;
  createdAt: string;
}

export interface TicketSummaryDto {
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

export interface HandoverPackageDto {
  triageCardJson: string;
  similarTicketsJson: string;
  draftReply: string;
  safetyNote?: string | null;
  modelVersion: string;
  createdAt: string;
}

export interface TicketEventDto {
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

export interface TicketApprovalDto {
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

export interface TicketDetailDto {
  ticket: TicketSummaryDto;
  handover?: HandoverPackageDto | null;
  messages: ConversationMessageDto[];
  events: TicketEventDto[];
  approvals: TicketApprovalDto[];
}

export interface AdminSlaOverviewDto {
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

export interface CustomerBankingSnapshotDto {
  accounts: {
    accountId: string;
    userId: string;
    accountNumber: string;
    balance: number;
    dailyLimit: number;
    currency: string;
    status: string;
  }[];
  cards: {
    cardId: string;
    userId: string;
    accountId: string;
    cardNumberMasked: string;
    cardLast4: string;
    cardType: string;
    virtual: boolean;
    creditLimit: number;
    status: string;
  }[];
}

export interface CustomerTicketDto {
  id: string;
  ticketCode: string;
  conversationId: string;
  status: TicketStatus;
  intent: string;
  actionGroup: 'A' | 'B' | 'C';
  priority: TicketPriority;
  assignedTeam: SupportTeam;
  assignedTeamLabel: string;
  finalReply?: string | null;
  csatScore?: number | null;
  slaResolveDeadline?: string | null;
  firstResponseAt?: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
}

