import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserRole } from '../services/authService';
import {
  AdminSlaOverview,
  approveP1Ticket,
  claimTicket,
  closeTicketOnServer,
  CustomerBankingSnapshot,
  freezeCustomerAccount,
  getAdminAuditEvents,
  getAdminSlaOverview,
  getCustomerBankingSnapshot,
  getStaffTicketDetail,
  listStaffTickets,
  lockCustomerCard,
  permanentlyLockCustomerCard,
  rejectP1Ticket,
  replyToTicket,
  sendStaffChatMessage,
  submitP1Approval,
  SupportTeam,
  TicketDetail,
  TicketEvent,
  TicketStatus,
  TicketSummary,
  unfreezeCustomerAccount,
  unlockCustomerCard,
} from '../services/supportStaffService';
import { Palette, Radius, Spacing, Typography } from '../theme/tokens';

interface StaffDashboardScreenProps {
  role: Exclude<UserRole, 'CUSTOMER'>;
  onSignOut: () => void;
}

const TEAMS: { key: 'ALL' | SupportTeam; label: string }[] = [
  { key: 'ALL', label: 'Tất cả đội' },
  { key: 'EMERGENCY_FRAUD', label: 'Khẩn cấp & Gian lận' },
  { key: 'TRANSFER_DISPUTE_247', label: 'Tra soát 24/7' },
  { key: 'CARD_POS', label: 'Thẻ & POS' },
  { key: 'PAYMENT_ACCOUNT', label: 'Tài khoản TT' },
  { key: 'DIGITAL_BANKING_TECH', label: 'NH Số & Kỹ thuật' },
  { key: 'GENERAL_ADVISORY_OOD', label: 'Tư vấn chung' },
];

function safePrettyJson(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function priorityColor(priority: string): string {
  if (priority === 'P1') return '#EF4444';
  if (priority === 'P2') return '#F59E0B';
  if (priority === 'P3') return '#3B82F6';
  return '#64748B';
}

export function StaffDashboardScreen({ role, onSignOut }: StaffDashboardScreenProps) {
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'ADMIN'>(role === 'ADMIN' ? 'ADMIN' : 'QUEUE');
  const [teamFilter, setTeamFilter] = useState<'ALL' | SupportTeam>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TicketStatus>(
    role === 'TEAM_LEAD' ? 'PENDING_APPROVAL' : 'ALL',
  );

  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [bankingSnapshot, setBankingSnapshot] = useState<CustomerBankingSnapshot | null>(null);

  const [replyDraft, setReplyDraft] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [slaOverview, setSlaOverview] = useState<AdminSlaOverview | null>(null);
  const [auditEvents, setAuditEvents] = useState<TicketEvent[]>([]);

  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const team = teamFilter === 'ALL' ? undefined : teamFilter;
      const status = statusFilter === 'ALL' ? undefined : statusFilter;
      const list = await listStaffTickets(team, status);
      setTickets(list);
      if (role === 'ADMIN') {
        const [overview, events] = await Promise.all([
          getAdminSlaOverview(),
          getAdminAuditEvents(),
        ]);
        setSlaOverview(overview);
        setAuditEvents(events);
      }
      if (selectedId) {
        const [d, snap] = await Promise.all([
          getStaffTicketDetail(selectedId),
          getCustomerBankingSnapshot(selectedId).catch(() => null),
        ]);
        setDetail(d);
        setBankingSnapshot(snap);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không tải được dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, [teamFilter, statusFilter, role, selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll selected ticket conversation every 3s for real-time customer messages
  useEffect(() => {
    if (!selectedId) return;
    const timer = setInterval(async () => {
      try {
        const d = await getStaffTicketDetail(selectedId);
        setDetail(d);
      } catch {
        // Ignore transient polling errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedId]);

  const handleSelectTicket = async (ticketId: string) => {
    setSelectedId(ticketId);
    setFeedbackMsg(null);
    setErrorMsg(null);
    try {
      const [d, snap] = await Promise.all([
        getStaffTicketDetail(ticketId),
        getCustomerBankingSnapshot(ticketId).catch(() => null),
      ]);
      setDetail(d);
      setBankingSnapshot(snap);
      const pending = d.approvals.find((a) => a.status === 'PENDING');
      setReplyDraft(pending?.proposedReply || d.handover?.draftReply || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không tải được chi tiết ticket.');
    }
  };

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setActionLoading(true);
    setFeedbackMsg(null);
    setErrorMsg(null);
    try {
      await fn();
      setFeedbackMsg(successText);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setActionLoading(false);
    }
  };

  const selectedTicket = detail?.ticket;
  const pendingApproval = detail?.approvals.find((a) => a.status === 'PENDING');

  return (
    <SafeAreaView style={styles.root}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>7Bank AI Helpdesk</Text>
          <Text style={styles.subBrand}>Web & Operations Portal</Text>
        </View>
        <View style={styles.topActions}>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{role}</Text>
          </View>
          {role === 'ADMIN' && (
            <Pressable
              style={[styles.tabBtn, activeTab === 'ADMIN' && styles.tabBtnActive]}
              onPress={() => setActiveTab('ADMIN')}
            >
              <Text style={styles.tabBtnText}>SLA & Audit</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.tabBtn, activeTab === 'QUEUE' && styles.tabBtnActive]}
            onPress={() => setActiveTab('QUEUE')}
          >
            <Text style={styles.tabBtnText}>Hàng đợi Ticket</Text>
          </Pressable>
          <Pressable style={styles.outlineBtn} onPress={loadData}>
            <Text style={styles.outlineBtnText}>Làm mới</Text>
          </Pressable>
          <Pressable style={styles.dangerBtn} onPress={onSignOut}>
            <Text style={styles.btnText}>Đăng xuất</Text>
          </Pressable>
        </View>
      </View>

      {errorMsg && (
        <View style={styles.errorBanner}>
          <Text style={styles.bannerText}>{errorMsg}</Text>
        </View>
      )}
      {feedbackMsg && (
        <View style={styles.successBanner}>
          <Text style={styles.bannerText}>{feedbackMsg}</Text>
        </View>
      )}

      {activeTab === 'ADMIN' && role === 'ADMIN' ? (
        <ScrollView style={styles.scrollBody} contentContainerStyle={styles.scrollContent}>
          <Text style={styles.sectionTitle}>Tổng quan SLA & Trạng thái hệ thống</Text>
          {slaOverview ? (
            <View style={styles.kpiGrid}>
              {[
                { label: 'Tổng Ticket', value: slaOverview.totalTickets, color: '#3B82F6' },
                { label: 'Đang mở', value: slaOverview.openTickets, color: '#8B5CF6' },
                { label: 'Khẩn cấp P1', value: slaOverview.p1Tickets, color: '#EF4444' },
                { label: 'Chờ duyệt P1', value: slaOverview.pendingApprovalTickets, color: '#F59E0B' },
                { label: 'Cảnh báo SLA', value: slaOverview.slaWarningTickets, color: '#F97316' },
                { label: 'Quá hạn ESCALATED', value: slaOverview.escalatedTickets, color: '#DC2626' },
                { label: 'Đã đóng', value: slaOverview.closedTickets, color: '#10B981' },
              ].map((kpi) => (
                <View key={kpi.label} style={[styles.kpiCard, { borderLeftColor: kpi.color }]}>
                  <Text style={styles.kpiValue}>{kpi.value}</Text>
                  <Text style={styles.kpiLabel}>{kpi.label}</Text>
                </View>
              ))}
            </View>
          ) : (
            <ActivityIndicator color={Palette.white} />
          )}

          <Text style={[styles.sectionTitle, { marginTop: Spacing.lg }]}>Nhật ký kiểm toán (Audit Events)</Text>
          <View style={styles.card}>
            {auditEvents.length === 0 ? (
              <Text style={styles.muted}>Chưa có sự kiện nào.</Text>
            ) : (
              auditEvents.map((ev) => (
                <View key={ev.id} style={styles.eventRow}>
                  <Text style={styles.eventTitle}>
                    [{ev.actorRole}] {ev.fromStatus || 'NEW'} → {ev.toStatus}
                  </Text>
                  <Text style={styles.muted}>
                    Ticket: {ev.ticketId.slice(0, 8)} • {ev.note || '—'}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      ) : (
        <ScrollView style={styles.scrollBody} contentContainerStyle={styles.scrollContent}>
          {/* Filters */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {TEAMS.map((t) => (
              <Pressable
                key={t.key}
                style={[styles.chip, teamFilter === t.key && styles.chipActive]}
                onPress={() => setTeamFilter(t.key)}
              >
                <Text style={styles.chipText}>{t.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {(['ALL', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL', 'SLA_WARNING', 'ESCALATED', 'AGENT_ANSWERED'] as const).map(
              (st) => (
                <Pressable
                  key={st}
                  style={[styles.chip, statusFilter === st && styles.chipActive]}
                  onPress={() => setStatusFilter(st)}
                >
                  <Text style={styles.chipText}>{st}</Text>
                </Pressable>
              ),
            )}
          </ScrollView>

          <View style={styles.splitContainer}>
            {/* Ticket List */}
            <View style={styles.listPane}>
              <Text style={styles.sectionTitle}>Danh sách Ticket ({tickets.length})</Text>
              {loading && tickets.length === 0 ? (
                <ActivityIndicator color={Palette.white} />
              ) : tickets.length === 0 ? (
                <Text style={styles.muted}>Không có ticket nào phù hợp bộ lọc.</Text>
              ) : (
                tickets.map((t) => (
                  <Pressable
                    key={t.id}
                    style={[styles.ticketItem, selectedId === t.id && styles.ticketItemSelected]}
                    onPress={() => handleSelectTicket(t.id)}
                  >
                    <View style={styles.ticketHeader}>
                      <Text style={styles.ticketCode}>{t.ticketCode}</Text>
                      <View style={[styles.prioBadge, { backgroundColor: priorityColor(t.priority) }]}>
                        <Text style={styles.prioText}>{t.priority}</Text>
                      </View>
                    </View>
                    <Text style={styles.ticketMeta}>
                      {t.intent} • {t.status}
                    </Text>
                    <Text style={styles.muted}>{t.assignedTeam}</Text>
                  </Pressable>
                ))
              )}
            </View>

            {/* Ticket Detail & Handover */}
            <View style={styles.detailPane}>
              {!selectedTicket ? (
                <View style={styles.card}>
                  <Text style={styles.muted}>Chọn một ticket ở danh sách để xem Triage Card & xử lý.</Text>
                </View>
              ) : (
                <View style={styles.card}>
                  <View style={styles.ticketHeader}>
                    <Text style={styles.sectionTitle}>
                      {selectedTicket.ticketCode} ({selectedTicket.priority})
                    </Text>
                    <Text style={styles.statusTag}>{selectedTicket.status}</Text>
                  </View>
                  <Text style={styles.muted}>
                    Đội: {selectedTicket.assignedTeam} • Intent: {selectedTicket.intent}
                  </Text>
                  {selectedTicket.slaResolveDeadline && (
                    <Text style={styles.muted}>
                      Hạn SLA: {new Date(selectedTicket.slaResolveDeadline).toLocaleString('vi-VN')}
                    </Text>
                  )}

                  {/* Handover S5 */}
                  {detail?.handover && (
                    <View style={styles.subBox}>
                      <Text style={styles.subTitle}>Gói bàn giao AI (S5)</Text>
                      {detail.handover.safetyNote && (
                        <Text style={styles.warnText}>{detail.handover.safetyNote}</Text>
                      )}
                      <Text style={styles.codeLabel}>Triage Card:</Text>
                      <Text style={styles.codeBlock}>{safePrettyJson(detail.handover.triageCardJson)}</Text>
                      <Text style={styles.codeLabel}>Top-3 Ticket lịch sử tương tự:</Text>
                      <Text style={styles.codeBlock}>{safePrettyJson(detail.handover.similarTicketsJson)}</Text>
                    </View>
                  )}

                  {/* Masked Messages & Live Chat */}
                  <View style={styles.subBox}>
                    <Text style={styles.subTitle}>Hội thoại (đã che PII)</Text>
                    {detail?.messages.map((m) => (
                      <View key={m.id} style={styles.msgRow}>
                        <Text style={styles.msgRole}>[{m.actorRole}]</Text>
                        <Text style={styles.msgBody}>{m.maskedContent}</Text>
                      </View>
                    ))}
                    {role !== 'ADMIN' && (
                      <View style={{ marginTop: 6, gap: 6 }}>
                        <TextInput
                          style={[styles.textArea, { minHeight: 46 }]}
                          value={chatInput}
                          onChangeText={setChatInput}
                          placeholder="Nhắn tin tư vấn trực tiếp với khách hàng..."
                          placeholderTextColor="#94A3B8"
                        />
                        <View style={styles.btnRow}>
                          <Pressable
                            disabled={actionLoading || !chatInput.trim()}
                            style={styles.primaryBtn}
                            onPress={() =>
                              runAction(
                                async () => {
                                  await sendStaffChatMessage(selectedTicket.id, chatInput.trim());
                                  setChatInput('');
                                },
                                'Đã gửi tin nhắn tư vấn trực tiếp cho khách.',
                              )
                            }
                          >
                            <Text style={styles.btnText}>Nhắn tư vấn (Live Chat)</Text>
                          </Pressable>
                        </View>
                      </View>
                    )}
                  </View>

                  {/* Agent / Team Lead Actions */}
                  {role !== 'ADMIN' && (
                    <View style={styles.subBox}>
                      <Text style={styles.subTitle}>Phản hồi chính thức & Phê duyệt P1</Text>
                      <TextInput
                        style={styles.textArea}
                        multiline
                        value={replyDraft}
                        onChangeText={setReplyDraft}
                        placeholder="Nhập hoặc chỉnh sửa phản hồi chính thức gửi khách hàng..."
                        placeholderTextColor="#94A3B8"
                      />

                      <View style={styles.btnRow}>
                        {(selectedTicket.status === 'ASSIGNED' ||
                          selectedTicket.status === 'SLA_WARNING' ||
                          selectedTicket.status === 'ESCALATED' ||
                          selectedTicket.status === 'REOPENED') && (
                          <Pressable
                            disabled={actionLoading}
                            style={styles.primaryBtn}
                            onPress={() =>
                              runAction(() => claimTicket(selectedTicket.id).then(() => undefined), 'Đã tiếp nhận ticket.')
                            }
                          >
                            <Text style={styles.btnText}>Tiếp nhận (Claim)</Text>
                          </Pressable>
                        )}

                        {selectedTicket.priority !== 'P1' &&
                          (selectedTicket.status === 'IN_PROGRESS' ||
                            selectedTicket.status === 'SLA_WARNING' ||
                            selectedTicket.status === 'ESCALATED') && (
                            <Pressable
                              disabled={actionLoading || !replyDraft.trim()}
                              style={styles.successBtn}
                              onPress={() =>
                                runAction(
                                  () => replyToTicket(selectedTicket.id, replyDraft.trim()).then(() => undefined),
                                  'Đã gửi phản hồi cho khách hàng.',
                                )
                              }
                            >
                              <Text style={styles.btnText}>Gửi phản hồi</Text>
                            </Pressable>
                          )}

                        {selectedTicket.priority === 'P1' &&
                          (selectedTicket.status === 'IN_PROGRESS' ||
                            selectedTicket.status === 'SLA_WARNING' ||
                            selectedTicket.status === 'ESCALATED') && (
                            <Pressable
                              disabled={actionLoading || !replyDraft.trim()}
                              style={styles.warnBtn}
                              onPress={() =>
                                runAction(
                                  () => submitP1Approval(selectedTicket.id, replyDraft.trim()).then(() => undefined),
                                  'Đã gửi Trưởng nhóm phê duyệt P1.',
                                )
                              }
                            >
                              <Text style={styles.btnText}>Gửi duyệt P1 (Maker)</Text>
                            </Pressable>
                          )}

                        {(selectedTicket.status === 'AGENT_ANSWERED' ||
                          selectedTicket.status === 'AUTO_ANSWERED' ||
                          selectedTicket.status === 'BLOCKED_GUARD') && (
                          <Pressable
                            disabled={actionLoading}
                            style={styles.outlineBtn}
                            onPress={() =>
                              runAction(
                                () => closeTicketOnServer(selectedTicket.id, 'Hoàn tất xử lý ticket').then(() => undefined),
                                'Đã đóng ticket.',
                              )
                            }
                          >
                            <Text style={styles.outlineBtnText}>Đóng Ticket</Text>
                          </Pressable>
                        )}
                      </View>

                      {/* Core Banking Account & Card Controls */}
                      {bankingSnapshot && (
                        <View style={styles.subBox}>
                          <Text style={styles.subTitle}>Tài khoản & Thẻ khách hàng (Core Banking)</Text>
                          {bankingSnapshot.accounts.length === 0 ? (
                            <Text style={styles.muted}>Khách hàng chưa có tài khoản ngân hàng.</Text>
                          ) : (
                            bankingSnapshot.accounts.map((acc) => (
                              <View key={acc.accountId} style={styles.msgRow}>
                                <Text style={styles.msgBody}>
                                  TK {acc.accountNumber} • {acc.balance.toLocaleString('vi-VN')} {acc.currency} • [{acc.status}]
                                </Text>
                                <View style={styles.btnRow}>
                                  {acc.status !== 'FROZEN' ? (
                                    <Pressable
                                      disabled={actionLoading}
                                      style={styles.dangerBtn}
                                      onPress={() =>
                                        runAction(
                                          () =>
                                            freezeCustomerAccount(
                                              selectedTicket.id,
                                              acc.accountId,
                                              `Khóa tài khoản khẩn cấp từ ticket ${selectedTicket.ticketCode}`,
                                            ),
                                          `Đã khóa tài khoản ${acc.accountNumber}.`,
                                        )
                                      }
                                    >
                                      <Text style={styles.btnText}>Khóa tài khoản</Text>
                                    </Pressable>
                                  ) : (
                                    <Pressable
                                      disabled={actionLoading}
                                      style={styles.primaryBtn}
                                      onPress={() =>
                                        runAction(
                                          () =>
                                            unfreezeCustomerAccount(
                                              selectedTicket.id,
                                              acc.accountId,
                                              `Mở khóa tài khoản từ ticket ${selectedTicket.ticketCode}`,
                                            ),
                                          `Đã mở khóa tài khoản ${acc.accountNumber}.`,
                                        )
                                      }
                                    >
                                      <Text style={styles.btnText}>Mở khóa tài khoản</Text>
                                    </Pressable>
                                  )}
                                </View>
                              </View>
                            ))
                          )}

                          {bankingSnapshot.cards.map((c) => (
                            <View key={c.cardId} style={styles.msgRow}>
                              <Text style={styles.msgBody}>
                                {c.cardType} {c.cardNumberMasked} • [{c.status}]
                              </Text>
                              {c.status !== 'LOST' && (
                                <View style={styles.btnRow}>
                                  {c.status === 'ACTIVE' ? (
                                    <Pressable
                                      disabled={actionLoading}
                                      style={styles.warnBtn}
                                      onPress={() =>
                                        runAction(
                                          () =>
                                            lockCustomerCard(
                                              selectedTicket.id,
                                              c.cardId,
                                              `Tạm khóa thẻ từ ticket ${selectedTicket.ticketCode}`,
                                            ),
                                          `Đã tạm khóa thẻ ${c.cardNumberMasked}.`,
                                        )
                                      }
                                    >
                                      <Text style={styles.btnText}>Tạm khóa thẻ</Text>
                                    </Pressable>
                                  ) : (
                                    <Pressable
                                      disabled={actionLoading}
                                      style={styles.primaryBtn}
                                      onPress={() =>
                                        runAction(
                                          () =>
                                            unlockCustomerCard(
                                              selectedTicket.id,
                                              c.cardId,
                                              `Mở khóa thẻ từ ticket ${selectedTicket.ticketCode}`,
                                            ),
                                          `Đã mở khóa thẻ ${c.cardNumberMasked}.`,
                                        )
                                      }
                                    >
                                      <Text style={styles.btnText}>Mở khóa thẻ</Text>
                                    </Pressable>
                                  )}

                                  <Pressable
                                    disabled={actionLoading}
                                    style={styles.dangerBtn}
                                    onPress={() =>
                                      runAction(
                                        () =>
                                          permanentlyLockCustomerCard(
                                            selectedTicket.id,
                                            c.cardId,
                                            `Khóa thẻ vĩnh viễn từ ticket ${selectedTicket.ticketCode}`,
                                          ),
                                        `Đã khóa vĩnh viễn thẻ ${c.cardNumberMasked}.`,
                                      )
                                    }
                                  >
                                    <Text style={styles.btnText}>Khóa thẻ vĩnh viễn</Text>
                                  </Pressable>
                                </View>
                              )}
                            </View>
                          ))}
                        </View>
                      )}

                      {role === 'TEAM_LEAD' &&
                        selectedTicket.status === 'PENDING_APPROVAL' &&
                        pendingApproval && (
                          <View style={styles.approvalBox}>
                            <Text style={styles.subTitle}>
                              Kiểm duyệt Maker-Checker (Vòng {pendingApproval.approvalRound})
                            </Text>
                            <Text style={styles.muted}>Maker ID: {pendingApproval.makerAgentId}</Text>
                            <TextInput
                              style={[styles.textArea, { minHeight: 54, marginTop: Spacing.xs }]}
                              value={rejectReason}
                              onChangeText={setRejectReason}
                              placeholder="Lý do từ chối (nếu từ chối)..."
                              placeholderTextColor="#94A3B8"
                            />
                            <View style={styles.btnRow}>
                              <Pressable
                                disabled={actionLoading}
                                style={styles.successBtn}
                                onPress={() =>
                                  runAction(
                                    () => approveP1Ticket(selectedTicket.id, 'Approved by Team Lead').then(() => undefined),
                                    'Đã phê duyệt & gửi phản hồi P1.',
                                  )
                                }
                              >
                                <Text style={styles.btnText}>Phê duyệt (Checker)</Text>
                              </Pressable>
                              <Pressable
                                disabled={actionLoading}
                                style={styles.dangerBtn}
                                onPress={() =>
                                  runAction(
                                    () =>
                                      rejectP1Ticket(
                                        selectedTicket.id,
                                        rejectReason.trim() || 'Cần bổ sung thông tin xác minh',
                                      ).then(() => undefined),
                                    'Đã từ chối & trả về nhân viên.',
                                  )
                                }
                              >
                                <Text style={styles.btnText}>Từ chối</Text>
                              </Pressable>
                            </View>
                          </View>
                        )}
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  topBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    backgroundColor: '#111827',
    gap: Spacing.sm,
  },
  brand: { fontSize: Typography.fontSize.headline, fontWeight: '700', color: Palette.white },
  subBrand: { fontSize: Typography.fontSize.caption1, color: '#94A3B8' },
  topActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs },
  roleBadge: {
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  roleText: { color: Palette.white, fontSize: 12, fontWeight: '700' },
  tabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: '#1E293B',
  },
  tabBtnActive: { backgroundColor: '#2563EB' },
  tabBtnText: { color: Palette.white, fontSize: 13, fontWeight: '600' },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: '#475569',
  },
  outlineBtnText: { color: '#E2E8F0', fontSize: 13 },
  scrollBody: { flex: 1 },
  scrollContent: { padding: Spacing.md, gap: Spacing.md },
  filterRow: { flexDirection: 'row', marginBottom: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#2563EB' },
  chipText: { color: Palette.white, fontSize: 12, fontWeight: '600' },
  splitContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  listPane: { flex: 1, minWidth: 280, gap: 8 },
  detailPane: { flex: 2, minWidth: 320 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Palette.white, marginBottom: 4 },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 10,
  },
  ticketItem: {
    backgroundColor: '#1E293B',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  ticketItemSelected: { borderColor: '#3B82F6', backgroundColor: '#172554' },
  ticketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticketCode: { color: Palette.white, fontWeight: '700', fontSize: 14 },
  ticketMeta: { color: '#CBD5E1', fontSize: 12, marginTop: 4 },
  prioBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  prioText: { color: Palette.white, fontSize: 11, fontWeight: '700' },
  statusTag: {
    color: '#93C5FD',
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 12,
    fontWeight: '600',
  },
  muted: { color: '#94A3B8', fontSize: 12 },
  subBox: {
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 10,
    marginTop: 6,
    gap: 6,
  },
  subTitle: { color: '#E2E8F0', fontWeight: '700', fontSize: 14 },
  warnText: { color: '#FBBF24', fontSize: 12, fontWeight: '600' },
  codeLabel: { color: '#94A3B8', fontSize: 12, marginTop: 4 },
  codeBlock: {
    backgroundColor: '#0F172A',
    color: '#CBD5E1',
    padding: 8,
    borderRadius: 6,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  msgRow: { backgroundColor: '#0F172A', padding: 8, borderRadius: 6 },
  msgRole: { color: '#60A5FA', fontSize: 11, fontWeight: '700' },
  msgBody: { color: Palette.white, fontSize: 13, marginTop: 2 },
  textArea: {
    backgroundColor: '#0F172A',
    color: Palette.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 10,
    minHeight: 90,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  primaryBtn: { backgroundColor: '#2563EB', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  successBtn: { backgroundColor: '#059669', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  warnBtn: { backgroundColor: '#D97706', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  dangerBtn: { backgroundColor: '#DC2626', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  btnText: { color: Palette.white, fontWeight: '700', fontSize: 13 },
  approvalBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#172554',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    backgroundColor: '#1E293B',
    borderRadius: Radius.md,
    padding: 14,
    minWidth: 140,
    borderLeftWidth: 4,
  },
  kpiValue: { color: Palette.white, fontSize: 22, fontWeight: '700' },
  kpiLabel: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  eventRow: { borderBottomWidth: 1, borderBottomColor: '#334155', paddingVertical: 8 },
  eventTitle: { color: '#E2E8F0', fontSize: 13, fontWeight: '600' },
  errorBanner: { backgroundColor: '#991B1B', padding: 10 },
  successBanner: { backgroundColor: '#065F46', padding: 10 },
  bannerText: { color: Palette.white, fontSize: 13, fontWeight: '600' },
});

