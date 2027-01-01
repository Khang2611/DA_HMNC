import { axiosClient } from './axiosClient';
import { ApiResponse } from '../types/api';
import {
  AccountResponse,
  TransferRequest,
  TransferResponse,
  CardResponse,
  IssueCardRequest,
  SavingsResponse,
  OpenSavingsRequest,
  LoanResponse,
  LoanApplicationRequest,
  AccountNotificationResponse,
} from '../types/banking';

export const bankingApi = {
  // Accounts
  getAccounts: async () => {
    const response = await axiosClient.get<ApiResponse<AccountResponse[]>>('/banking/accounts');
    return response.data;
  },

  getAccountById: async (id: string) => {
    const response = await axiosClient.get<ApiResponse<AccountResponse>>(`/banking/accounts/${id}`);
    return response.data;
  },

  deposit: async (accountId: string, amount: number, description?: string) => {
    const response = await axiosClient.post<ApiResponse<AccountResponse>>(`/banking/accounts/${accountId}/deposit`, {
      amount,
      description,
    });
    return response.data;
  },

  // Transfers
  transfer: async (data: TransferRequest) => {
    const response = await axiosClient.post<ApiResponse<TransferResponse>>('/banking/transfers', data);
    return response.data;
  },

  getHistory: async (accountId: string) => {
    const response = await axiosClient.get<ApiResponse<TransferResponse[]>>(
      `/banking/transfers/history/${accountId}`
    );
    return response.data;
  },

  // Cards
  getCards: async () => {
    const response = await axiosClient.get<ApiResponse<CardResponse[]>>('/banking/cards');
    return response.data;
  },

  issueCard: async (data: IssueCardRequest) => {
    const response = await axiosClient.post<ApiResponse<CardResponse>>('/banking/cards/issue', data);
    return response.data;
  },

  lockCard: async (cardId: string) => {
    const response = await axiosClient.post<ApiResponse<CardResponse>>(`/banking/cards/${cardId}/lock`);
    return response.data;
  },

  unlockCard: async (cardId: string) => {
    const response = await axiosClient.post<ApiResponse<CardResponse>>(`/banking/cards/${cardId}/unlock`);
    return response.data;
  },

  reportLostCard: async (cardId: string) => {
    const response = await axiosClient.post<ApiResponse<CardResponse>>(`/banking/cards/${cardId}/report-lost`);
    return response.data;
  },

  // Savings
  getSavings: async () => {
    const response = await axiosClient.get<ApiResponse<SavingsResponse[]>>('/banking/savings');
    return response.data;
  },

  openSavings: async (data: OpenSavingsRequest) => {
    const response = await axiosClient.post<ApiResponse<SavingsResponse>>('/banking/savings/open', data);
    return response.data;
  },

  settleSavings: async (savingsId: string) => {
    const response = await axiosClient.post<ApiResponse<SavingsResponse>>(`/banking/savings/${savingsId}/settle`);
    return response.data;
  },

  // Loans
  getLoans: async () => {
    const response = await axiosClient.get<ApiResponse<LoanResponse[]>>('/banking/loans');
    return response.data;
  },

  applyLoan: async (data: LoanApplicationRequest) => {
    const response = await axiosClient.post<ApiResponse<LoanResponse>>('/banking/loans/apply', data);
    return response.data;
  },

  // Notifications
  getNotifications: async () => {
    const response = await axiosClient.get<ApiResponse<AccountNotificationResponse[]>>('/banking/notifications');
    return response.data;
  },

  markNotificationRead: async (id: string) => {
    const response = await axiosClient.post<ApiResponse<void>>(`/banking/notifications/${id}/read`);
    return response.data;
  },

  markAllNotificationsRead: async () => {
    const response = await axiosClient.post<ApiResponse<void>>('/banking/notifications/read-all');
    return response.data;
  },
};

