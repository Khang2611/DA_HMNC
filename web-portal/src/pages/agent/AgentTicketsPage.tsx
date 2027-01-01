import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { supportApi } from '../../api/supportApi';
import {
  CustomerBankingSnapshotDto,
  SupportTeam,
  TicketDetailDto,
  TicketSummaryDto,
} from '../../types/support';
import {
  Headphones,
  Building,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Send,
  Lock,
  Unlock,
  CreditCard,
  Wallet,
  Sparkles,
  UserCheck,
  MessageSquare,
} from 'lucide-react';
import axios from 'axios';

const TEAM_LABELS: Record<SupportTeam, string> = {
  EMERGENCY_FRAUD: 'Khẩn cấp & Gian lận',
  TRANSFER_DISPUTE_247: 'Tra soát 24/7',
  CARD_POS: 'Thẻ & POS',
  PAYMENT_ACCOUNT: 'Tài khoản TT',
  DIGITAL_BANKING_TECH: 'NH Số & Kỹ thuật',
  GENERAL_ADVISORY_OOD: 'Tư vấn chung',
};

export const AgentTicketsPage: React.FC = () => {
  const { user } = useAuth();
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'P1' | 'P2' | 'P3' | 'P4'>('ALL');
  const [teamFilter, setTeamFilter] = useState<'ALL' | SupportTeam>('ALL');
  const [tickets, setTickets] = useState<TicketSummaryDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetailDto | null>(null);
  const [banking, setBanking] = useState<CustomerBankingSnapshotDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [chatText, setChatText] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await supportApi.listTickets(teamFilter === 'ALL' ? undefined : teamFilter);
      setTickets(res.data || []);
    } catch {
      setToast({ text: 'Không tải được danh sách ticket.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  }, [teamFilter]);

  const loadDetail = useCallback(async (ticketId: string) => {
    try {
      const [detRes, bankRes] = await Promise.all([
        supportApi.getTicketDetail(ticketId),
        supportApi.getCustomerBanking(ticketId).catch(() => ({ data: null })),
      ]);
      setDetail(detRes.data);
      setBanking(bankRes.data);
      if (detRes.data?.handover?.draftReply && !replyText) {
        setReplyText(detRes.data.handover.draftReply);
      }
    } catch {
      setToast({ text: 'Không tải được chi tiết ticket.', type: 'error' });
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  // Silent 3s polling for incoming tickets in queue
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await supportApi.listTickets(teamFilter === 'ALL' ? undefined : teamFilter);
        setTickets(res.data || []);
      } catch {
        // Ignore transient polling errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [teamFilter]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  // Poll selected ticket conversation & status every 3s for real-time customer messages
  useEffect(() => {
    if (!selectedId) return;
    const timer = setInterval(async () => {
      try {
        const detRes = await supportApi.getTicketDetail(selectedId);
        setDetail(detRes.data);
      } catch {
        // Ignore transient polling errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedId]);

  const filteredTickets = tickets.filter((t) =>
    priorityFilter === 'ALL' ? true : t.priority === priorityFilter
  );

  const showError = (err: unknown, fallback: string) => {
    const msg = axios.isAxiosError(err) ? err.response?.data?.message || fallback : fallback;
    setToast({ text: msg, type: 'error' });
  };

  const handleClaim = async (id: string) => {
    if (isSubmittingAction) return;
    setIsSubmittingAction(true);
    try {
      await supportApi.claimTicket(id);
      setToast({ text: 'Đã tiếp nhận xử lý ticket.', type: 'success' });
      await Promise.all([loadTickets(), loadDetail(id)]);
    } catch (err) {
      showError(err, 'Không thể nhận ticket.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleReplyOrSubmit = async () => {
    if (!detail || !replyText.trim() || isSubmittingAction) return;
    const t = detail.ticket;
    setIsSubmittingAction(true);
    try {
      if (t.priority === 'P1') {
        await supportApi.submitForApproval(t.id, replyText.trim(), 'Agent trình duyệt P1');
        setToast({ text: 'Đã trình ca P1 lên Trưởng nhóm phê duyệt (Maker-Checker).', type: 'success' });
      } else {
        await supportApi.replyToTicket(t.id, replyText.trim(), 'Agent phản hồi');
        setToast({ text: 'Đã gửi phản hồi cho khách hàng.', type: 'success' });
      }
      setReplyText('');
      await Promise.all([loadTickets(), loadDetail(t.id)]);
    } catch (err) {
      showError(err, 'Thao tác phản hồi thất bại.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !chatText.trim() || isSubmittingAction) return;
    setIsSubmittingAction(true);
    try {
      await supportApi.sendStaffChat(detail.ticket.id, chatText.trim());
      setChatText('');
      await loadDetail(detail.ticket.id);
    } catch (err) {
      showError(err, 'Không gửi được tin nhắn.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleCloseTicket = async () => {
    if (!detail || isSubmittingAction) return;
    setIsSubmittingAction(true);
    try {
      await supportApi.closeTicket(detail.ticket.id, 'Hoàn tất xử lý trên Portal');
      setToast({ text: 'Đã đóng ticket thành công.', type: 'success' });
      await Promise.all([loadTickets(), loadDetail(detail.ticket.id)]);
    } catch (err) {
      showError(err, 'Không thể đóng ticket.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleBankingAction = async (
    action: () => Promise<unknown>,
    successMsg: string
  ) => {
    if (!detail || isSubmittingAction) return;
    setIsSubmittingAction(true);
    try {
      await action();
      setToast({ text: successMsg, type: 'success' });
      await loadDetail(detail.ticket.id);
    } catch (err) {
      showError(err, 'Thao tác Core Banking thất bại.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center justify-between border ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/15 border-red-500/30 text-red-300'
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} className="underline text-[11px]">
            Đóng
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Headphones className="w-5 h-5 text-brand-secondary" /> Hàng đợi Ticket — Bàn làm việc Chuyên viên
          </h2>
          <p className="text-xs text-brand-light/60 mt-1 flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5 text-brand-secondary" />
            Đội tài khoản: <strong className="text-white">{user?.assignedTeam || 'Tất cả'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value as 'ALL' | SupportTeam)}
            className="glass-input px-3 py-2 rounded-xl text-xs bg-brand-surfaceL1"
          >
            <option value="ALL">Tất cả 6 đội</option>
            {Object.entries(TEAM_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button
            onClick={loadTickets}
            className="px-3 py-2 rounded-xl bg-brand-surfaceL2 border border-brand-borderMauve/30 text-xs text-brand-light hover:text-white flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Làm mới
          </button>
        </div>
      </div>

      {/* Priority Tabs */}
      <div className="flex items-center gap-2 border-b border-brand-borderSubtle pb-2">
        {(['ALL', 'P1', 'P2', 'P3', 'P4'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPriorityFilter(p)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              priorityFilter === p
                ? 'bg-brand-secondary/20 text-white border border-brand-secondary/40'
                : 'text-brand-light/60 hover:text-white'
            }`}
          >
            {p === 'ALL' ? `Tất cả (${tickets.length})` : `Ưu tiên ${p}`}
          </button>
        ))}
      </div>

      {/* Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
          {filteredTickets.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center text-xs text-brand-light/50">
              Không có ticket nào phù hợp bộ lọc.
            </div>
          ) : (
            filteredTickets.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedId(t.id);
                  setReplyText('');
                }}
                className={`w-full text-left glass-card rounded-2xl p-4 transition-all border ${
                  selectedId === t.id
                    ? 'border-brand-secondary bg-brand-secondary/10'
                    : 'border-brand-borderMauve/20 hover:border-brand-secondary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-xs font-bold text-white">{t.ticketCode}</span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        t.priority === 'P1'
                          ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                          : t.priority === 'P2'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                      }`}
                    >
                      {t.priority}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-surfaceL2 text-brand-light/80">
                      {t.status}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-brand-light/80 font-medium">Intent: {t.intent}</div>
                <div className="flex items-center justify-between text-[11px] text-brand-light/50 mt-2">
                  <span>{TEAM_LABELS[t.assignedTeam] || t.assignedTeam}</span>
                  {t.slaResolveDeadline && (
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {new Date(t.slaResolveDeadline).toLocaleString('vi-VN')}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-7">
          {!detail ? (
            <div className="glass-card rounded-2xl p-12 text-center text-xs text-brand-light/50">
              Chọn một ticket bên trái để xem gói bàn giao AI, thông tin ngân hàng và xử lý.
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-5 space-y-5">
              {/* Ticket Header & Claim */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-borderSubtle pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white font-mono">{detail.ticket.ticketCode}</h3>
                    <span className="text-xs px-2 py-0.5 rounded bg-brand-surfaceL2 text-brand-secondary font-semibold">
                      {detail.ticket.priority}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-brand-surfaceL2 text-white">
                      {detail.ticket.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-brand-light/60 mt-1">
                    Đội: {TEAM_LABELS[detail.ticket.assignedTeam] || detail.ticket.assignedTeam} • Intent:{' '}
                    {detail.ticket.intent}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {['NEW', 'ASSIGNED', 'REOPENED', 'SLA_WARNING', 'ESCALATED'].includes(detail.ticket.status) &&
                    !detail.ticket.assignedAgentId && (
                      <button
                        onClick={() => handleClaim(detail.ticket.id)}
                        disabled={isSubmittingAction}
                        className="px-3 py-1.5 rounded-xl bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-medium hover:bg-blue-500/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                      >
                        <UserCheck className="w-3.5 h-3.5" /> {isSubmittingAction ? 'Đang xử lý...' : 'Nhận ca'}
                      </button>
                    )}
                  {detail.ticket.assignedAgentId && (
                    <span className="px-2.5 py-1 rounded-xl bg-blue-500/10 text-blue-300 border border-blue-500/20 text-[11px] font-medium flex items-center gap-1">
                      <UserCheck className="w-3 h-3" /> Đã nhận ca
                    </span>
                  )}
                  {!['CLOSED', 'LABELED_S8', 'PENDING_APPROVAL'].includes(detail.ticket.status) && (
                    <button
                      onClick={handleCloseTicket}
                      disabled={isSubmittingAction}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-medium hover:bg-emerald-500/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đóng ticket
                    </button>
                  )}
                </div>
              </div>

              {/* AI Handover */}
              {detail.handover && (
                <div className="p-3.5 rounded-xl bg-brand-surfaceL2/80 border border-brand-borderMauve/25 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-brand-secondary" /> Gói bàn giao AI (S5)
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyText(detail.handover?.draftReply || '')}
                      className="text-[11px] text-brand-secondary hover:underline"
                    >
                      Dùng bản nháp AI
                    </button>
                  </div>
                  {detail.handover.safetyNote && (
                    <div className="text-[11px] text-amber-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {detail.handover.safetyNote}
                    </div>
                  )}
                  <p className="text-[11px] text-brand-light/70">{detail.handover.draftReply}</p>
                </div>
              )}

              {/* Customer Banking Snapshot */}
              {banking && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-brand-secondary" /> Tài khoản & Thẻ khách hàng (Core Banking)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {banking.accounts.map((acc) => (
                      <div key={acc.accountId} className="p-3 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle space-y-2">
                        <div className="flex justify-between">
                          <span className="font-mono font-semibold text-white">{acc.accountNumber}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-surfaceL1 text-brand-light/80">
                            {acc.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-brand-light/70">
                          Số dư: {Number(acc.balance).toLocaleString('vi-VN')} {acc.currency}
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            disabled={isSubmittingAction || acc.status !== 'ACTIVE'}
                            onClick={() =>
                              handleBankingAction(
                                () => supportApi.freezeAccount(detail.ticket.id, acc.accountId, 'Agent khóa tài khoản theo ticket'),
                                `Đã khóa tài khoản ${acc.accountNumber}`
                              )
                            }
                            className="text-[10px] px-2 py-1 rounded bg-red-500/15 text-red-300 border border-red-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Khóa tài khoản
                          </button>
                          <button
                            disabled={isSubmittingAction || acc.status === 'ACTIVE'}
                            onClick={() =>
                              handleBankingAction(
                                () => supportApi.unfreezeAccount(detail.ticket.id, acc.accountId, 'Agent mở khóa tài khoản'),
                                `Đã mở khóa tài khoản ${acc.accountNumber}`
                              )
                            }
                            className="text-[10px] px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Mở khóa tài khoản
                          </button>
                        </div>
                      </div>
                    ))}
                    {banking.cards.map((card) => (
                      <div key={card.cardId} className="p-3 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="font-mono text-white flex items-center gap-1">
                            <CreditCard className="w-3.5 h-3.5 text-brand-secondary" /> {card.cardNumberMasked}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-surfaceL1 text-brand-light/80">
                            {card.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            disabled={isSubmittingAction || card.status !== 'ACTIVE'}
                            onClick={() =>
                              handleBankingAction(
                                () => supportApi.lockCustomerCard(detail.ticket.id, card.cardId, 'Tạm khóa theo ticket'),
                                `Đã tạm khóa thẻ **** ${card.cardLast4}`
                              )
                            }
                            className="text-[10px] px-2 py-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                          >
                            <Lock className="w-2.5 h-2.5" /> Khóa
                          </button>
                          <button
                            disabled={isSubmittingAction || card.status !== 'LOCKED'}
                            onClick={() =>
                              handleBankingAction(
                                () => supportApi.unlockCustomerCard(detail.ticket.id, card.cardId, 'Mở khóa theo ticket'),
                                `Đã mở khóa thẻ **** ${card.cardLast4}`
                              )
                            }
                            className="text-[10px] px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                          >
                            <Unlock className="w-2.5 h-2.5" /> Mở
                          </button>
                          <button
                            disabled={isSubmittingAction || card.status === 'LOST' || card.status === 'CLOSED'}
                            onClick={() =>
                              handleBankingAction(
                                () => supportApi.permanentlyLockCard(detail.ticket.id, card.cardId, 'Khóa vĩnh viễn mất thẻ'),
                                `Đã khóa vĩnh viễn thẻ **** ${card.cardLast4}`
                              )
                            }
                            className="text-[10px] px-2 py-1 rounded bg-red-500/15 text-red-300 border border-red-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Khóa vĩnh viễn
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Masked Conversation */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-brand-secondary" /> Hội thoại (Zero-PII)
                </h4>
                <div className="max-h-40 overflow-y-auto space-y-2 p-3 rounded-xl bg-brand-surfaceL1/60 border border-brand-borderSubtle text-xs">
                  {detail.messages.map((m) => (
                    <div key={m.id} className="space-y-0.5">
                      <span className="text-[10px] font-bold text-brand-secondary">{m.actorRole}:</span>{' '}
                      <span className="text-brand-light/85">{m.maskedContent}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Nhắn tin trao đổi thêm với khách hàng..."
                    className="glass-input flex-1 px-3 py-1.5 rounded-xl text-xs"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-brand-surfaceL2 text-xs text-white border border-brand-borderMauve/30">
                    Gửi chat
                  </button>
                </form>
              </div>

              {/* Official Reply / Submit Approval */}
              {['PENDING_APPROVAL', 'AGENT_ANSWERED', 'CLOSED', 'LABELED_S8', 'ASSIGNED'].includes(detail.ticket.status) ? (
                <div className="p-3 rounded-xl bg-brand-surfaceL2/70 border border-brand-borderSubtle text-xs text-brand-light/70">
                  {detail.ticket.status === 'PENDING_APPROVAL'
                    ? 'Ca P1 này đã được trình Trưởng nhóm phê duyệt (PENDING_APPROVAL). Vui lòng chờ kết quả từ Trưởng nhóm.'
                    : detail.ticket.status === 'AGENT_ANSWERED'
                    ? 'Ticket đã được phê duyệt và gửi phản hồi chính thức (AGENT_ANSWERED). Bạn có thể bấm "Đóng ticket" hoặc tiếp tục chat ở trên.'
                    : detail.ticket.status === 'ASSIGNED'
                    ? 'Vui lòng bấm "Nhận ca" ở góc trên bên phải trước khi soạn phản hồi hoặc trình duyệt P1.'
                    : `Ticket hiện đang ở trạng thái ${detail.ticket.status}, không cần gửi thêm phản hồi chính thức.`}
                </div>
              ) : (
                <div className="space-y-2 pt-2 border-t border-brand-borderSubtle">
                  <label className="text-xs font-semibold text-white block">
                    {detail.ticket.priority === 'P1'
                      ? 'Đề xuất phản hồi trình Trưởng nhóm phê duyệt (Maker-Checker P1):'
                      : 'Phản hồi chính thức gửi khách hàng:'}
                  </label>
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Nhập nội dung phản hồi..."
                    className="glass-input w-full px-3 py-2 rounded-xl text-xs"
                    disabled={isSubmittingAction}
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={handleReplyOrSubmit}
                      disabled={!replyText.trim() || isSubmittingAction}
                      className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {detail.ticket.priority === 'P1' ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" /> {isSubmittingAction ? 'Đang trình duyệt...' : 'Trình duyệt Maker-Checker P1'}
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" /> {isSubmittingAction ? 'Đang gửi...' : 'Gửi phản hồi chính thức'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
