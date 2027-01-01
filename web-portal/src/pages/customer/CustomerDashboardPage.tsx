import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { bankingApi } from '../../api/bankingApi';
import { supportApi } from '../../api/supportApi';
import {
  AccountResponse,
  CardResponse,
  SavingsResponse,
  TransferResponse,
  LoanResponse,
} from '../../types/banking';
import { CustomerTicketDto } from '../../types/support';
import { ChatbotWidget } from '../../components/chat/ChatbotWidget';
import {
  Wallet,
  CreditCard,
  Send,
  PiggyBank,
  ShieldCheck,
  TrendingUp,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  X,
  AlertCircle,
  CheckCircle2,
  Ticket,
  MessageSquare,
  Clock,
} from 'lucide-react';
import axios from 'axios';

export const CustomerDashboardPage: React.FC = () => {
  const { user } = useAuth();

  // Live state from Backend
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [cards, setCards] = useState<CardResponse[]>([]);
  const [savings, setSavings] = useState<SavingsResponse[]>([]);
  const [loans, setLoans] = useState<LoanResponse[]>([]);
  const [transactions, setTransactions] = useState<TransferResponse[]>([]);
  const [tickets, setTickets] = useState<CustomerTicketDto[]>([]);
  const [chatConvId, setChatConvId] = useState<string | null>(null);
  const [chatOpenSignal, setChatOpenSignal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Modals state
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [isSavingsOpen, setIsSavingsOpen] = useState(false);
  const [isIssueCardOpen, setIsIssueCardOpen] = useState(false);
  const [isLoanOpen, setIsLoanOpen] = useState(false);
  const [isDepositOpen, setIsDepositOpen] = useState(false);

  // Deposit Form State
  const [depositAmount, setDepositAmount] = useState('5000000');
  const [depositNote, setDepositNote] = useState('');
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);

  // Loan Form State
  const [loanForm, setLoanForm] = useState({
    loanType: 'CONSUMER' as 'CONSUMER' | 'AUTO' | 'MORTGAGE' | 'UNSECURED',
    requestedAmount: '20000000',
    termMonths: 12,
    collateralValue: '0',
    monthlyIncome: '15000000',
  });
  const [isSubmittingLoan, setIsSubmittingLoan] = useState(false);
  const [loanError, setLoanError] = useState<string | null>(null);

  // Transfer Form State
  const [transferForm, setTransferForm] = useState({
    toAccountNumber: '',
    toBankCode: '7BANK',
    amount: '',
    description: '',
  });
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  // Savings Form State
  const [savingsForm, setSavingsForm] = useState({
    principalAmount: '1000000',
    termMonths: 6,
  });
  const [isSubmittingSavings, setIsSubmittingSavings] = useState(false);
  const [savingsError, setSavingsError] = useState<string | null>(null);

  // Card Form State
  const [cardForm, setCardForm] = useState({
    cardType: 'DEBIT',
    isVirtual: true,
    pin: '123456',
  });
  const [isSubmittingCard, setIsSubmittingCard] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  // Fetch all banking data
  const loadBankingData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [accRes, cardRes, savRes, loanRes, ticketRes] = await Promise.all([
        bankingApi.getAccounts().catch(() => ({ data: [] })),
        bankingApi.getCards().catch(() => ({ data: [] })),
        bankingApi.getSavings().catch(() => ({ data: [] })),
        bankingApi.getLoans().catch(() => ({ data: [] })),
        supportApi.getMyTickets().catch(() => ({ data: [] })),
      ]);

      const accList = accRes.data || [];
      setAccounts(accList);
      setCards(cardRes.data || []);
      setSavings(savRes.data || []);
      setLoans(loanRes.data || []);
      setTickets(ticketRes.data || []);

      if (accList.length > 0) {
        const histRes = await bankingApi.getHistory(accList[0].id).catch(() => ({ data: [] }));
        setTransactions(histRes.data || []);
      }
    } catch (err) {
      console.error('Failed to load banking data', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBankingData();
  }, [loadBankingData]);

  const activeAccount = accounts[0];

  // Handle Transfer
  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;

    const numAmount = parseFloat(transferForm.amount);
    if (isNaN(numAmount) || numAmount < 2000) {
      setTransferError('Số tiền chuyển tối thiểu là 2.000 ₫');
      return;
    }
    if (numAmount > activeAccount.balance) {
      setTransferError('Số dư khả dụng không đủ để thực hiện giao dịch này.');
      return;
    }

    setIsSubmittingTransfer(true);
    setTransferError(null);

    try {
      const res = await bankingApi.transfer({
        fromAccountId: activeAccount.id,
        toAccountNumber: transferForm.toAccountNumber.trim(),
        toBankCode: transferForm.toBankCode,
        amount: numAmount,
        transferChannel: transferForm.toBankCode === '7BANK' ? 'INTERNAL' : 'NAPAS_247',
        authMethod: 'OTP',
        description: transferForm.description.trim() || `Chuyển tiền từ ${activeAccount.accountNumber}`,
      });

      if (res.success) {
        setToastMessage({
          text: `Chuyển tiền thành công! Mã giao dịch: ${res.data.referenceCode}`,
          type: 'success',
        });
        setIsTransferOpen(false);
        setTransferForm({ toAccountNumber: '', toBankCode: '7BANK', amount: '', description: '' });
        loadBankingData();
        window.dispatchEvent(new Event('vinatrust:refresh-notifications'));
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setTransferError(err.response?.data?.message || 'Giao dịch chuyển tiền thất bại.');
      } else {
        setTransferError('Lỗi kết nối máy chủ.');
      }
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  // Handle Open Savings
  const handleOpenSavings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;

    const numAmount = parseFloat(savingsForm.principalAmount);
    if (isNaN(numAmount) || numAmount < 1000000) {
      setSavingsError('Số tiền gửi tiết kiệm tối thiểu là 1.000.000 ₫');
      return;
    }
    if (numAmount > activeAccount.balance) {
      setSavingsError('Số dư tài khoản không đủ để mở sổ tiết kiệm.');
      return;
    }

    setIsSubmittingSavings(true);
    setSavingsError(null);

    try {
      const res = await bankingApi.openSavings({
        sourceAccountId: activeAccount.id,
        principalAmount: numAmount,
        termMonths: savingsForm.termMonths,
      });

      if (res.success) {
        setToastMessage({
          text: `Mở sổ tiết kiệm ${numAmount.toLocaleString('vi-VN')} ₫ thành công!`,
          type: 'success',
        });
        setIsSavingsOpen(false);
        loadBankingData();
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setSavingsError(err.response?.data?.message || 'Mở sổ tiết kiệm thất bại.');
      } else {
        setSavingsError('Lỗi kết nối máy chủ.');
      }
    } finally {
      setIsSubmittingSavings(false);
    }
  };

  // Handle Card Issue
  const handleIssueCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;

    setIsSubmittingCard(true);
    setCardError(null);

    try {
      const res = await bankingApi.issueCard({
        accountId: activeAccount.id,
        cardType: cardForm.cardType,
        isVirtual: cardForm.isVirtual,
        pin: cardForm.pin,
      });

      if (res.success) {
        setToastMessage({
          text: `Phát hành thẻ ${res.data.cardNumberMasked} thành công!`,
          type: 'success',
        });
        setIsIssueCardOpen(false);
        loadBankingData();
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setCardError(err.response?.data?.message || 'Phát hành thẻ thất bại.');
      } else {
        setCardError('Lỗi kết nối máy chủ.');
      }
    } finally {
      setIsSubmittingCard(false);
    }
  };

  // Handle Toggle Card Lock
  const handleToggleCardLock = async (card: CardResponse) => {
    if (isActionLoading) return;
    setIsActionLoading(true);
    try {
      if (card.status === 'ACTIVE') {
        await bankingApi.lockCard(card.id);
        setToastMessage({ text: `Đã khóa thẻ **** ${card.cardLast4} thành công`, type: 'success' });
      } else {
        await bankingApi.unlockCard(card.id);
        setToastMessage({ text: `Đã mở khóa thẻ **** ${card.cardLast4} thành công`, type: 'success' });
      }
      await loadBankingData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || 'Thao tác cập nhật trạng thái thẻ thất bại'
        : 'Thao tác cập nhật trạng thái thẻ thất bại';
      setToastMessage({ text: msg, type: 'error' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleSettleSavings = async (savingsId: string) => {
    if (isActionLoading) return;
    setIsActionLoading(true);
    try {
      await bankingApi.settleSavings(savingsId);
      setToastMessage({ text: 'Tất toán sổ tiết kiệm và hoàn gốc + lãi về tài khoản thành công!', type: 'success' });
      await loadBankingData();
    } catch {
      setToastMessage({ text: 'Tất toán sổ tiết kiệm thất bại.', type: 'error' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleReportLostCard = async (card: CardResponse) => {
    if (isActionLoading) return;
    setIsActionLoading(true);
    try {
      await bankingApi.reportLostCard(card.id);
      setToastMessage({ text: `Đã báo mất và vô hiệu hóa vĩnh viễn thẻ **** ${card.cardLast4}`, type: 'success' });
      await loadBankingData();
    } catch {
      setToastMessage({ text: 'Báo mất thẻ thất bại.', type: 'error' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    const numAmount = parseFloat(depositAmount);
    if (isNaN(numAmount) || numAmount < 10000) {
      setDepositError('Số tiền nạp tối thiểu là 10.000 ₫');
      return;
    }
    setIsSubmittingDeposit(true);
    setDepositError(null);
    try {
      const res = await bankingApi.deposit(
        activeAccount.id,
        numAmount,
        depositNote.trim() || 'Nạp tiền trực tuyến vào tài khoản'
      );
      if (res.success) {
        setToastMessage({
          text: `Nạp ${numAmount.toLocaleString('vi-VN')} ₫ vào tài khoản thành công!`,
          type: 'success',
        });
        setIsDepositOpen(false);
        setDepositNote('');
        loadBankingData();
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setDepositError(err.response?.data?.message || 'Nạp tiền thất bại.');
      } else {
        setDepositError('Lỗi kết nối máy chủ.');
      }
    } finally {
      setIsSubmittingDeposit(false);
    }
  };

  const handleApplyLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingLoan(true);
    setLoanError(null);
    try {
      const res = await bankingApi.applyLoan({
        loanType: loanForm.loanType,
        requestedAmount: parseFloat(loanForm.requestedAmount),
        termMonths: Number(loanForm.termMonths),
        collateralValue: parseFloat(loanForm.collateralValue || '0'),
        monthlyIncome: parseFloat(loanForm.monthlyIncome),
      });
      if (res.success) {
        setToastMessage({ text: 'Gửi hồ sơ đăng ký khoản vay thành công!', type: 'success' });
        setIsLoanOpen(false);
        loadBankingData();
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setLoanError(err.response?.data?.message || 'Đăng ký khoản vay thất bại.');
      } else {
        setLoanError('Lỗi kết nối máy chủ.');
      }
    } finally {
      setIsSubmittingLoan(false);
    }
  };

  return (
    <div className="space-y-6 relative pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className={`p-4 rounded-xl text-xs flex items-center justify-between border ${
          toastMessage.type === 'success'
            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
            : 'bg-red-500/15 border-red-500/30 text-red-300'
        }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Welcome Banner */}
      <div className="glass-card rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute -right-20 -top-20 w-64 h-64 bg-brand-secondary/15 rounded-full blur-2xl pointer-events-none" />
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-brand-secondary/20 text-brand-secondary font-semibold border border-brand-secondary/30">
                Hạng: {user?.customerTier || 'STANDARD'}
              </span>
              {user?.kycBiometricVerified ? (
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Sinh trắc học đã xác thực
                </span>
              ) : (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-medium">
                  Chưa xác thực eKYC
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold text-white">
              Xin chào, {user?.fullName || user?.username}!
            </h2>
            <p className="text-xs text-brand-light/60 mt-1">
              Dữ liệu tài khoản kết nối thời gian thực với hệ thống 7Bank Core Banking.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDepositOpen(true)}
              disabled={!activeAccount}
              className="px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Nạp tiền
            </button>
            <button
              onClick={() => setIsTransferOpen(true)}
              disabled={!activeAccount}
              className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" /> Chuyển tiền 24/7
            </button>
            <button
              onClick={() => loadBankingData()}
              className="btn-secondary px-3 py-2 rounded-xl text-xs flex items-center gap-1.5"
              title="Làm mới số dư"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Làm mới
            </button>
          </div>
        </div>
      </div>

      {/* Real Account Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Main Payment Account Card */}
        <div className="glass-card rounded-2xl p-5 border border-brand-borderMauve/40 relative overflow-hidden">
          <div className="flex items-center justify-between mb-3 text-xs text-brand-light/70">
            <span className="flex items-center gap-1.5 font-medium">
              <Wallet className="w-4 h-4 text-brand-secondary" /> Tài khoản thanh toán chính
            </span>
            <span className="text-[11px] font-mono text-emerald-400 font-semibold">
              {activeAccount?.status || 'ACTIVE'}
            </span>
          </div>

          <div className="text-2xl font-bold text-white tracking-tight mb-2">
            {activeAccount
              ? Number(activeAccount.balance).toLocaleString('vi-VN')
              : '0'}{' '}
            <span className="text-xs text-brand-light/60 font-normal">₫</span>
          </div>

          <div className="text-[11px] text-brand-light/60 font-mono flex items-center justify-between">
            <span>STK: {activeAccount?.accountNumber || 'Đang cấp...'}</span>
            <span className="text-[10px] text-brand-light/40">Hạn mức: 100M/ngày</span>
          </div>
        </div>

        {/* Savings Overview Card */}
        <div className="glass-card rounded-2xl p-5 border border-brand-borderMauve/40">
          <div className="flex items-center justify-between mb-3 text-xs text-brand-light/70">
            <span className="flex items-center gap-1.5 font-medium">
              <PiggyBank className="w-4 h-4 text-brand-secondary" /> Tiết kiệm tích lũy
            </span>
            <button
              onClick={() => setIsSavingsOpen(true)}
              className="text-[11px] text-brand-secondary hover:underline flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" /> Mở sổ mới
            </button>
          </div>

          <div className="text-2xl font-bold text-white tracking-tight mb-2">
            {savings.reduce((acc, s) => acc + Number(s.principalAmount), 0).toLocaleString('vi-VN')}{' '}
            <span className="text-xs text-brand-light/60 font-normal">₫</span>
          </div>

          <div className="text-[11px] text-brand-light/60">
            {savings.length > 0 ? (
              <span>{savings.length} sổ đang gửi sinh lời</span>
            ) : (
              <span className="text-brand-light/40">Chưa có sổ tiết kiệm nào</span>
            )}
          </div>
        </div>

        {/* Card Overview Card */}
        <div className="glass-card rounded-2xl p-5 border border-brand-borderMauve/40">
          <div className="flex items-center justify-between mb-3 text-xs text-brand-light/70">
            <span className="flex items-center gap-1.5 font-medium">
              <CreditCard className="w-4 h-4 text-brand-secondary" /> Thẻ ngân hàng 7Bank
            </span>
            <button
              onClick={() => setIsIssueCardOpen(true)}
              className="text-[11px] text-brand-secondary hover:underline flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" /> Mở thẻ
            </button>
          </div>

          <div className="text-2xl font-bold text-white tracking-tight mb-2">
            {cards.length} <span className="text-xs text-brand-light/60 font-normal">thẻ đang quản lý</span>
          </div>

          <div className="text-[11px] text-brand-light/60">
            {cards.length > 0 ? (
              <span className="font-mono">Thẻ gần nhất: **** {cards[0].cardLast4}</span>
            ) : (
              <span className="text-brand-light/40">Chưa phát hành thẻ</span>
            )}
          </div>
        </div>
      </div>

      {/* Quick Services Buttons */}
      <div>
        <h3 className="text-sm font-semibold text-white mb-3">Dịch vụ ngân hàng số</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div
            onClick={() => setIsTransferOpen(true)}
            className="glass-card rounded-xl p-4 text-center hover:border-brand-secondary/40 cursor-pointer transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-secondary/20 text-brand-secondary mx-auto flex items-center justify-center mb-2">
              <Send className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-white">Chuyển tiền 24/7</div>
            <div className="text-[10px] text-brand-light/50 mt-0.5">Nội bộ & Napas 247 tức thời</div>
          </div>

          <div
            onClick={() => setIsSavingsOpen(true)}
            className="glass-card rounded-xl p-4 text-center hover:border-brand-secondary/40 cursor-pointer transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-secondary/20 text-brand-secondary mx-auto flex items-center justify-center mb-2">
              <PiggyBank className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-white">Gửi tiết kiệm Online</div>
            <div className="text-[10px] text-brand-light/50 mt-0.5">Lãi suất cạnh tranh tới 7.2%</div>
          </div>

          <div
            onClick={() => setIsIssueCardOpen(true)}
            className="glass-card rounded-xl p-4 text-center hover:border-brand-secondary/40 cursor-pointer transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-secondary/20 text-brand-secondary mx-auto flex items-center justify-center mb-2">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-white">Phát hành Thẻ ảo</div>
            <div className="text-[10px] text-brand-light/50 mt-0.5">Kích hoạt và chi tiêu ngay lập tức</div>
          </div>

          <div
            onClick={() => {
              if (cards.length > 0) handleToggleCardLock(cards[0]);
              else setToastMessage({ text: 'Bạn chưa phát hành thẻ nào để khóa', type: 'error' });
            }}
            className="glass-card rounded-xl p-4 text-center hover:border-brand-secondary/40 cursor-pointer transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-secondary/20 text-brand-secondary mx-auto flex items-center justify-center mb-2">
              <Lock className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-white">Khóa thẻ khẩn cấp</div>
            <div className="text-[10px] text-brand-light/50 mt-0.5">Khóa/mở khóa thẻ tức thời</div>
          </div>
        </div>
      </div>

      {/* Real Cards List */}
      {cards.length > 0 && (
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-secondary" /> Danh sách Thẻ của bạn
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {cards.map((c) => (
              <div key={c.id} className="p-4 rounded-xl bg-brand-surfaceL2/80 border border-brand-borderMauve/20 flex flex-col justify-between h-36">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{c.cardType} {c.isVirtual ? '(Ảo)' : ''}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                      c.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      {c.status === 'LOST' ? 'LOST' : c.lockedByBank ? 'AN NINH KHÓA' : c.status}
                    </span>
                  </div>
                  <div className="font-mono text-base text-brand-light tracking-widest mt-3">
                    {c.cardNumberMasked}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-brand-borderSubtle text-xs">
                  <span className="text-[10px] text-brand-light/50">
                    Hết hạn: {new Date(c.expiredAt).toLocaleDateString('vi-VN')}
                  </span>
                  {c.status === 'LOST' || c.status === 'CLOSED' ? (
                    <span className="text-[10px] text-red-400 font-semibold">Đã khóa vĩnh viễn</span>
                  ) : c.lockedByBank ? (
                    <span className="text-[10px] text-amber-300 font-semibold">Khóa bởi An ninh 7Bank</span>
                  ) : (
                    <div className="flex items-center">
                      <button
                        disabled={isActionLoading}
                        onClick={() => handleToggleCardLock(c)}
                        className="text-[11px] font-medium text-brand-secondary hover:underline flex items-center gap-1 disabled:opacity-50"
                      >
                        {c.status === 'ACTIVE' ? (
                          <><Lock className="w-3 h-3" /> Khóa thẻ</>
                        ) : (
                          <><Unlock className="w-3 h-3" /> Mở khóa</>
                        )}
                      </button>
                      <button
                        disabled={isActionLoading}
                        onClick={() => handleReportLostCard(c)}
                        className="text-[10px] font-medium text-red-400 hover:underline ml-2 disabled:opacity-50"
                      >
                        Báo mất
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Savings & Loans Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <PiggyBank className="w-4 h-4 text-brand-secondary" /> Sổ tiết kiệm trực tuyến ({savings.length})
            </h3>
            <button onClick={() => setIsSavingsOpen(true)} className="text-xs text-brand-secondary hover:underline">
              + Mở sổ mới
            </button>
          </div>
          {savings.length === 0 ? (
            <div className="text-xs text-brand-light/40 py-4 text-center">Chưa có sổ tiết kiệm nào.</div>
          ) : (
            <div className="space-y-2">
              {savings.map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">
                      {Number(s.principalAmount).toLocaleString('vi-VN')} ₫ ({s.termMonths} tháng • {(Number(s.interestRate) * 100).toFixed(1)}%/năm)
                    </div>
                    <div className="text-[10px] text-brand-light/50 mt-0.5">
                      Đáo hạn: {new Date(s.maturityDate).toLocaleDateString('vi-VN')} • Trạng thái: {s.status}
                    </div>
                  </div>
                  {s.status === 'ACTIVE' && (
                    <button
                      onClick={() => handleSettleSavings(s.id)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] hover:bg-amber-500/25"
                    >
                      Tất toán
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-brand-secondary" /> Hồ sơ Vay vốn ({loans.length})
            </h3>
            <button onClick={() => setIsLoanOpen(true)} className="text-xs text-brand-secondary hover:underline">
              + Đăng ký vay
            </button>
          </div>
          {loans.length === 0 ? (
            <div className="text-xs text-brand-light/40 py-4 text-center">Chưa có hồ sơ vay vốn nào.</div>
          ) : (
            <div className="space-y-2">
              {loans.map((l) => (
                <div key={l.id} className="p-3 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">
                      {l.loanType} — {Number(l.requestedAmount).toLocaleString('vi-VN')} ₫ ({l.termMonths} tháng)
                    </div>
                    <div className="text-[10px] text-brand-light/50 mt-0.5">
                      Lãi suất: {(Number(l.interestRate) * 100).toFixed(1)}%/năm
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold">
                    {l.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Real Transaction History Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-brand-borderSubtle flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-brand-secondary" /> Lịch sử giao dịch gần đây
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-brand-surfaceL2/80 text-brand-light/60 border-b border-brand-borderSubtle uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Mã giao dịch</th>
                <th className="py-3 px-4">Thời gian</th>
                <th className="py-3 px-4">Đối tác / Ngân hàng</th>
                <th className="py-3 px-4">Nội dung</th>
                <th className="py-3 px-4 text-right">Số tiền</th>
                <th className="py-3 px-4 text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-borderSubtle">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-brand-light/40">
                    Chưa có giao dịch phát sinh nào trên tài khoản này.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const isIncoming = Boolean(
                    activeAccount &&
                      tx.toAccountNumber === activeAccount.accountNumber &&
                      tx.fromAccountNumber !== activeAccount.accountNumber,
                  );
                  const counterparty = isIncoming ? tx.fromAccountNumber : tx.toAccountNumber;
                  return (
                    <tr key={tx.transactionId} className="hover:bg-brand-surfaceL2/40 transition-colors">
                      <td className="py-3 px-4 font-mono text-[11px] text-brand-secondary">
                        {tx.referenceCode}
                      </td>
                      <td className="py-3 px-4 text-brand-light/60">
                        {new Date(tx.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded mr-1.5 font-medium ${
                            isIncoming
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-brand-surfaceL2 text-brand-light/60'
                          }`}
                        >
                          {isIncoming ? 'Nhận từ' : 'Chuyển tới'}
                        </span>
                        <span className="font-semibold text-white">{counterparty}</span>
                        <span className="text-[10px] text-brand-light/50 ml-1.5 font-mono">({tx.toBankCode})</span>
                      </td>
                      <td className="py-3 px-4 text-brand-light/70">{tx.description}</td>
                      <td
                        className={`py-3 px-4 text-right font-bold ${
                          isIncoming ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {isIncoming ? '+' : '-'}
                        {Number(tx.amount).toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-medium">
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Support Tickets Section */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Ticket className="w-4 h-4 text-brand-secondary" /> Ticket hỗ trợ của tôi ({tickets.length})
          </h3>
          <button
            onClick={loadBankingData}
            className="text-xs text-brand-secondary hover:underline flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Làm mới
          </button>
        </div>

        {tickets.length === 0 ? (
          <div className="text-xs text-brand-light/40 py-4 text-center">
            Quý khách chưa có ticket hỗ trợ nào. Nếu cần hỗ trợ khẩn cấp hoặc tra soát, hãy nhắn tin với Trợ lý AI 7Bank ở góc phải bên dưới.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {tickets.map((t) => (
              <div
                key={t.id}
                className="p-3.5 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-white">{t.ticketCode}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        t.priority === 'P1'
                          ? 'bg-red-500/20 text-red-300'
                          : t.priority === 'P2'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-brand-secondary/20 text-brand-secondary'
                      }`}
                    >
                      {t.priority}
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-surfaceL1 border border-brand-borderMauve/30 text-brand-light/80 font-medium">
                    {t.status}
                  </span>
                </div>

                <div className="text-[11px] text-brand-light/70">
                  Đội xử lý: <span className="text-white font-medium">{t.assignedTeamLabel || t.assignedTeam}</span>
                </div>

                {t.slaResolveDeadline && (
                  <div className="text-[10px] text-brand-light/50 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Hạn SLA: {new Date(t.slaResolveDeadline).toLocaleString('vi-VN')}
                  </div>
                )}

                {t.finalReply && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200 leading-relaxed">
                    <span className="font-semibold">Phản hồi chính thức: </span>
                    {t.finalReply}
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    onClick={() => {
                      setChatConvId(t.conversationId);
                      setChatOpenSignal((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-secondary/15 text-brand-secondary border border-brand-secondary/30 hover:bg-brand-secondary/25 text-[11px] font-medium"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Mở hội thoại
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transfer Modal */}
      {isTransferOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 relative">
            <button onClick={() => setIsTransferOpen(false)} className="absolute top-4 right-4 text-brand-light/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <Send className="w-4 h-4 text-brand-secondary" /> Chuyển tiền 24/7 (Nội bộ & Napas)
            </h3>
            <p className="text-xs text-brand-light/60 mb-4">
              Tài khoản trích tiền: <strong className="text-white">{activeAccount?.accountNumber}</strong> (Khả dụng: {Number(activeAccount?.balance).toLocaleString('vi-VN')} ₫)
            </p>

            {transferError && (
              <div className="mb-4 p-3 rounded-xl bg-financial-error/15 border border-financial-error/30 text-financial-error text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{transferError}</span>
              </div>
            )}

            <form onSubmit={handleTransfer} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Ngân hàng thụ hưởng</label>
                <select
                  value={transferForm.toBankCode}
                  onChange={(e) => setTransferForm({ ...transferForm, toBankCode: e.target.value })}
                  className="glass-input w-full px-3 py-2 rounded-xl"
                >
                  <option value="7BANK">7Bank (Nội bộ - Miễn phí)</option>
                  <option value="VCB">Vietcombank</option>
                  <option value="TCB">Techcombank</option>
                  <option value="MB">MBBank</option>
                  <option value="ACB">ACB</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Số tài khoản nhận tiền</label>
                <input
                  type="text"
                  value={transferForm.toAccountNumber}
                  onChange={(e) => setTransferForm({ ...transferForm, toAccountNumber: e.target.value })}
                  placeholder="Ví dụ: 100000008888"
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Số tiền chuyển (VND)</label>
                <input
                  type="number"
                  min="2000"
                  step="1000"
                  value={transferForm.amount}
                  onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                  placeholder="Tối thiểu 2.000 ₫"
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Lời nhắn</label>
                <input
                  type="text"
                  value={transferForm.description}
                  onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })}
                  placeholder="Chuyen tien"
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setIsTransferOpen(false)} className="btn-secondary px-4 py-2 rounded-xl">
                  Hủy
                </button>
                <button type="submit" disabled={isSubmittingTransfer} className="btn-primary px-5 py-2 rounded-xl">
                  {isSubmittingTransfer ? 'Đang thực hiện...' : 'Xác nhận chuyển'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Savings Modal */}
      {isSavingsOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 relative">
            <button onClick={() => setIsSavingsOpen(false)} className="absolute top-4 right-4 text-brand-light/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <PiggyBank className="w-4 h-4 text-brand-secondary" /> Mở Sổ Tiết Kiệm Trực Tuyến
            </h3>
            <p className="text-xs text-brand-light/60 mb-4">
              Sinh lời an toàn với lãi suất ưu đãi lên tới 7.2%/năm
            </p>

            {savingsError && (
              <div className="mb-4 p-3 rounded-xl bg-financial-error/15 border border-financial-error/30 text-financial-error text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{savingsError}</span>
              </div>
            )}

            <form onSubmit={handleOpenSavings} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Số tiền gửi (VND)</label>
                <input
                  type="number"
                  min="1000000"
                  step="500000"
                  value={savingsForm.principalAmount}
                  onChange={(e) => setSavingsForm({ ...savingsForm, principalAmount: e.target.value })}
                  placeholder="Tối thiểu 1.000.000 ₫"
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Kỳ hạn gửi tiết kiệm</label>
                <select
                  value={savingsForm.termMonths}
                  onChange={(e) => setSavingsForm({ ...savingsForm, termMonths: parseInt(e.target.value) })}
                  className="glass-input w-full px-3 py-2 rounded-xl"
                >
                  <option value={1}>1 Tháng — 4.5%/năm</option>
                  <option value={3}>3 Tháng — 5.0%/năm</option>
                  <option value={6}>6 Tháng — 6.0%/năm</option>
                  <option value={12}>12 Tháng — 6.8%/năm</option>
                  <option value={24}>24 Tháng — 7.2%/năm</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setIsSavingsOpen(false)} className="btn-secondary px-4 py-2 rounded-xl">
                  Hủy
                </button>
                <button type="submit" disabled={isSubmittingSavings} className="btn-primary px-5 py-2 rounded-xl">
                  {isSubmittingSavings ? 'Đang mở sổ...' : 'Mở sổ tiết kiệm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Card Issue Modal */}
      {isIssueCardOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 relative">
            <button onClick={() => setIsIssueCardOpen(false)} className="absolute top-4 right-4 text-brand-light/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-brand-secondary" /> Phát hành Thẻ 7Bank mới
            </h3>
            <p className="text-xs text-brand-light/60 mb-4">
              Thẻ ảo sẽ được liên kết với tài khoản thanh toán của bạn
            </p>

            {cardError && (
              <div className="mb-4 p-3 rounded-xl bg-financial-error/15 border border-financial-error/30 text-financial-error text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{cardError}</span>
              </div>
            )}

            <form onSubmit={handleIssueCard} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Loại thẻ</label>
                <select
                  value={cardForm.cardType}
                  onChange={(e) => setCardForm({ ...cardForm, cardType: e.target.value })}
                  className="glass-input w-full px-3 py-2 rounded-xl"
                >
                  <option value="DEBIT">Thẻ ghi nợ (Debit Card)</option>
                  <option value="CREDIT">Thẻ tín dụng (Credit Card)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-brand-light/80 mb-1">Mã PIN thẻ (6 chữ số)</label>
                <input
                  type="password"
                  maxLength={6}
                  value={cardForm.pin}
                  onChange={(e) => setCardForm({ ...cardForm, pin: e.target.value })}
                  placeholder="123456"
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl font-mono tracking-widest"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isVirtual"
                  checked={cardForm.isVirtual}
                  onChange={(e) => setCardForm({ ...cardForm, isVirtual: e.target.checked })}
                  className="rounded border-brand-borderMauve"
                />
                <label htmlFor="isVirtual" className="text-xs text-brand-light/80">
                  Phát hành dạng Thẻ ảo kích hoạt tức thì (Virtual Card)
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setIsIssueCardOpen(false)} className="btn-secondary px-4 py-2 rounded-xl">
                  Hủy
                </button>
                <button type="submit" disabled={isSubmittingCard} className="btn-primary px-5 py-2 rounded-xl">
                  {isSubmittingCard ? 'Đang phát hành...' : 'Phát hành thẻ ngay'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deposit Modal */}
      {isDepositOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 relative">
            <button onClick={() => setIsDepositOpen(false)} className="absolute top-4 right-4 text-brand-light/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-400" /> Nạp tiền vào tài khoản
            </h3>
            <p className="text-xs text-brand-light/60 mb-4">
              Tài khoản nhận: <strong className="text-white">{activeAccount?.accountNumber}</strong> (Hiện có:{' '}
              {Number(activeAccount?.balance).toLocaleString('vi-VN')} ₫)
            </p>

            {depositError && (
              <div className="mb-4 p-3 rounded-xl bg-financial-error/15 border border-financial-error/30 text-financial-error text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{depositError}</span>
              </div>
            )}

            <form onSubmit={handleDeposit} className="space-y-4 text-xs">
              <div>
                <label className="block text-brand-light/70 mb-1.5">Chọn nhanh mệnh giá</label>
                <div className="grid grid-cols-3 gap-2">
                  {[500000, 2000000, 5000000, 10000000, 20000000, 50000000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDepositAmount(String(val))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold transition-colors ${
                        Number(depositAmount) === val
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-brand-surfaceL2/70 border-brand-borderMauve/20 text-brand-light hover:text-white'
                      }`}
                    >
                      {val.toLocaleString('vi-VN')} ₫
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-brand-light/70 mb-1">Số tiền nạp (tối thiểu 10.000 ₫)</label>
                <input
                  type="number"
                  min={10000}
                  max={500000000}
                  step={10000}
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl font-bold"
                />
              </div>

              <div>
                <label className="block text-brand-light/70 mb-1">Ghi chú (tuỳ chọn)</label>
                <input
                  type="text"
                  value={depositNote}
                  onChange={(e) => setDepositNote(e.target.value)}
                  placeholder="Nạp tiền thử nghiệm"
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setIsDepositOpen(false)} className="btn-secondary px-4 py-2 rounded-xl">
                  Hủy
                </button>
                <button type="submit" disabled={isSubmittingDeposit} className="btn-primary px-5 py-2 rounded-xl">
                  {isSubmittingDeposit ? 'Đang nạp...' : 'Xác nhận nạp tiền'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Apply Loan Modal */}
      {isLoanOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 relative">
            <button onClick={() => setIsLoanOpen(false)} className="absolute top-4 right-4 text-brand-light/60 hover:text-white">
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-brand-secondary" /> Đăng ký Khoản vay 7Bank
            </h3>
            {loanError && (
              <div className="mb-4 p-3 rounded-xl bg-financial-error/15 border border-financial-error/30 text-financial-error text-xs">
                {loanError}
              </div>
            )}
            <form onSubmit={handleApplyLoan} className="space-y-4 text-xs">
              <div>
                <label className="block text-brand-light/70 mb-1">Loại khoản vay</label>
                <select
                  value={loanForm.loanType}
                  onChange={(e) => setLoanForm({ ...loanForm, loanType: e.target.value as 'CONSUMER' | 'AUTO' | 'MORTGAGE' | 'UNSECURED' })}
                  className="glass-input w-full px-3 py-2 rounded-xl bg-brand-surfaceL1"
                >
                  <option value="CONSUMER">Vay tiêu dùng (12.0%/năm)</option>
                  <option value="AUTO">Vay mua ô tô (8.5%/năm)</option>
                  <option value="MORTGAGE">Vay thế chấp (7.5%/năm)</option>
                  <option value="UNSECURED">Vay tín chấp (15.0%/năm)</option>
                </select>
              </div>
              <div>
                <label className="block text-brand-light/70 mb-1">Số tiền đề nghị vay (tối thiểu 5.000.000 ₫)</label>
                <input
                  type="number"
                  min={5000000}
                  step={1000000}
                  value={loanForm.requestedAmount}
                  onChange={(e) => setLoanForm({ ...loanForm, requestedAmount: e.target.value })}
                  required
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-brand-light/70 mb-1">Kỳ hạn (tháng)</label>
                  <input
                    type="number"
                    min={3}
                    max={360}
                    value={loanForm.termMonths}
                    onChange={(e) => setLoanForm({ ...loanForm, termMonths: Number(e.target.value) })}
                    required
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-brand-light/70 mb-1">Thu nhập / tháng (₫)</label>
                  <input
                    type="number"
                    min={5000000}
                    step={500000}
                    value={loanForm.monthlyIncome}
                    onChange={(e) => setLoanForm({ ...loanForm, monthlyIncome: e.target.value })}
                    required
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setIsLoanOpen(false)} className="btn-secondary px-4 py-2 rounded-xl">
                  Hủy
                </button>
                <button type="submit" disabled={isSubmittingLoan} className="btn-primary px-5 py-2 rounded-xl">
                  {isSubmittingLoan ? 'Đang gửi...' : 'Gửi hồ sơ vay'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Chatbot Widget for Customer */}
      <ChatbotWidget externalConversationId={chatConvId} openSignal={chatOpenSignal} />
    </div>
  );
};
