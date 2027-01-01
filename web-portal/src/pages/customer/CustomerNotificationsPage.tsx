import React, { useState, useEffect, useCallback } from 'react';
import { bankingApi } from '../../api/bankingApi';
import { AccountNotificationResponse } from '../../types/banking';
import {
  Bell,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCheck,
  RefreshCw,
} from 'lucide-react';

type FilterTab = 'ALL' | 'UNREAD' | 'IN' | 'OUT';

export const CustomerNotificationsPage: React.FC = () => {
  const [notifications, setNotifications] = useState<AccountNotificationResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('ALL');

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await bankingApi.getNotifications();
      setNotifications(res.data || []);
    } catch (err) {
      console.error('Failed to load notifications', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const onRefresh = () => void loadNotifications();
    window.addEventListener('vinatrust:refresh-notifications', onRefresh);
    return () => window.removeEventListener('vinatrust:refresh-notifications', onRefresh);
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await bankingApi.markNotificationRead(id);
      window.dispatchEvent(new Event('vinatrust:refresh-notifications'));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await bankingApi.markAllNotificationsRead();
      window.dispatchEvent(new Event('vinatrust:refresh-notifications'));
    } catch {
      // ignore
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.read;
    if (filter === 'IN') return n.direction === 'IN';
    if (filter === 'OUT') return n.direction !== 'IN';
    return true;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brand-secondary/20 border border-brand-secondary/30 flex items-center justify-center">
            <Bell className="w-5 h-5 text-brand-secondary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">Thông báo biến động số dư</h2>
              {unreadCount > 0 && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-semibold">
                  {unreadCount} chưa đọc
                </span>
              )}
            </div>
            <p className="text-xs text-brand-light/60 mt-0.5">
              Theo dõi tức thời các giao dịch chuyển tiền, nhận tiền cộng vào tài khoản và biến động tiết kiệm.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Đọc tất cả
            </button>
          )}
          <button
            onClick={() => void loadNotifications()}
            disabled={isLoading}
            className="px-3 py-2 rounded-xl bg-brand-surfaceL2 hover:bg-brand-surfaceL2/80 border border-brand-borderSubtle text-brand-light/80 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'ALL', label: `Tất cả (${notifications.length})` },
            { key: 'UNREAD', label: `Chưa đọc (${unreadCount})` },
            { key: 'IN', label: 'Tiền vào (+)' },
            { key: 'OUT', label: 'Tiền ra (-)' },
          ] as { key: FilterTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              filter === tab.key
                ? 'bg-brand-secondary/20 text-white border-brand-secondary/50'
                : 'bg-brand-surfaceL1/60 text-brand-light/60 border-brand-borderSubtle hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="glass-card rounded-2xl p-10 text-center space-y-2">
            <Bell className="w-10 h-10 text-brand-light/25 mx-auto" />
            <p className="text-sm font-semibold text-white">Không có thông báo nào</p>
            <p className="text-xs text-brand-light/50">
              Khi có giao dịch chuyển tiền hoặc nhận tiền, thông báo biến động số dư sẽ xuất hiện tại đây.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const isIncoming = item.direction === 'IN';
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!item.read) void handleMarkRead(item.id);
                }}
                className={`glass-card rounded-2xl p-4 flex items-start gap-4 transition-all ${
                  !item.read
                    ? 'border-brand-secondary/45 bg-brand-secondary/10 cursor-pointer hover:bg-brand-secondary/15'
                    : 'opacity-85'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isIncoming
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-red-500/15 text-red-400'
                  }`}
                >
                  {isIncoming ? (
                    <ArrowDownLeft className="w-5 h-5" />
                  ) : (
                    <ArrowUpRight className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
                      {!item.read && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      )}
                    </div>
                    <span
                      className={`text-sm font-bold shrink-0 ${
                        isIncoming ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {isIncoming ? '+' : '-'}
                      {Number(item.amount).toLocaleString('vi-VN')} ₫
                    </span>
                  </div>

                  <p className="text-xs text-brand-light/80 leading-relaxed">{item.message}</p>

                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-brand-light/50">
                    <span>{new Date(item.createdAt).toLocaleString('vi-VN')}</span>
                    {item.referenceCode && (
                      <span className="font-mono text-brand-secondary">
                        Mã GD: {item.referenceCode}
                      </span>
                    )}
                    <span>
                      Số dư sau GD: {Number(item.balanceAfter).toLocaleString('vi-VN')} ₫
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

