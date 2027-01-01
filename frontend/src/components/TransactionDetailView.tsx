import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Share,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  CheckCircle2,
  XCircle,
  Share2,
  Info,
  Clock,
  Banknote,
  User,
  Building2,
  Receipt,
  Hash,
} from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';

import { Account, Transaction } from '../types/banking';
import { Palette, Typography, Spacing, Radius } from '../theme/tokens';
import { GlassView } from './GlassView';
import { ScreenHeader } from './ScreenHeader';
import { formatVND, maskAccountNumber } from '../utils/formatters';
import {
  formatDetailDateTime,
  getTransactionTypeLabel,
} from '../utils/transactionHistory';

export interface TransactionDetailViewProps {
  transaction: Transaction;
  accounts: Account[];
  onBack: () => void;
}

export const TransactionDetailView: React.FC<TransactionDetailViewProps> = ({
  transaction,
  accounts,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const [copyFeedback, setCopyFeedback] = useState(false);

  const isPositive = transaction.amount > 0;
  const isFailed = transaction.status === 'failed';
  const sourceAccount = accounts.find((a) => a.id === transaction.accountId);
  const refCode = transaction.referenceCode || transaction.id;

  const handleCopyCode = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(refCode);
    } catch {
      await Share.share({ message: refCode });
    }
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  }, [refCode]);

  const handleShareReceipt = async () => {
    try {
      const typeLabel = getTransactionTypeLabel(transaction.type);
      const formattedTime = formatDetailDateTime(transaction);
      const amountStr = (isPositive ? '+' : '') + formatVND(transaction.amount);

      let details = `7BANK — BIÊN LAI GIAO DỊCH\n`;
      details += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
      details += `Mã giao dịch: ${refCode}\n`;
      details += `Loại giao dịch: ${typeLabel}\n`;
      details += `Số tiền: ${amountStr}\n`;
      if (transaction.fee !== undefined && !isPositive) {
        details += `Phí giao dịch: ${formatVND(transaction.fee)}\n`;
      }
      details += `Thời gian: ${formattedTime}\n`;
      details += `Trạng thái: ${isFailed ? 'Thất bại' : 'Thành công'}\n`;
      if (sourceAccount) {
        details += `Tài khoản nguồn: ${maskAccountNumber(sourceAccount.accountNumber)}\n`;
      }
      if (transaction.recipientName) {
        details += `Người thụ hưởng: ${transaction.recipientName}\n`;
      }
      if (transaction.recipientAccountNumber) {
        details += `Số tài khoản nhận: ${transaction.recipientAccountNumber}\n`;
      }
      if (transaction.recipientBank) {
        details += `Ngân hàng: ${transaction.recipientBank}\n`;
      }
      if (transaction.senderName) {
        details += `Người gửi: ${transaction.senderName}\n`;
      }
      if (transaction.senderAccountNumber && isPositive) {
        details += `Số tài khoản gửi: ${transaction.senderAccountNumber}\n`;
      }
      if (transaction.note) {
        details += `Nội dung: ${transaction.note}\n`;
      }
      details += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
      details += `7bank — Ngân hàng số thông minh`;

      await Share.share({ message: details });
    } catch {
      // User cancelled share
    }
  };

  return (
    <View style={[detailStyles.root, { backgroundColor: Palette.bg }]}>
      <StatusBar style="light" />

      <ScreenHeader title="Chi tiết giao dịch" onBack={onBack} />

      <ScrollView
        style={detailStyles.scroll}
        contentContainerStyle={[
          detailStyles.scrollContent,
          { paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero Amount Card ── */}
        <GlassView
          variant="card"
          borderRadius={Radius.xl}
          luminousBorder
          style={detailStyles.heroCard}
        >
          <View style={detailStyles.heroTint} pointerEvents="none" />

          <View style={detailStyles.typeBadgeRow}>
            <View
              style={[
                detailStyles.typeBadge,
                isPositive ? detailStyles.typeBadgeIn : detailStyles.typeBadgeOut,
              ]}
            >
              {isPositive ? (
                <ArrowDownLeft size={14} color={Palette.incomeGreen} strokeWidth={2.5} />
              ) : (
                <ArrowUpRight size={14} color={Palette.secondary} strokeWidth={2.5} />
              )}
              <Text
                style={[
                  detailStyles.typeBadgeText,
                  { color: isPositive ? Palette.incomeGreen : Palette.secondary },
                ]}
              >
                {isPositive ? 'Tiền vào' : 'Tiền ra'}
              </Text>
            </View>

            <View
              style={[
                detailStyles.statusBadge,
                isFailed && detailStyles.statusBadgeFailed,
              ]}
            >
              {isFailed ? (
                <XCircle size={13} color={Palette.error} strokeWidth={2} />
              ) : (
                <CheckCircle2 size={13} color={Palette.incomeGreen} strokeWidth={2} />
              )}
              <Text
                style={[
                  detailStyles.statusBadgeText,
                  isFailed && detailStyles.statusBadgeTextFailed,
                ]}
              >
                {isFailed ? 'Thất bại' : 'Thành công'}
              </Text>
            </View>
          </View>

          <Text
            style={[
              detailStyles.heroAmount,
              isPositive ? detailStyles.amountPositive : detailStyles.amountNeutral,
            ]}
            numberOfLines={1}
          >
            {isPositive ? `+${formatVND(transaction.amount)}` : formatVND(transaction.amount)}
          </Text>

          <Text style={detailStyles.heroTitle} numberOfLines={2}>
            {transaction.title}
          </Text>
        </GlassView>

        {/* ── Detail Info Card ── */}
        <View style={detailStyles.section}>
          <Text style={detailStyles.sectionTitle}>Thông tin chi tiết</Text>
          <GlassView variant="card" borderRadius={Radius.lg} luminousBorder style={detailStyles.infoCard}>
            {/* Loại giao dịch */}
            <View style={detailStyles.infoRow}>
              <View style={detailStyles.infoIconBox}>
                <Receipt size={16} color={Palette.secondary} strokeWidth={1.75} />
              </View>
              <View style={detailStyles.infoContent}>
                <Text style={detailStyles.infoLabel}>Loại giao dịch</Text>
                <Text style={detailStyles.infoValue}>
                  {getTransactionTypeLabel(transaction.type)}
                </Text>
              </View>
            </View>

            <View style={detailStyles.divider} />

            {/* Thời gian */}
            <View style={detailStyles.infoRow}>
              <View style={detailStyles.infoIconBox}>
                <Clock size={16} color={Palette.secondary} strokeWidth={1.75} />
              </View>
              <View style={detailStyles.infoContent}>
                <Text style={detailStyles.infoLabel}>Thời gian giao dịch</Text>
                <Text style={detailStyles.infoValue}>
                  {formatDetailDateTime(transaction)}
                </Text>
              </View>
            </View>

            <View style={detailStyles.divider} />

            {/* Mã giao dịch */}
            <View style={detailStyles.infoRow}>
              <View style={detailStyles.infoIconBox}>
                <Info size={16} color={Palette.secondary} strokeWidth={1.75} />
              </View>
              <View style={detailStyles.infoContent}>
                <Text style={detailStyles.infoLabel}>Mã giao dịch</Text>
                <Text style={detailStyles.infoValue}>{refCode}</Text>
              </View>
              <Pressable
                onPress={handleCopyCode}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Sao chép mã giao dịch"
              >
                {copyFeedback ? (
                  <CheckCircle2 size={18} color={Palette.incomeGreen} strokeWidth={1.75} />
                ) : (
                  <Copy size={18} color={Palette.secondary} strokeWidth={1.75} />
                )}
              </Pressable>
            </View>

            {copyFeedback && (
              <View style={detailStyles.copyFeedback}>
                <CheckCircle2 size={14} color={Palette.incomeGreen} strokeWidth={1.75} />
                <Text style={detailStyles.copyFeedbackText}>Đã sao chép mã giao dịch</Text>
              </View>
            )}

            {/* Phí giao dịch (hiển thị cho giao dịch tiền ra có thông tin phí) */}
            {transaction.fee !== undefined && !isPositive && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <Banknote size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Phí giao dịch</Text>
                    <Text style={detailStyles.infoValue}>
                      {transaction.fee === 0 ? 'Miễn phí (0 ₫)' : formatVND(transaction.fee)}
                    </Text>
                  </View>
                </View>
              </>
            )}

            {/* Tài khoản nguồn */}
            {sourceAccount && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <Banknote size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Tài khoản nguồn</Text>
                    <Text style={detailStyles.infoValue}>
                      {sourceAccount.accountName} ({maskAccountNumber(sourceAccount.accountNumber)})
                    </Text>
                  </View>
                </View>
              </>
            )}

            {/* Người thụ hưởng */}
            {transaction.recipientName && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <User size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Người thụ hưởng</Text>
                    <Text style={detailStyles.infoValue}>{transaction.recipientName}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Số tài khoản nhận */}
            {transaction.recipientAccountNumber && !isPositive && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <Hash size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Số tài khoản nhận</Text>
                    <Text style={detailStyles.infoValue}>{transaction.recipientAccountNumber}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Ngân hàng thụ hưởng */}
            {transaction.recipientBank && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <Building2 size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Ngân hàng thụ hưởng</Text>
                    <Text style={detailStyles.infoValue}>{transaction.recipientBank}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Người gửi */}
            {transaction.senderName && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <User size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Người gửi</Text>
                    <Text style={detailStyles.infoValue}>{transaction.senderName}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Số tài khoản gửi */}
            {transaction.senderAccountNumber && isPositive && (
              <>
                <View style={detailStyles.divider} />
                <View style={detailStyles.infoRow}>
                  <View style={detailStyles.infoIconBox}>
                    <Hash size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Số tài khoản gửi</Text>
                    <Text style={detailStyles.infoValue}>{transaction.senderAccountNumber}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Nội dung giao dịch */}
            {transaction.note ? (
              <>
                <View style={detailStyles.divider} />
                <View style={[detailStyles.infoRow, { borderBottomWidth: 0 }]}>
                  <View style={detailStyles.infoIconBox}>
                    <Info size={16} color={Palette.secondary} strokeWidth={1.75} />
                  </View>
                  <View style={detailStyles.infoContent}>
                    <Text style={detailStyles.infoLabel}>Nội dung</Text>
                    <Text style={detailStyles.infoValue} numberOfLines={4}>
                      {transaction.note}
                    </Text>
                  </View>
                </View>
              </>
            ) : null}
          </GlassView>
        </View>

        {/* ── Action Buttons ── */}
        <View style={detailStyles.actionsContainer}>
          <Pressable
            onPress={handleShareReceipt}
            style={({ pressed }) => [detailStyles.shareBtn, pressed && detailStyles.btnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Chia sẻ biên lai"
          >
            <GlassView
              variant="card"
              borderRadius={Radius.lg}
              luminousBorder
              style={detailStyles.shareBtnInner}
            >
              <Share2 size={18} color={Palette.white} strokeWidth={1.75} />
              <Text style={detailStyles.shareBtnText}>Chia sẻ biên lai</Text>
            </GlassView>
          </Pressable>

          <Pressable
            onPress={onBack}
            style={({ pressed }) => [detailStyles.secondaryBtn, pressed && detailStyles.btnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
          >
            <Text style={detailStyles.secondaryBtnText}>Quay lại</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
};

const detailStyles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingTop: Spacing.sm },

  heroCard: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  heroTint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(128, 108, 121, 0.12)',
    borderRadius: Radius.xl,
  },
  typeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  typeBadgeIn: {
    borderColor: Palette.incomeGreen,
    backgroundColor: 'rgba(50, 215, 75, 0.1)',
  },
  typeBadgeOut: {
    borderColor: Palette.secondary,
    backgroundColor: 'rgba(193, 160, 172, 0.1)',
  },
  typeBadgeText: {
    fontSize: Typography.fontSize.caption2,
    fontWeight: Typography.fontWeight.semibold,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(50, 215, 75, 0.1)',
    borderWidth: 1,
    borderColor: Palette.incomeGreen,
  },
  statusBadgeFailed: {
    backgroundColor: 'rgba(255, 69, 58, 0.1)',
    borderColor: Palette.error,
  },
  statusBadgeText: {
    fontSize: Typography.fontSize.caption2,
    fontWeight: Typography.fontWeight.medium,
    color: Palette.incomeGreen,
  },
  statusBadgeTextFailed: {
    color: Palette.error,
  },
  heroAmount: {
    fontSize: Typography.fontSize.largeTitle,
    fontWeight: Typography.fontWeight.bold,
    letterSpacing: Typography.letterSpacing.tighter,
    marginBottom: Spacing.xs,
  },
  amountPositive: {
    color: Palette.incomeGreen,
  },
  amountNeutral: {
    color: Palette.white,
  },
  heroTitle: {
    fontSize: Typography.fontSize.subheadline,
    color: Palette.secondary,
    textAlign: 'center',
  },

  section: {
    marginTop: Spacing.xl,
    marginHorizontal: Spacing.lg,
  },
  sectionTitle: {
    fontSize: Typography.fontSize.title3,
    fontWeight: Typography.fontWeight.semibold,
    color: Palette.white,
    letterSpacing: Typography.letterSpacing.tight,
    marginBottom: Spacing.md,
  },
  infoCard: {
    padding: 0,
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
    minHeight: 56,
  },
  infoIconBox: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontSize: Typography.fontSize.caption1,
    color: Palette.secondary,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: Typography.fontSize.subheadline,
    color: Palette.white,
    fontWeight: Typography.fontWeight.medium,
    letterSpacing: Typography.letterSpacing.tight,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(240, 217, 228, 0.07)',
    marginHorizontal: Spacing.lg,
  },
  copyFeedback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  copyFeedbackText: {
    fontSize: Typography.fontSize.caption1,
    color: Palette.incomeGreen,
  },

  actionsContainer: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    gap: Spacing.md,
  },
  shareBtn: {
    height: 50,
  },
  shareBtnInner: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: 'rgba(128, 108, 121, 0.65)',
  },
  shareBtnText: {
    fontSize: Typography.fontSize.callout,
    fontWeight: Typography.fontWeight.semibold,
    color: Palette.white,
    letterSpacing: Typography.letterSpacing.tight,
  },
  secondaryBtn: {
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(193, 160, 172, 0.25)',
  },
  secondaryBtnText: {
    fontSize: Typography.fontSize.callout,
    fontWeight: Typography.fontWeight.medium,
    color: Palette.secondary,
  },
  btnPressed: {
    opacity: 0.8,
  },
});

