import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Image,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useChat, type Conversation } from "@/contexts/ChatContext";
import { api } from "@/lib/api";

const C = Colors.dark;

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "now";
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return d.toLocaleDateString();
}

function getOther(conv: Conversation, myId: string) {
  if (conv.isGroup) return null;
  return conv.participants.find((p) => p.id !== myId);
}

type StoredMessage = {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  is_read: boolean | null;
  created_at: string;
};

export default function MessagesScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { conversations, refreshConversations, ready, onlineUserIds } = useChat();
  const [refreshing, setRefreshing] = useState(false);
  const [storedMessages, setStoredMessages] = useState<StoredMessage[]>([]);

  const refreshStoredMessages = useCallback(async () => {
    if (!user?.id) return;
    try {
      const response = await api<{ messages: StoredMessage[] }>(
        `/sb/messages?userId=${encodeURIComponent(user.id)}`
      );
      setStoredMessages(response.messages ?? []);
    } catch {
      setStoredMessages([]);
    }
  }, [user?.id]);

  useEffect(() => {
    if (ready) refreshConversations();
    refreshStoredMessages();
  }, [ready, refreshConversations, refreshStoredMessages]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshConversations(), refreshStoredMessages()]);
    setRefreshing(false);
  }, [refreshConversations, refreshStoredMessages]);

  const topPad = Platform.OS === "ios" ? insets.top : insets.top + 8;

  if (!user) return null;

  const renderItem = ({ item }: { item: Conversation }) => {
    const other = getOther(item, user.id);
    const title = item.isGroup ? item.name || "Group" : other?.name || "Unknown";
    const subtitle = item.lastMessage
      ? item.lastMessage.kind === "image"
        ? "📷 Photo"
        : item.lastMessage.kind === "video"
          ? "🎥 Video"
          : item.lastMessage.kind === "file"
            ? `📎 ${item.lastMessage.mediaName || "File"}`
            : item.lastMessage.body
      : "Start a conversation";
    const isOnline = other ? onlineUserIds.has(other.id) : false;
    const initial = (title || "?").charAt(0).toUpperCase();

    return (
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.7}
        onPress={() => router.push(`/chat/${item.id}`)}
      >
        <View style={styles.avatarWrap}>
          {other?.avatar ? (
            <Image source={{ uri: other.avatar }} style={styles.avatar} />
          ) : (
            <LinearGradient
              colors={["#4F8EF7", "#7B61FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.avatar}
            >
              <Text style={styles.avatarText}>{initial}</Text>
            </LinearGradient>
          )}
          {isOnline && <View style={styles.onlineDot} />}
        </View>
        <View style={styles.rowBody}>
          <View style={styles.rowTopLine}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.rowTime}>
              {formatTime(item.lastMessage?.createdAt || item.lastMessageAt)}
            </Text>
          </View>
          <View style={styles.rowBottomLine}>
            <Text
              style={[styles.rowSubtitle, item.unreadCount > 0 && styles.rowSubtitleUnread]}
              numberOfLines={1}
            >
              {item.lastMessage?.nonce ? "🔒 " : ""}{subtitle}
            </Text>
            {item.unreadCount > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {item.unreadCount > 99 ? "99+" : item.unreadCount}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Messages</Text>
        <View style={styles.headerActions}>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: ready ? "rgba(34,197,94,0.15)" : "rgba(245,158,11,0.15)" },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: ready ? "#22C55E" : "#F59E0B" },
              ]}
            />
            <Text style={[styles.statusText, { color: ready ? "#22C55E" : "#F59E0B" }]}>
              {ready ? "Live" : "Offline"}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => router.push("/chat/new")}
            activeOpacity={0.7}
          >
            <LinearGradient
              colors={["#4F8EF7", "#7B61FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconBtnGrad}
            >
              <Ionicons name="add" size={22} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.tint}
          />
        }
        ListHeaderComponent={
          storedMessages.length > 0 ? (
            <View style={styles.storedSection}>
              <View style={styles.storedHeader}>
                <View>
                  <Text style={styles.storedTitle}>Stored messages</Text>
                  <Text style={styles.storedHint}>Synced from Supabase</Text>
                </View>
                <Ionicons name="server-outline" size={18} color={C.textMuted} />
              </View>
              {storedMessages.slice(-5).reverse().map((message) => (
                <View key={message.id} style={styles.storedRow}>
                  <View style={styles.storedIcon}>
                    <Ionicons name="mail-outline" size={18} color={C.tint} />
                  </View>
                  <View style={styles.storedBody}>
                    <Text style={styles.storedLabel}>
                      Message record
                    </Text>
                    <Text style={styles.storedContent} numberOfLines={2}>{message.content}</Text>
                  </View>
                  <Text style={styles.rowTime}>{formatTime(message.created_at)}</Text>
                </View>
              ))}
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="chatbubbles-outline" size={44} color={C.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>No conversations yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap the + button to start a private end-to-end encrypted chat
            </Text>
            <TouchableOpacity
              style={styles.emptyCta}
              onPress={() => router.push("/chat/new")}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={["#4F8EF7", "#7B61FF"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.emptyCtaGrad}
              >
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={styles.emptyCtaText}>Start a chat</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: { color: C.text, fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 11, fontWeight: "700" },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: "hidden",
    shadowColor: "#7B61FF",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  iconBtnGrad: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  avatarWrap: { position: "relative" },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceElevated,
  },
  avatarText: { color: "#fff", fontSize: 22, fontWeight: "700" },
  onlineDot: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#22C55E",
    borderWidth: 2.5,
    borderColor: C.background,
  },
  rowBody: { flex: 1, gap: 4 },
  rowTopLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowTitle: { color: C.text, fontSize: 16, fontWeight: "700", flex: 1 },
  rowTime: { color: C.textMuted, fontSize: 12, fontWeight: "500" },
  rowBottomLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowSubtitle: { color: C.textSecondary, fontSize: 14, flex: 1 },
  rowSubtitleUnread: { color: C.text, fontWeight: "600" },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.tint,
  },
  unreadBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  empty: { alignItems: "center", paddingTop: 120, paddingHorizontal: 40, gap: 12 },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.04)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  emptyTitle: { color: C.text, fontSize: 18, fontWeight: "700", marginTop: 8 },
  emptySubtitle: { color: C.textSecondary, fontSize: 14, textAlign: "center", lineHeight: 20 },
  emptyCta: { marginTop: 16, borderRadius: 24, overflow: "hidden" },
  emptyCtaGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  emptyCtaText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  storedSection: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
  },
  storedHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  storedTitle: { color: C.text, fontSize: 14, fontWeight: "800" },
  storedHint: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  storedRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.05)" },
  storedIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(79,142,247,0.12)", alignItems: "center", justifyContent: "center" },
  storedBody: { flex: 1, gap: 3 },
  storedLabel: { color: C.textSecondary, fontSize: 11, fontWeight: "700" },
  storedContent: { color: C.text, fontSize: 13, lineHeight: 18 },
});
