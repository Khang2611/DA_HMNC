import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatMessage } from '../types/banking';
import { Palette, Typography, Spacing, Radius } from '../theme/tokens';
import { GlassView } from './GlassView';
import {
  confirmSelfService,
  getConversationMessages,
  sendSupportMessage,
} from '../services/supportService';

const WELCOME_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 'msg_welcome',
    sender: 'assistant',
    text: 'Xin chào Quý khách! Tôi là Trợ lý AI Helpdesk VinaTrust Bank. Quý khách cần hỗ trợ về biểu phí, thẻ, giao dịch hay sự cố khẩn cấp nào ạ?',
    timestamp: 'Hôm nay',
  },
];

interface ChatbotSheetProps {
  onClose?: () => void;
}

/**
 * Native Mauve AI Banking Assistant.
 * Built with Apple-inspired minimalist bubbles, suggested actions, and clean financial cards.
 */
export const ChatbotSheet: React.FC<ChatbotSheetProps> = ({ onClose }) => {
  const insets = useSafeAreaInsets();
  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(WELCOME_CHAT_MESSAGES);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  // Poll live staff messages when a conversation is active
  useEffect(() => {
    if (!conversationId) return;
    const timer = setInterval(async () => {
      try {
        const history = await getConversationMessages(conversationId);
        const staffMsgs = history.filter(
          (m) => m.actorRole === 'AGENT' || m.actorRole === 'TEAM_LEAD',
        );
        if (staffMsgs.length === 0) return;
        setMessages((prev) => {
          const existingIds = new Set(prev.map((p) => p.backendMessageId || p.id));
          const additions: ChatMessage[] = staffMsgs
            .filter((m) => !existingIds.has(m.id))
            .map((m) => ({
              id: m.id,
              backendMessageId: m.id,
              sender: 'assistant',
              text: `[Chuyên viên ${m.actorRole === 'TEAM_LEAD' ? 'Trưởng nhóm' : 'Hỗ trợ'}]: ${m.maskedContent}`,
              timestamp: new Date(m.createdAt).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            }));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      } catch {
        // Ignore transient polling errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [conversationId]);

  const handleConfirmGroupB = async (msg: ChatMessage, resolved: boolean) => {
    if (!msg.backendMessageId || msg.confirmed) return;
    try {
      const res = await confirmSelfService(msg.backendMessageId, {
        resolved,
        csatScore: resolved ? 5 : undefined,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, confirmed: true } : m)),
      );
      const botTime = new Date();
      const followUp: ChatMessage = {
        id: `msg_confirm_${botTime.getTime()}`,
        sender: 'assistant',
        text: resolved
          ? 'Cảm ơn Quý khách đã đánh giá 5★! Phiên hỗ trợ tự phục vụ đã hoàn tất.'
          : `Yêu cầu hỗ trợ thêm đã được tạo ticket ${res.ticketCode ?? ''} và chuyển tới chuyên viên.`,
        timestamp: botTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        ticketCode: res.ticketCode,
        slaResolveDeadline: res.slaResolveDeadline,
      };
      setMessages((prev) => [...prev, followUp]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Không thể gửi xác nhận.';
      const botTime = new Date();
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_err_${botTime.getTime()}`,
          sender: 'assistant',
          text: errMsg,
          timestamp: botTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const content = textToSend || inputText.trim();
    if (!content) return;

    const currentTime = new Date();
    const formattedTime = currentTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const userMsgId = `msg_${currentTime.getTime()}`;

    const userMsg: ChatMessage = {
      id: userMsgId,
      sender: 'user',
      text: content,
      timestamp: formattedTime,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText('');
    setIsTyping(true);

    try {
      const res = await sendSupportMessage({
        conversationId,
        message: content,
        channel: 'MOBILE_APP',
      });
      setConversationId(res.conversationId);

      const botTime = new Date();
      const botReply: ChatMessage = {
        id: `msg_bot_${botTime.getTime()}`,
        sender: 'assistant',
        text: res.replyText,
        timestamp: botTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        aiTransparencyLabel: res.aiTransparencyLabel,
        citations: res.citations,
        route: res.route,
        selfServiceSteps: res.selfServiceSteps,
        deepLinkScreen: res.deepLinkScreen,
        ticketCode: res.ticketCode,
        slaResolveDeadline: res.slaResolveDeadline,
        backendMessageId: res.replyMessageId,
      };
      setMessages((prev) => [...prev, botReply]);
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Trợ lý AI Helpdesk. Vui lòng đăng nhập lại hoặc thử lại sau.';
      const botTime = new Date();
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_err_${botTime.getTime()}`,
          sender: 'assistant',
          text: errMsg,
          timestamp: botTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 56 : 24}
      style={styles.container}
    >
      {/* Assistant Header */}
      <GlassView variant="card" borderRadius={0} style={styles.header}>
        <View style={styles.headerInfo}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>✦</Text>
          </View>
          <View>
            <Text style={styles.headerTitle}>Trợ lý Mauve AI</Text>
            <Text style={styles.headerSubtitle}>Trực tuyến • Bảo mật cấp ngân hàng</Text>
          </View>
        </View>
        {onClose && (
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        )}
      </GlassView>

      {/* Message Stream */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          const isUser = item.sender === 'user';
          return (
            <View
              style={[
                styles.messageRow,
                isUser ? styles.messageRowUser : styles.messageRowBot,
              ]}
            >
              <View
                style={[
                  styles.bubble,
                  isUser ? styles.bubbleUser : styles.bubbleBot,
                ]}
              >
                {!isUser && item.aiTransparencyLabel && (
                  <Text style={styles.aiBadge}>{item.aiTransparencyLabel}</Text>
                )}
                <Text style={[styles.messageText, isUser ? styles.textUser : styles.textBot]}>
                  {item.text}
                </Text>
                {!isUser && item.citations && item.citations.length > 0 && (
                  <Text style={styles.citationText}>
                    Nguồn: {item.citations.join(', ')}
                  </Text>
                )}
                <Text style={styles.timestamp}>{item.timestamp}</Text>
              </View>

              {/* Group C Ticket Card */}
              {item.ticketCode && (
                <GlassView variant="dark" borderRadius={Radius.md} style={styles.financialCard}>
                  <Text style={styles.cardHeader}>Ticket: {item.ticketCode}</Text>
                  <Text style={styles.cardDetail}>
                    Hạn SLA: {item.slaResolveDeadline ? new Date(item.slaResolveDeadline).toLocaleString('vi-VN') : 'Đang xử lý'}
                  </Text>
                </GlassView>
              )}

              {/* Group B Self-Service Confirmation */}
              {item.route === 'B' && !item.confirmed && (
                <View style={styles.suggestionsContainer}>
                  <TouchableOpacity
                    onPress={() => handleConfirmGroupB(item, true)}
                    style={styles.suggestionCapsule}
                  >
                    <Text style={styles.suggestionText}>Đã thực hiện thành công (5★)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleConfirmGroupB(item, false)}
                    style={styles.suggestionCapsule}
                  >
                    <Text style={styles.suggestionText}>Cần hỗ trợ thêm</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Financial Card Preview if present */}
              {item.financialCard && (
                <GlassView variant="dark" borderRadius={Radius.md} style={styles.financialCard}>
                  <Text style={styles.cardHeader}>{item.financialCard.title}</Text>
                  <Text style={styles.cardDetail}>{item.financialCard.detail}</Text>
                </GlassView>
              )}

              {/* Suggested Actions Capsules */}
              {item.suggestedActions && (
                <View style={styles.suggestionsContainer}>
                  {item.suggestedActions.map((action, idx) => (
                    <TouchableOpacity
                      key={idx}
                      onPress={() => handleSend(action)}
                      style={styles.suggestionCapsule}
                    >
                      <Text style={styles.suggestionText}>{action}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          );
        }}
        ListFooterComponent={
          isTyping ? (
            <View style={styles.typingIndicator}>
              <Text style={styles.typingText}>Mauve AI đang phản hồi...</Text>
            </View>
          ) : undefined
        }
      />

      {/* Input Bar */}
      <GlassView
        variant="dark"
        borderRadius={0}
        style={[styles.inputContainer, { paddingBottom: Math.max(Spacing.md, insets.bottom) }]}
      >
        <TextInput
          value={inputText}
          onChangeText={setInputText}
          placeholder="Hỏi trợ lý tài chính Mauve AI..."
          placeholderTextColor={Palette.secondary}
          style={styles.textInput}
          onSubmitEditing={() => handleSend()}
        />
        <TouchableOpacity
          onPress={() => handleSend()}
          style={styles.sendButton}
          activeOpacity={0.8}
        >
          <Text style={styles.sendButtonText}>↑</Text>
        </TouchableOpacity>
      </GlassView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.dark,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxxl,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(193, 160, 172, 0.2)',
  },
  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    backgroundColor: Palette.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  avatarText: {
    color: Palette.white,
    fontSize: 18,
  },
  headerTitle: {
    fontSize: Typography.fontSize.headline,
    fontWeight: Typography.fontWeight.semibold,
    color: Palette.white,
  },
  headerSubtitle: {
    fontSize: Typography.fontSize.caption2,
    color: Palette.secondary,
  },
  closeButton: {
    padding: Spacing.xs,
  },
  closeText: {
    color: Palette.secondary,
    fontSize: 18,
  },
  listContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.huge,
  },
  messageRow: {
    marginVertical: Spacing.xs,
  },
  messageRowUser: {
    alignItems: 'flex-end',
  },
  messageRowBot: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: Radius.lg,
  },
  bubbleUser: {
    backgroundColor: Palette.primary,
    borderBottomRightRadius: Radius.xs,
  },
  bubbleBot: {
    backgroundColor: '#26202D',
    borderWidth: 1,
    borderColor: 'rgba(193, 160, 172, 0.2)',
    borderBottomLeftRadius: Radius.xs,
  },
  messageText: {
    fontSize: Typography.fontSize.subheadline,
    lineHeight: Typography.lineHeight.subheadline,
  },
  textUser: {
    color: Palette.white,
  },
  textBot: {
    color: Palette.gray100,
  },
  aiBadge: {
    fontSize: 10,
    color: Palette.secondary,
    fontWeight: Typography.fontWeight.semibold,
    marginBottom: 4,
  },
  citationText: {
    fontSize: Typography.fontSize.caption2,
    color: Palette.secondary,
    marginTop: 4,
  },
  timestamp: {
    fontSize: Typography.fontSize.caption2,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  financialCard: {
    marginTop: Spacing.sm,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(193, 160, 172, 0.3)',
    width: '82%',
  },
  cardHeader: {
    fontSize: Typography.fontSize.subheadline,
    fontWeight: Typography.fontWeight.semibold,
    color: Palette.white,
  },
  cardDetail: {
    fontSize: Typography.fontSize.caption1,
    color: Palette.light,
    marginTop: 2,
  },
  suggestionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: Spacing.sm,
  },
  suggestionCapsule: {
    backgroundColor: 'rgba(74, 63, 75, 0.6)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(193, 160, 172, 0.2)',
    marginRight: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  suggestionText: {
    fontSize: Typography.fontSize.caption2,
    color: Palette.light,
  },
  typingIndicator: {
    padding: Spacing.sm,
  },
  typingText: {
    fontSize: Typography.fontSize.caption1,
    color: Palette.secondary,
    fontStyle: 'italic',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(193, 160, 172, 0.15)',
    backgroundColor: '#1E1825',
  },
  textInput: {
    flex: 1,
    height: 42,
    backgroundColor: '#292131',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.lg,
    color: Palette.white,
    fontSize: Typography.fontSize.subheadline,
    borderWidth: 1,
    borderColor: 'rgba(193, 160, 172, 0.2)',
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    backgroundColor: Palette.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: Spacing.sm,
  },
  sendButtonText: {
    color: Palette.white,
    fontSize: 20,
    fontWeight: 'bold',
  },
});
