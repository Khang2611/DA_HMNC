import { apiRequest } from './apiClient';
import {
  Account,
  BankCard,
  CardStatus,
  CardType,
  SavingsAccount,
  SavingsStatus,
  Transaction,
} from '../types/banking';
import { UserProfile } from '../types/settings';

interface AccountApiResponse {
  id: string;
  userId: string;
  accountNumber: string;
  balance: number;
  dailyLimit: number;
  currency: string;
  status: string;
  createdAt: string;
}

interface TransferApiResponse {
  transactionId: string;
  referenceCode: string;
  fromAccountNumber: string;
  toAccountNumber: string;
  toBankCode: string;
  amount: number;
  fee: number;
  description: string;
  status: string;
  remainingBalance: number;
  createdAt: string;
}

interface CardApiResponse {
  id: string;
  userId: string;
  accountId: string;
  cardNumberMasked: string;
  cardLast4: string;
  cardType: string;
  isVirtual: boolean;
  creditLimit: number;
  status: string;
  expiredAt: string;
  createdAt: string;
}

interface SavingsApiResponse {
  id: string;
  userId: string;
  sourceAccountId: string;
  principalAmount: number;
  termMonths: number;
  interestRate: number;
  status: string;
  openedAt: string;
  maturityDate: string;
}

interface UserProfileApiResponse {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth?: string | null;
  role: string;
  status: string;
  kycStatus: string;
  kycBiometricVerified: boolean;
  emailVerified: boolean;
  customerTier?: string | null;
  createdAt: string;
}

function formatDateDdMmYyyy(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export async function getMyProfile(): Promise<UserProfile> {
  const res = await apiRequest<UserProfileApiResponse>('/api/v1/auth/me');
  const name = res.fullName || res.username || 'Khách hàng';
  return {
    id: res.id,
    fullName: name,
    avatarInitial: getInitials(name),
    phoneNumber: res.phoneNumber || '',
    email: res.email || '',
    dateOfBirth: res.dateOfBirth || '—',
    idDocumentType: 'CCCD gắn chip',
    idDocumentNumber: 'Đã xác thực',
    address: 'VinaTrust Bank Digital',
    customerTier: res.customerTier || 'Standard',
    customerId: `VTB-${res.id.slice(0, 8).toUpperCase()}`,
    kycStatus: res.kycStatus?.toUpperCase() === 'VERIFIED' ? 'verified' : 'unverified',
    kycVerifiedAt: res.kycBiometricVerified ? formatDateDdMmYyyy(res.createdAt) : undefined,
  };
}

export async function getMyAccounts(): Promise<Account[]> {
  const list = await apiRequest<AccountApiResponse[]>('/api/v1/banking/accounts');
  return list.map((a, idx) => ({
    id: a.id,
    accountNumber: a.accountNumber,
    accountName: idx === 0 ? 'Tài khoản thanh toán' : `Tài khoản ${a.accountNumber.slice(-4)}`,
    balance: Number(a.balance || 0),
    currency: a.currency || 'VND',
    type: 'checking',
    cardMask: `•••• ${a.accountNumber.slice(-4)}`,
  }));
}

export async function getAccountTransactions(
  accountId: string,
  accountNumber: string,
): Promise<Transaction[]> {
  const list = await apiRequest<TransferApiResponse[]>(`/api/v1/banking/transfers/history/${accountId}`);
  return list.map((t) => {
    const isOutgoing = t.fromAccountNumber === accountNumber;
    const amt = Number(t.amount || 0);
    const ref = t.referenceCode || '';
    const isDeposit = ref.startsWith('DEP') || t.fromAccountNumber === 'SYSTEM';
    const isSavingsOpen = ref.startsWith('SAV');
    const isSavingsSettle = ref.startsWith('STL');

    let txType: Transaction['type'] = isOutgoing ? 'transfer_out' : 'transfer_in';
    let title = isOutgoing
      ? `Chuyển tiền tới ${t.toAccountNumber}`
      : `Nhận tiền từ ${t.fromAccountNumber}`;
    let category = 'Chuyển tiền';

    if (isSavingsOpen) {
      txType = 'payment';
      title = t.description || `Gửi tiết kiệm (${t.toAccountNumber})`;
      category = 'Tiết kiệm';
    } else if (isSavingsSettle) {
      txType = 'interest';
      title = t.description || 'Tất toán sổ tiết kiệm';
      category = 'Tiết kiệm';
    } else if (isDeposit) {
      txType = 'topup';
      title = t.description || 'Nạp tiền vào tài khoản';
      category = 'Nạp tiền';
    }

    return {
      id: t.transactionId,
      title,
      category,
      amount: isOutgoing ? -amt : amt,
      timestamp: formatDateDdMmYyyy(t.createdAt),
      type: txType,
      recipientAccountNumber: t.toAccountNumber,
      recipientBank: t.toBankCode,
      senderAccountNumber:
        t.fromAccountNumber === 'SYSTEM' ? undefined : t.fromAccountNumber,
      note: t.description || '',
      accountId,
      createdAt: t.createdAt,
      referenceCode: t.referenceCode,
      fee: t.fee !== undefined && t.fee !== null ? Number(t.fee) : undefined,
      status: t.status?.toLowerCase() === 'failed' ? 'failed' : 'success',
    };
  });
}

export interface InternalAccountLookup {
  accountNumber: string;
  accountHolderName: string;
  status: string;
}

export async function lookupInternalAccount(accountNumber: string): Promise<InternalAccountLookup> {
  const encoded = encodeURIComponent(accountNumber.trim());
  return apiRequest<InternalAccountLookup>(`/api/v1/banking/accounts/lookup?accountNumber=${encoded}`);
}

export async function executeRealTransfer(params: {
  fromAccountId: string;
  toAccountNumber: string;
  toBankCode: string;
  amount: number;
  description?: string;
}): Promise<TransferApiResponse> {
  const normalizedBank = (params.toBankCode || '7BANK').toUpperCase();
  const isInternal = ['7BANK', 'VINATRUST', 'MAUVE'].includes(normalizedBank);
  return apiRequest<TransferApiResponse>('/api/v1/banking/transfers', {
    method: 'POST',
    body: JSON.stringify({
      fromAccountId: params.fromAccountId,
      toAccountNumber: params.toAccountNumber,
      toBankCode: isInternal ? '7BANK' : params.toBankCode,
      amount: params.amount,
      transferChannel: isInternal ? 'INTERNAL' : 'NAPAS_247',
      authMethod: 'PIN',
      description: params.description || 'Chuyển tiền 7bank',
    }),
  });
}

export async function getMyCards(cardholderName: string): Promise<BankCard[]> {
  const list = await apiRequest<CardApiResponse[]>('/api/v1/banking/cards');
  return list.map((c) => {
    const rawType = c.cardType?.toLowerCase() || '';
    const type: CardType = rawType.includes('credit') ? 'credit' : 'debit';
    const rawStatus = c.status?.toUpperCase() || 'ACTIVE';
    const status: CardStatus =
      rawStatus === 'LOCKED' ? 'locked' : rawStatus === 'LOST' ? 'lost' : 'active';
    const expiryDate = new Date(c.expiredAt);
    const expiry = Number.isNaN(expiryDate.getTime())
      ? '12/29'
      : `${String(expiryDate.getMonth() + 1).padStart(2, '0')}/${String(expiryDate.getFullYear()).slice(-2)}`;

    return {
      id: c.id,
      type,
      status,
      network: type === 'credit' ? 'visa' : 'napas',
      cardName: c.isVirtual ? 'Thẻ ảo VinaTrust' : `Thẻ ${type === 'credit' ? 'Tín dụng' : 'Ghi nợ'} VinaTrust`,
      maskedNumber: c.cardNumberMasked || `•••• •••• •••• ${c.cardLast4}`,
      cardholderName: cardholderName.toUpperCase(),
      expiry,
      linkedAccountId: c.accountId,
      dailyLimit: 50_000_000,
      minDailyLimit: 1_000_000,
      maxDailyLimit: 200_000_000,
      onlinePaymentsEnabled: true,
      internationalPaymentsEnabled: type === 'credit',
      contactlessEnabled: !c.isVirtual,
      creditLimit: c.creditLimit ? Number(c.creditLimit) : undefined,
      availableLimit: c.creditLimit ? Number(c.creditLimit) : undefined,
    };
  });
}

export async function updateCardStatusOnServer(
  cardId: string,
  nextStatus: CardStatus,
): Promise<void> {
  if (nextStatus === 'locked') {
    await apiRequest(`/api/v1/banking/cards/${cardId}/lock`, { method: 'POST' });
  } else if (nextStatus === 'active') {
    await apiRequest(`/api/v1/banking/cards/${cardId}/unlock`, { method: 'POST' });
  } else if (nextStatus === 'lost') {
    await apiRequest(`/api/v1/banking/cards/${cardId}/report-lost`, { method: 'POST' });
  }
}

export async function getMySavings(): Promise<SavingsAccount[]> {
  const list = await apiRequest<SavingsApiResponse[]>('/api/v1/banking/savings');
  return list.map((s) => {
    const rawStatus = s.status?.toUpperCase() || 'ACTIVE';
    const status: SavingsStatus =
      rawStatus === 'SETTLED' ? 'settled' : rawStatus === 'MATURED' ? 'matured' : 'active';
    const principal = Number(s.principalAmount || 0);
    const rate = Number(s.interestRate || 0);
    const normalizedRate = rate > 1 ? rate / 100 : rate;
    return {
      id: s.id,
      accountNumber: `STK-${s.id.slice(0, 6).toUpperCase()}`,
      sourceAccountId: s.sourceAccountId,
      principal,
      termMonths: s.termMonths,
      annualRate: normalizedRate,
      startDate: formatDateDdMmYyyy(s.openedAt),
      maturityDate: formatDateDdMmYyyy(s.maturityDate),
      estimatedInterest: Math.round(principal * normalizedRate * (s.termMonths / 12)),
      maturityInstruction: 'transfer_all',
      status,
    };
  });
}

export async function openSavingsOnServer(params: {
  sourceAccountId: string;
  principalAmount: number;
  termMonths: number;
}): Promise<SavingsApiResponse> {
  return apiRequest<SavingsApiResponse>('/api/v1/banking/savings/open', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function settleSavingsOnServer(savingsId: string): Promise<SavingsApiResponse> {
  return apiRequest<SavingsApiResponse>(`/api/v1/banking/savings/${savingsId}/settle`, {
    method: 'POST',
  });
}

export interface AccountNotificationItem {
  id: string;
  accountNumber: string;
  direction: 'IN' | 'OUT';
  amount: number;
  fee: number;
  balanceAfter: number;
  title: string;
  message: string;
  referenceCode?: string;
  read: boolean;
  createdAt: string;
}

export async function getMyNotifications(): Promise<AccountNotificationItem[]> {
  return apiRequest<AccountNotificationItem[]>('/api/v1/banking/notifications');
}

export async function markNotificationAsRead(id: string): Promise<void> {
  await apiRequest(`/api/v1/banking/notifications/${id}/read`, { method: 'POST' });
}

export async function markAllNotificationsAsRead(): Promise<void> {
  await apiRequest('/api/v1/banking/notifications/read-all', { method: 'POST' });
}

export async function issueCardOnServer(params: {
  accountId: string;
  cardType: 'DEBIT' | 'CREDIT';
  isVirtual: boolean;
  pin: string;
}): Promise<CardApiResponse> {
  return apiRequest<CardApiResponse>('/api/v1/banking/cards/issue', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

