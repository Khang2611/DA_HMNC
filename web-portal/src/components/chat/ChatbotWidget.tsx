import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sparkles, X, Send, Bot, CheckCircle2, AlertTriangle, Ticket, BookOpen, Star, RotateCcw } from 'lucide-react';
import { supportApi } from '../../api/supportApi';
import { ConversationMessageDto, SupportChatResponse } from '../../types/support';
import { useAuth } from '../../auth/AuthContext';
import axios from 'axios';

interface ChatMessage {
  id: string;
  replyMessageId?: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  aiTransparencyLabel?: string | null;
  citations?: string[];
  selfServiceSteps?: string[];
  deepLinkScreen?: string | null;
  ticketCode?: string | null;
  priority?: string;
  assignedTeam?: string;
  slaResolveDeadline?: string | null;
  actionGroup?: string;
  confirmed?: boolean;
}

interface ChatbotWidgetProps {
  externalConversationId?: string | null;
  openSignal?: number;
}

const createWelcomeMessage = (): ChatMessage => ({
  id: 'welcome',
  sender: 'bot',
  text: 'Xin chào quý khách! Tôi là Trợ lý AI 7Bank. Tôi có thể giải đáp chính sách, hướng dẫn thao tác hoặc chuyển ngay yêu cầu khẩn cấp (mất thẻ, lộ OTP, tra soát) tới chuyên viên 24/7.',
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
});

function mapHistoryToChatMessages(history: ConversationMessageDto[]): ChatMessage[] {
  return history.map((m) => {
    const isUser = m.actorRole === 'CUSTOMER';
    const prefix =
      m.actorRole === 'TEAM_LEAD'
        ? '[Trưởng nhóm hỗ trợ]: '
        : m.actorRole === 'AGENT'
        ? '[Chuyên viên hỗ trợ]: '
        : '';
    return {
      id: m.id,
      replyMessageId: m.id,
      sender: isUser ? 'user' : 'bot',
      text: `${prefix}${m.maskedContent}`,
      timestamp: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      aiTransparencyLabel: m.aiTransparencyLabel,
    };
  });
}

export const ChatbotWidget: React.FC<ChatbotWidgetProps> = ({
  externalConversationId,
  openSignal,
}) => {
  const { user } = useAuth();
  const storageKey = `7bank_chat_conv_${user?.id || user?.username || 'guest'}`;

  const [isOpen, setIsOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const loadedConvRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const persistConversationId = useCallback(
    (id: string | null) => {
      setConversationId(id);
      try {
        if (id) localStorage.setItem(storageKey, id);
        else localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage error
      }
    },
    [storageKey]
  );

  // Sync external conversation selection (from Customer Ticket list)
  useEffect(() => {
    if (openSignal && externalConversationId) {
      loadedConvRef.current = null;
      persistConversationId(externalConversationId);
      setIsOpen(true);
    }
  }, [externalConversationId, openSignal, persistConversationId]);

  // Load full history on F5 / conversation switch, and poll every 3s for staff replies
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;

    const syncMessages = async (isInitialLoad: boolean) => {
      try {
        const res = await supportApi.getConversationMessages(conversationId);
        if (cancelled) return;
        const history = res.data || [];
        if (isInitialLoad) {
          loadedConvRef.current = conversationId;
          setMessages(history.length > 0 ? mapHistoryToChatMessages(history) : [createWelcomeMessage()]);
          return;
        }
        setMessages((prev) => {
          const existingIds = new Set(
            prev.flatMap((p) => [p.id, p.replyMessageId].filter(Boolean) as string[])
          );
          const additions = mapHistoryToChatMessages(history).filter(
            (m) => !existingIds.has(m.id) && m.sender !== 'user'
          );
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      } catch {
        if (isInitialLoad) {
          persistConversationId(null);
          setMessages([createWelcomeMessage()]);
        }
      }
    };

    const needInitial = loadedConvRef.current !== conversationId;
    if (needInitial) {
      syncMessages(true);
    }

    const timer = setInterval(() => {
      syncMessages(false);
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [conversationId, persistConversationId]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleResetConversation = () => {
    loadedConvRef.current = null;
    persistConversationId(null);
    setMessages([createWelcomeMessage()]);
  };

  const appendMessage = (msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;

    appendMessage({
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    setInput('');
    setIsSending(true);

    try {
      const res = await supportApi.sendMessage({
        conversationId,
        message: trimmed,
        channel: 'WEB_WIDGET',
      });

      const data: SupportChatResponse = res.data;
      if (data.conversationId) {
        loadedConvRef.current = data.conversationId;
        persistConversationId(data.conversationId);
      }

      appendMessage({
        id: data.replyMessageId || `b-${Date.now()}`,
        replyMessageId: data.replyMessageId,
        sender: 'bot',
        text: data.blocked
          ? data.blockReason || 'Yêu cầu của quý khách đã bị chặn bởi bộ lọc an toàn.'
          : data.replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        aiTransparencyLabel: data.aiTransparencyLabel,
        citations: data.citations,
        selfServiceSteps: data.selfServiceSteps,
        deepLinkScreen: data.deepLinkScreen,
        ticketCode: data.ticketCode,
        priority: data.priority,
        assignedTeam: data.assignedTeam,
        slaResolveDeadline: data.slaResolveDeadline,
        actionGroup: data.actionGroup,
      });
    } catch (err: unknown) {
      let errText = 'Không thể kết nối Trợ lý AI 7Bank lúc này. Vui lòng thử lại sau.';
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        errText = err.response.data.message;
      }
      appendMessage({
        id: `err-${Date.now()}`,
        sender: 'bot',
        text: errText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirm = async (msg: ChatMessage, resolved: boolean, csatScore?: number) => {
    if (!msg.replyMessageId || msg.confirmed) return;
    try {
      const res = await supportApi.confirmSelfService(msg.replyMessageId, {
        resolved,
        csatScore,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, confirmed: true } : m))
      );
      const d = res.data;
      appendMessage({
        id: `sys-${Date.now()}`,
        sender: 'bot',
        text: resolved
          ? `Cảm ơn quý khách đã đánh giá ${csatScore || 5}/5 sao! Phiên hỗ trợ đã hoàn tất.`
          : `Yêu cầu đã được chuyển lên chuyên viên hỗ trợ${d.ticketCode ? ` (Mã Ticket: ${d.ticketCode})` : ''}.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ticketCode: d.ticketCode,
      });
    } catch {
      // Ignore silent confirm error
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-40">
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="group flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-brand-secondary to-brand-primary text-brand-dark font-semibold shadow-floating hover:opacity-95 active:scale-95 transition-all"
        >
          <div className="w-6 h-6 rounded-full bg-brand-dark/20 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-brand-dark" />
          </div>
          <span className="text-xs tracking-wide">Trợ lý AI 7Bank</span>
          <span className="w-2 h-2 rounded-full bg-emerald-700 animate-ping" />
        </button>
      )}

      {isOpen && (
        <div className="glass-card w-80 sm:w-[400px] rounded-2xl overflow-hidden shadow-floating border border-brand-borderMauve/40 flex flex-col h-[540px]">
          <div className="p-3.5 bg-brand-surfaceL2/90 border-b border-brand-borderSubtle flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-brand-secondary to-brand-primary p-0.5 flex items-center justify-center">
                <div className="w-full h-full bg-brand-surfaceL1 rounded-xl flex items-center justify-center">
                  <Bot className="w-4 h-4 text-brand-secondary" />
                </div>
              </div>
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  Trợ lý AI 7Bank
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 font-semibold">
                    Live API
                  </span>
                </h4>
                <p className="text-[10px] text-brand-light/50">
                  {conversationId ? `Phiên: ${conversationId.slice(0, 8)}...` : 'Hỗ trợ tự động 24/7'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {conversationId && (
                <button
                  onClick={handleResetConversation}
                  title="Cuộc trò chuyện mới"
                  className="text-brand-light/60 hover:text-white p-1 rounded-lg hover:bg-brand-surfaceL1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={() => setIsOpen(false)}
                className="text-brand-light/60 hover:text-white p-1 rounded-lg hover:bg-brand-surfaceL1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 p-3.5 overflow-y-auto space-y-3 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] p-3 rounded-2xl space-y-2 ${
                    m.sender === 'user'
                      ? 'bg-gradient-to-r from-brand-secondary to-brand-primary text-brand-dark rounded-br-none font-medium'
                      : 'bg-brand-surfaceL2/90 border border-brand-borderMauve/20 text-brand-light rounded-bl-none'
                  }`}
                >
                  {m.aiTransparencyLabel && (
                    <div className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-brand-secondary/15 text-brand-secondary border border-brand-secondary/30">
                      <Sparkles className="w-2.5 h-2.5" /> {m.aiTransparencyLabel}
                    </div>
                  )}

                  <p className="whitespace-pre-line leading-relaxed">{m.text}</p>

                  {m.selfServiceSteps && m.selfServiceSteps.length > 0 && (
                    <div className="p-2 rounded-xl bg-brand-surfaceL1/70 border border-brand-borderSubtle space-y-1 text-[11px]">
                      {m.selfServiceSteps.map((step, idx) => (
                        <div key={idx}>• {step}</div>
                      ))}
                    </div>
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <BookOpen className="w-3 h-3 text-brand-light/50" />
                      {m.citations.map((c) => (
                        <span
                          key={c}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-brand-surfaceL1 text-brand-light/70 border border-brand-borderSubtle"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                  {m.ticketCode && (
                    <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-0.5">
                      <div className="flex items-center gap-1 font-semibold">
                        <Ticket className="w-3.5 h-3.5" /> Ticket: {m.ticketCode} ({m.priority})
                      </div>
                      {m.assignedTeam && <div className="text-[10px] opacity-80">Đội xử lý: {m.assignedTeam}</div>}
                      {m.slaResolveDeadline && (
                        <div className="text-[10px] opacity-80">
                          Hạn SLA: {new Date(m.slaResolveDeadline).toLocaleString('vi-VN')}
                        </div>
                      )}
                    </div>
                  )}

                  {m.sender === 'bot' &&
                    m.replyMessageId &&
                    (m.actionGroup === 'A' || m.actionGroup === 'B') &&
                    !m.confirmed && (
                      <div className="pt-1 border-t border-brand-borderSubtle/50 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirm(m, true, 5)}
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Đã rõ (5 <Star className="w-2.5 h-2.5 inline" />)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirm(m, false)}
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
                        >
                          <AlertTriangle className="w-3 h-3" /> Gặp nhân viên
                        </button>
                      </div>
                    )}

                  <span
                    className={`block text-[9px] text-right ${
                      m.sender === 'user' ? 'text-brand-dark/60' : 'text-brand-light/40'
                    }`}
                  >
                    {m.timestamp}
                  </span>
                </div>
              </div>
            ))}
            {isSending && (
              <div className="text-[11px] text-brand-light/50 italic">Trợ lý AI đang phân tích yêu cầu...</div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="px-3 py-1.5 border-t border-brand-borderSubtle/60 flex items-center gap-1.5 overflow-x-auto text-[10px]">
            <button
              type="button"
              onClick={() => setInput('Hạn mức chuyển khoản tối đa một ngày là bao nhiêu?')}
              className="px-2.5 py-1 rounded-full bg-brand-surfaceL2 border border-brand-borderMauve/20 text-brand-light/70 hover:text-white shrink-0"
            >
              Hạn mức chuyển tiền?
            </button>
            <button
              type="button"
              onClick={() => setInput('Tôi bị mất thẻ ATM, nhờ khóa khẩn cấp giúp tôi')}
              className="px-2.5 py-1 rounded-full bg-brand-surfaceL2 border border-brand-borderMauve/20 text-brand-light/70 hover:text-white shrink-0"
            >
              Mất thẻ khẩn cấp!
            </button>
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 bg-brand-surfaceL1/90 border-t border-brand-borderSubtle flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi hoặc sự cố..."
              className="glass-input flex-1 px-3 py-2 rounded-xl text-xs"
              disabled={isSending}
            />
            <button type="submit" disabled={!input.trim() || isSending} className="btn-primary p-2 rounded-xl shrink-0">
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
