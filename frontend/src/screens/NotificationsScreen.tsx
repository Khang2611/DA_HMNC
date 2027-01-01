import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCheck,
} from 'lucide-react-native';

import { AccountNotificationItem } from '../services/bankingService';
import { Palette, Typography, Spacing, Radius } from '../theme/tokens';
import { GlassView } from '../components/GlassView';
import { ScreenHeader } from '../components/ScreenHeader';

export interface NotificationsScreenProps {
  notifications: AccountNotificationItem[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClose: () => void;
}

function formatNotifTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${min} · ${dd}/${mm}/${d.getFullYear()}`;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <View style={[styles.root, { backgroundColor: Palette.bg }]}>
      <StatusBar style="light" />

      <ScreenHeader
        title="Thông báo biến động"
        onBack={onClose}
        rightElement={
          unreadCount > 0 ? (
            <Pressable
              onPress={onMarkAllRead}
              style={({ pressed }) => [styles.readAllBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Đánh dấu tất cả đã đọc"
              hitSlop={8}
            >
              <CheckCheck size={18} color={Palette.light} strokeWidth={1.75} />
            </Pressable>
          ) : undefined
        }
      />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <GlassView variant="subtle" borderRadius={Radius.lg} style={styles.emptyCard}>
              <Bell size={38} color={Palette.gray600} strokeWidth={1.5} />
              <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
              <Text style={styles.emptyDesc}>
                Thông báo biến động số dư khi chuyển tiền, nhận tiền, nạp tiền hoặc gửi tiết kiệm sẽ hiển thị tại đây.
              </Text>
            </GlassView>
          </View>
        }
        renderItem={({ item }) => {
          const isIncoming = item.direction === 'IN';
          return (
            <Pressable
              onPress={() => {
                if (!item.read) onMarkRead(item.id);
              }}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <GlassView
                variant="card"
                borderRadius={Radius.lg}
                luminousBorder={!item.read}
                style={[styles.card, !item.read && styles.cardUnread]}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: isIncoming
                        ? 'rgba(50, 215, 75, 0.14)'
                        : 'rgba(193, 160, 172, 0.14)',
                    },
                  ]}
                >
                  {isIncoming ? (
                    <ArrowDownLeft size={18} color={Palette.incomeGreen} strokeWidth={2} />
                  ) : (
                    <ArrowUpRight size={18} color={Palette.secondary} strokeWidth={2} />
                  )}
                </View>

                <View style={styles.content}>
                  <View style={styles.titleRow}>
                    <Text
                      style={[
                        styles.title,
                        isIncoming ? styles.titleIn : styles.titleOut,
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    {!item.read && <View style={styles.unreadDot} />}
                  </View>

                  <Text style={styles.message}>{item.message}</Text>

                  <View style={styles.metaRow}>
                    <Text style={styles.time}>{formatNotifTime(item.createdAt)}</Text>
                    {item.referenceCode ? (
                      <Text style={styles.refCode}>Mã: {item.referenceCode}</Text>
                    ) : null}
                  </View>
                </View>
              </GlassView>
            </Pressable>
          );
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  readAllBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.pill,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardUnread: {
    backgroundColor: 'rgba(128, 108, 121, 0.16)',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  content: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: 4,
  },
  title: {
    flex: 1,
    fontSize: Typography.fontSize.subheadline,
    fontWeight: Typography.fontWeight.semibold,
  },
  titleIn: { color: Palette.incomeGreen },
  titleOut: { color: Palette.white },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF453A',
  },
  message: {
    fontSize: Typography.fontSize.footnote,
    color: Palette.light,
    lineHeight: 19,
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  time: {
    fontSize: Typography.fontSize.caption2,
    color: Palette.secondary,
  },
  refCode: {
    fontSize: Typography.fontSize.caption2,
    color: Palette.gray400,
  },
  emptyWrap: {
    paddingTop: Spacing.huge,
  },
  emptyCard: {
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyTitle: {
    fontSize: Typography.fontSize.headline,
    fontWeight: Typography.fontWeight.semibold,
    color: Palette.white,
    marginTop: Spacing.xs,
  },
  emptyDesc: {
    fontSize: Typography.fontSize.footnote,
    color: Palette.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  pressed: { opacity: 0.8 },
});

