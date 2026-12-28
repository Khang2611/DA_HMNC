import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { supportApi } from '../../api/supportApi';
import { TicketDetailDto, TicketSummaryDto } from '../../types/support';
import {
  CheckSquare,
  ShieldAlert,
  Building,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react';
import axios from 'axios';

export const LeadApprovalsPage: React.FC = () => {
  const { user } = useAuth();
  const [pendingTickets, setPendingTickets] = useState<TicketSummaryDto[]>([]);
  const [allTicketsCount, setAllTicketsCount] = useState({ total: 0, escalated: 0 });
  const [selectedDetail, setSelectedDetail] = useState<TicketDetailDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const loadApprovals = useCallback(async () => {
    setIsLoading(true);
    try {
      const [pendRes, allRes] = await Promise.all([
        supportApi.listTickets(undefined, 'PENDING_APPROVAL'),
        supportApi.listTickets(),
      ]);
      const pend = pendRes.data || [];
      const all = allRes.data || [];
      setPendingTickets(pend);
      setAllTicketsCount({
        total: all.length,
        escalated: all.filter((t) => t.status === 'ESCALATED' || t.slaWarned).length,
      });
    } catch {
      setToast({ text: 'Không tải được hàng đợi phê duyệt P1.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  // Silent 3s polling for pending P1 approvals and selected ticket conversation
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const [pendRes, allRes] = await Promise.all([
          supportApi.listTickets(undefined, 'PENDING_APPROVAL'),
          supportApi.listTickets(),
        ]);
        const pend = pendRes.data || [];
        const all = allRes.data || [];
        setPendingTickets(pend);
        setAllTicketsCount({
          total: all.length,
          escalated: all.filter((t) => t.status === 'ESCALATED' || t.slaWarned).length,
        });
        if (selectedDetail?.ticket?.id) {
          const detRes = await supportApi.getTicketDetail(selectedDetail.ticket.id);
          setSelectedDetail(detRes.data);
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedDetail?.ticket?.id]);

  const handleSelect = async (ticketId: string) => {
    try {
      const res = await supportApi.getTicketDetail(ticketId);
      setSelectedDetail(res.data);
    } catch {
      setToast({ text: 'Không tải được chi tiết hồ sơ trình duyệt.', type: 'error' });
    }
  };

  const handleApprove = async (ticketId: string) => {
    if (isSubmittingDecision) return;
    setIsSubmittingDecision(true);
    try {
      await supportApi.approveP1Ticket(ticketId, 'Trưởng nhóm phê duyệt P1');
      setToast({ text: 'Đã phê duyệt ca P1 thành công!', type: 'success' });
      setSelectedDetail(null);
      loadApprovals();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message || 'Phê duyệt thất bại.' : 'Phê duyệt thất bại.';
      setToast({ text: msg, type: 'error' });
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleReject = async (ticketId: string) => {
    if (isSubmittingDecision) return;
    if (!rejectReason.trim()) {
      setToast({ text: 'Vui lòng nhập lý do từ chối.', type: 'error' });
      return;
    }
    setIsSubmittingDecision(true);
    try {
      await supportApi.rejectP1Ticket(ticketId, rejectReason.trim(), 'Trả lại Agent sửa');
      setToast({ text: 'Đã từ chối và trả ca P1 về chuyên viên chỉnh sửa.', type: 'success' });
      setRejectReason('');
      setSelectedDetail(null);
      loadApprovals();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message || 'Từ chối thất bại.' : 'Từ chối thất bại.';
      setToast({ text: msg, type: 'error' });
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  return (
    <div className="space-y-6">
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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-brand-secondary" /> Bàn duyệt Maker-Checker (Trưởng nhóm)
          </h2>
          <p className="text-xs text-brand-light/60 mt-1 flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5 text-brand-secondary" />
            Giám sát đội ngũ: <strong className="text-white">{user?.assignedTeam || 'Toàn bộ'}</strong>
          </p>
        </div>
        <button
          onClick={loadApprovals}
          className="px-3 py-2 rounded-xl bg-brand-surfaceL2 border border-brand-borderMauve/30 text-xs text-brand-light hover:text-white flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Làm mới
        </button>
      </div>

      {/* Live SLA Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-brand-light/60 mb-1">Ca P1 cần phê duyệt</div>
          <div className="text-2xl font-bold text-white flex items-center gap-2">
            {pendingTickets.length}
            <span className="text-xs text-amber-300 font-normal">
              {pendingTickets.length === 0 ? 'Đã xử lý hết' : 'Đang chờ duyệt'}
            </span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-brand-light/60 mb-1">Tổng Ticket hệ thống</div>
          <div className="text-2xl font-bold text-white">{allTicketsCount.total}</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-brand-light/60 mb-1">Cảnh báo / Escalated</div>
          <div className="text-2xl font-bold text-amber-400">{allTicketsCount.escalated}</div>
        </div>
      </div>

      {pendingTickets.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto mb-4 text-amber-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-white mb-2">Hàng đợi Phê duyệt P1 trống</h3>
          <p className="text-xs text-brand-light/60 leading-relaxed">
            Hiện tại không có yêu cầu khẩn cấp P1 nào ở trạng thái PENDING_APPROVAL cần Trưởng nhóm duyệt.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2.5">
            {pendingTickets.map((t) => (
              <button
                key={t.id}
                onClick={() => handleSelect(t.id)}
                className={`w-full text-left glass-card rounded-2xl p-4 border transition-all ${
                  selectedDetail?.ticket.id === t.id
                    ? 'border-brand-secondary bg-brand-secondary/10'
                    : 'border-brand-borderMauve/20 hover:border-brand-secondary/40'
                }`}
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="font-mono text-xs font-bold text-white">{t.ticketCode}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 font-bold">
                    {t.priority}
                  </span>
                </div>
                <div className="text-xs text-brand-light/80">Intent: {t.intent}</div>
                {t.slaResolveDeadline && (
                  <div className="text-[11px] text-brand-light/50 mt-1.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> SLA: {new Date(t.slaResolveDeadline).toLocaleString('vi-VN')}
                  </div>
                )}
              </button>
            ))}
          </div>

          <div className="lg:col-span-7">
            {!selectedDetail ? (
              <div className="glass-card rounded-2xl p-10 text-center text-xs text-brand-light/50">
                Chọn một ca P1 bên trái để kiểm tra đề xuất và phê duyệt.
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-5 space-y-4">
                <div className="border-b border-brand-borderSubtle pb-3">
                  <h3 className="text-base font-bold text-white font-mono">{selectedDetail.ticket.ticketCode}</h3>
                  <p className="text-xs text-brand-light/60">Đề xuất xử lý từ chuyên viên (Maker)</p>
                </div>

                {selectedDetail.approvals[0] && (
                  <div className="p-3.5 rounded-xl bg-brand-surfaceL2/80 border border-brand-borderMauve/30 space-y-1.5 text-xs">
                    <div className="font-semibold text-brand-secondary">
                      Vòng duyệt #{selectedDetail.approvals[0].approvalRound} — Nội dung đề xuất:
                    </div>
                    <p className="text-white leading-relaxed">{selectedDetail.approvals[0].proposedReply}</p>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-brand-borderSubtle">
                  <input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Nhập lý do nếu từ chối..."
                    className="glass-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      disabled={isSubmittingDecision}
                      onClick={() => handleReject(selectedDetail.ticket.id)}
                      className="px-4 py-2 rounded-xl bg-red-500/15 text-red-300 border border-red-500/30 text-xs font-medium hover:bg-red-500/25 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Từ chối trả về
                    </button>
                    <button
                      disabled={isSubmittingDecision}
                      onClick={() => handleApprove(selectedDetail.ticket.id)}
                      className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {isSubmittingDecision ? 'Đang xử lý...' : 'Phê duyệt & Gửi khách'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
