/**
 * Mbgramme AI Assistant — powered by mb_ai_chats (Supabase)
 * Covers: balance queries, transfer help, KYC guidance, exchange rates,
 * card info, deposits, marketplace, partner program.
 */
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

const C = Colors.dark;

interface AiMessage {
  id: string;
  role: "user" | "assistant";
  body: string;
  createdAt: string;
}

const QUICK_PROMPTS = [
  "How do I send money?",
  "What are the exchange rates?",
  "How to apply for a virtual card?",
  "How to complete my KYC?",
  "What fees does Mbgramme charge?",
  "How does the partner program work?",
];

function BotAvatar() {
  return (
    <LinearGradient
      colors={["#4F8EF7", "#7B61FF"]}
      style={av.circle}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <Ionicons name="sparkles" size={14} color="#fff" />
    </LinearGradient>
  );
}

function Bubble({ msg, isMe }: { msg: AiMessage; isMe: boolean }) {
  return (
    <View style={[bub.row, isMe && bub.rowMe]}>
      {!isMe && <BotAvatar />}
      <View style={[bub.bubble, isMe ? bub.bubbleMe : bub.bubbleBot]}>
        <Text style={[bub.text, isMe && bub.textMe]}>{msg.body}</Text>
        <Text style={[bub.time, isMe && bub.timeMe]}>
          {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </Text>
      </View>
    </View>
  );
}

export default function AiChatScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const listRef = useRef<FlatList>(null);

  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const makeId = () => Date.now().toString() + Math.random().toString(36).slice(2, 7);

  /* Load history from Supabase mb_ai_chats */
  const loadHistory = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api<{ chats: { id: string; user_query: string; ai_response: string; created_at: string }[] }>(
        `/sb/ai-chats?userId=${user.id}`
      );
      const history: AiMessage[] = [];
      for (const c of (res.chats ?? []).reverse()) {
        history.push({ id: c.id + "_q", role: "user", body: c.user_query, createdAt: c.created_at });
        history.push({ id: c.id + "_a", role: "assistant", body: c.ai_response, createdAt: c.created_at });
      }
      if (history.length === 0) {
        history.push({
          id: "welcome",
          role: "assistant",
          body: "👋 Hello! I'm Mbgramme AI, your personal financial assistant.\n\nI can help you with transfers, exchange rates, virtual cards, KYC verification, fees, and more. How can I help you today?",
          createdAt: new Date().toISOString(),
        });
      }
      setMessages(history);
    } catch {
      setMessages([{
        id: "welcome",
        role: "assistant",
        body: "👋 Hello! I'm Mbgramme AI. How can I help you today?",
        createdAt: new Date().toISOString(),
      }]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages]);

  const send = async (text: string) => {
    if (!text.trim() || !user || sending) return;
    const query = text.trim();
    setInput("");
    setSending(true);

    const userMsg: AiMessage = { id: makeId(), role: "user", body: query, createdAt: new Date().toISOString() };
    const thinkingMsg: AiMessage = { id: "thinking", role: "assistant", body: "...", createdAt: new Date().toISOString() };
    setMessages((prev) => [...prev, userMsg, thinkingMsg]);

    try {
      const res = await api<{ answer: string }>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({ userId: user.id, message: query }),
      });
      const answer = res.answer ?? "I'm not sure how to help with that. Please contact support.";
      const botMsg: AiMessage = { id: makeId(), role: "assistant", body: answer, createdAt: new Date().toISOString() };
      setMessages((prev) => prev.filter((m) => m.id !== "thinking").concat(botMsg));
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== "thinking").concat({
        id: makeId(),
        role: "assistant",
        body: "⚠️ I'm having trouble connecting right now. Please try again in a moment.",
        createdAt: new Date().toISOString(),
      }));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={s.container}>
      {/* Header */}
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <LinearGradient colors={["#4F8EF7", "#7B61FF"]} style={s.headerAvatar}>
            <Ionicons name="sparkles" size={18} color="#fff" />
          </LinearGradient>
          <View>
            <Text style={s.headerTitle}>Mbgramme AI</Text>
            <Text style={s.headerSub}>Financial Assistant</Text>
          </View>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {loading ? (
          <View style={s.center}>
            <ActivityIndicator color={C.tint} size="large" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => <Bubble msg={item} isMe={item.role === "user"} />}
            contentContainerStyle={s.list}
            showsVerticalScrollIndicator={false}
            ListFooterComponent={
              messages.length <= 1 ? (
                <View style={s.quickWrap}>
                  <Text style={s.quickLabel}>Quick questions</Text>
                  <View style={s.quickGrid}>
                    {QUICK_PROMPTS.map((p) => (
                      <TouchableOpacity
                        key={p}
                        style={s.quickChip}
                        onPress={() => send(p)}
                        activeOpacity={0.8}
                      >
                        <Text style={s.quickText}>{p}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null
            }
          />
        )}

        {/* Input */}
        <View style={[s.inputRow, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <TextInput
            style={s.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask Mbgramme AI..."
            placeholderTextColor={C.textMuted}
            multiline
            maxLength={500}
            onSubmitEditing={() => send(input)}
          />
          <TouchableOpacity
            style={[s.sendBtn, (!input.trim() || sending) && s.sendBtnDisabled]}
            onPress={() => send(input)}
            disabled={!input.trim() || sending}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={input.trim() && !sending ? ["#4F8EF7", "#7B61FF"] : ["#333", "#333"]}
              style={s.sendGrad}
            >
              {sending ? (
                <ActivityIndicator size={16} color="#fff" />
              ) : (
                <Ionicons name="send" size={16} color="#fff" />
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: C.border,
    gap: 12,
  },
  backBtn: { width: 40, height: 40, justifyContent: "center" },
  headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerAvatar: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: "700" },
  headerSub: { color: C.textMuted, fontSize: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, paddingBottom: 8, gap: 12 },
  quickWrap: { marginTop: 8 },
  quickLabel: { color: C.textMuted, fontSize: 12, fontWeight: "600", marginBottom: 8, paddingLeft: 4 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickChip: {
    backgroundColor: C.surface, borderRadius: 20, borderWidth: 1,
    borderColor: C.border, paddingHorizontal: 14, paddingVertical: 8,
  },
  quickText: { color: C.textSecondary, fontSize: 13, fontWeight: "500" },
  inputRow: {
    flexDirection: "row", alignItems: "flex-end", gap: 10,
    paddingHorizontal: 16, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: C.border,
    backgroundColor: C.background,
  },
  input: {
    flex: 1, minHeight: 42, maxHeight: 120,
    backgroundColor: C.surface, borderRadius: 21,
    borderWidth: 1, borderColor: C.border,
    paddingHorizontal: 16, paddingVertical: 11,
    color: C.text, fontSize: 15,
  },
  sendBtn: { width: 42, height: 42, borderRadius: 21, overflow: "hidden" },
  sendBtnDisabled: { opacity: 0.5 },
  sendGrad: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
});

const bub = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginBottom: 4 },
  rowMe: { flexDirection: "row-reverse" },
  bubble: {
    maxWidth: "78%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderBottomLeftRadius: 4,
  },
  bubbleMe: {
    backgroundColor: C.tint, borderColor: "transparent",
    borderBottomLeftRadius: 18, borderBottomRightRadius: 4,
  },
  bubbleBot: {},
  text: { color: C.text, fontSize: 14, lineHeight: 20 },
  textMe: { color: "#fff" },
  time: { color: C.textMuted, fontSize: 10, marginTop: 4, textAlign: "right" },
  timeMe: { color: "rgba(255,255,255,0.7)" },
});

const av = StyleSheet.create({
  circle: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: "center", justifyContent: "center",
  },
});
