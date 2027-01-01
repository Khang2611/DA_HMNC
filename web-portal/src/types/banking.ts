export interface AccountResponse {
  id: string;
  userId: string;
  accountNumber: string;
  balance: number;
  dailyLimit: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface TransferRequest {
  fromAccountId: string;
  toAccountNumber: string;
  toBankCode: string;
  amount: number;
  transferChannel: string;
  authMethod?: string;
  description?: string;
}

export interface TransferResponse {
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

export interface CardResponse {
  id: string;
  userId: string;
  accountId: string;
  cardNumberMasked: string;
  cardLast4: string;
  cardType: string;
  isVirtual: boolean;
  creditLimit: number;
  status: string;
  lockedByBank?: boolean;
  expiredAt: string;
  createdAt: string;
}

export interface IssueCardRequest {
  accountId: string;
  cardType: string;
  isVirtual: boolean;
  pin: string;
}

export interface SavingsResponse {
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

export interface OpenSavingsRequest {
  sourceAccountId: string;
  principalAmount: number;
  termMonths: number;
}

export interface LoanResponse {
  id: string;
  userId: string;
  loanType: string;
  requestedAmount: number;
  termMonths: number;
  interestRate: number;
  collateralValue: number;
  monthlyIncome: number;
  status: string;
  createdAt: string;
}

export interface LoanApplicationRequest {
  loanType: 'CONSUMER' | 'AUTO' | 'MORTGAGE' | 'UNSECURED';
  requestedAmount: number;
  termMonths: number;
  collateralValue?: number;
  monthlyIncome: number;
}

export interface AccountNotificationResponse {
  id: string;
  accountNumber: string;
  direction: 'IN' | 'OUT' | string;
  amount: number;
  fee: number;
  balanceAfter: number;
  title: string;
  message: string;
  referenceCode?: string | null;
  read: boolean;
  createdAt: string;
}

