import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { api, mediaUrl } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCall } from "@/contexts/CallContext";
import { useChat, type ChatMessage } from "@/contexts/ChatContext";
import { LinearGradient as LG } from "expo-linear-gradient";

const C = Colors.dark;

function formatBubbleTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = String(id || "");
  const { user } = useAuth();
  const {
    conversations,
    messagesByConv,
    typingByConv,
    onlineUserIds,
    loadMessages,
    sendMessage,
    deleteMessage,
    setTyping,
    markAsRead,
    joinConversation,
    leaveConversation,
    setActiveConversationId,
  } = useChat();
  const { startCall } = useCall();

  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [actionMsg, setActionMsg] = useState<ChatMessage | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [copyHint, setCopyHint] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const conv = conversations.find((c) => c.id === conversationId);
  const messages = messagesByConv[conversationId] || [];
  const typingUsers = Array.from(typingByConv[conversationId] || []).filter(
    (u) => u !== user?.id
  );
  const other = conv && !conv.isGroup ? conv.participants.find((p) => p.id !== user?.id) : null;
  const headerTitle = conv?.isGroup
    ? conv.name || "Group"
    : other?.name || "Chat";
  const isOnline = other ? onlineUserIds.has(other.id) : false;

  useEffect(() => {
    if (!conversationId) return;
    joinConversation(conversationId);
    loadMessages(conversationId);
    markAsRead(conversationId);
    setActiveConversationId(conversationId);
    return () => {
      leaveConversation(conversationId);
      setActiveConversationId(null);
    };
  }, [conversationId, joinConversation, leaveConversation, loadMessages, markAsRead, setActiveConversationId]);

  // Auto-scroll
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    }
  }, [messages.length]);

  // Mark read when new incoming arrives
  useEffect(() => {
    if (messages.length > 0 && messages[messages.length - 1]?.senderId !== user?.id) {
      markAsRead(conversationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  const handleChangeText = useCallback(
    (val: string) => {
      setText(val);
      setTyping(conversationId, true);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        setTyping(conversationId, false);
      }, 2000);
    },
    [conversationId, setTyping]
  );

  const handleSend = useCallback(async () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    setTyping(conversationId, false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const reply = replyTo;
    setReplyTo(null);
    await sendMessage(conversationId, body, { replyTo: reply });
  }, [text, conversationId, sendMessage, setTyping, replyTo]);

  const handlePickImage = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const asset = res.assets[0];
      const dataUrl = `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`;
      const uploaded = await api<{ url: string; name: string; kind: string }>("/upload", {
        method: "POST",
        body: JSON.stringify({ dataUrl, name: asset.fileName || "photo.jpg", kind: "image" }),
      });
      await sendMessage(conversationId, "📷 Photo", {
        kind: "image",
        mediaUrl: uploaded.url,
        mediaName: uploaded.name,
        replyTo,
      });
      setReplyTo(null);
    } catch {
      // ignore
    } finally {
      setUploading(false);
    }
  }, [conversationId, sendMessage, replyTo]);

  const handleStartCall = useCallback(
    (kind: "audio" | "video") => {
      if (!other || !user) return;
      startCall({ id: other.id, name: other.name }, conversationId, kind);
    },
    [other, user, conversationId, startCall]
  );

  const openMessageActions = (m: ChatMessage) => {
    if (m.deleted) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActionMsg(m);
  };

  const handleReply = () => {
    if (actionMsg) setReplyTo(actionMsg);
    setActionMsg(null);
  };

  const handleCopy = async () => {
    if (actionMsg && actionMsg.kind === "text") {
      await Clipboard.setStringAsync(actionMsg.body);
      setCopyHint(true);
      setTimeout(() => setCopyHint(false), 1500);
    }
    setActionMsg(null);
  };

  const handleDelete = async () => {
    if (actionMsg) {
      await deleteMessage(conversationId, actionMsg.id);
    }
    setActionMsg(null);
  };

  const renderItem = ({ item, index }: { item: ChatMessage; index: number }) => {
    const isMine = item.senderId === user?.id;
    const prev = messages[index - 1];
    const showAvatar = !isMine && (!prev || prev.senderId !== item.senderId);
    const sender = !isMine ? conv?.participants.find((p) => p.id === item.senderId) : null;
    const isLastMine =
      isMine && index === messages.length - 1 && !!item.reads && item.reads.length > 0;

    return (
      <Pressable
        onLongPress={() => openMessageActions(item)}
        onPress={() => openMessageActions(item)}
        delayLongPress={250}
        style={[
          styles.msgRow,
          isMine ? styles.msgRowMine : styles.msgRowTheirs,
        ]}
      >
        {!isMine && (
          <View style={styles.msgAvatar}>
            {showAvatar &&
              (sender?.avatar ? (
                <Image source={{ uri: sender.avatar }} style={styles.msgAvatarImg} />
              ) : (
                <LinearGradient
                  colors={["#4F8EF7", "#7B61FF"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.msgAvatarImg}
                >
                  <Text style={styles.msgAvatarText}>
                    {(sender?.name || "?").charAt(0).toUpperCase()}
                  </Text>
                </LinearGradient>
              ))}
          </View>
        )}
        <View style={[styles.bubbleCol, isMine && { alignItems: "flex-end" }]}>
          {!isMine && conv?.isGroup && showAvatar && (
            <Text style={styles.senderName}>{sender?.name || "Unknown"}</Text>
          )}
          {item.replyToPreview && !item.deleted && (
            <View style={[styles.replyChip, isMine && styles.replyChipMine]}>
              <View style={[styles.replyBar, isMine && { backgroundColor: "#fff" }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.replyName, isMine && { color: "#fff" }]} numberOfLines={1}>
                  {item.replyToPreview.senderName}
                </Text>
                <Text
                  style={[styles.replyBody, isMine && { color: "rgba(255,255,255,0.85)" }]}
                  numberOfLines={1}
                >
                  {item.replyToPreview.body}
                </Text>
              </View>
            </View>
          )}
          {isMine ? (
            <LinearGradient
              colors={item.deleted ? ["#2A2A38", "#2A2A38"] : ["#4F8EF7", "#7B61FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.bubble, styles.bubbleMine, item.failed && styles.bubbleFailed]}
            >
              {item.deleted ? (
                <Text style={styles.bubbleDeleted}>🚫 Message deleted</Text>
              ) : item.kind === "image" && item.mediaUrl ? (
                <Image source={{ uri: mediaUrl(item.mediaUrl) }} style={styles.bubbleImage} />
              ) : (
                <Text style={styles.bubbleTextMine}>{item.body}</Text>
              )}
            </LinearGradient>
          ) : (
            <View style={[styles.bubble, styles.bubbleTheirs, item.deleted && styles.bubbleDeletedTheirs]}>
              {item.deleted ? (
                <Text style={styles.bubbleDeleted}>🚫 Message deleted</Text>
              ) : item.kind === "image" && item.mediaUrl ? (
                <Image source={{ uri: mediaUrl(item.mediaUrl) }} style={styles.bubbleImage} />
              ) : (
                <Text style={styles.bubbleTextTheirs}>{item.body}</Text>
              )}
            </View>
          )}
          <View style={styles.metaRow}>
            <Text style={styles.metaTime}>{formatBubbleTime(item.createdAt)}</Text>
            {isMine && item.pending && (
              <Ionicons name="time-outline" size={12} color={C.textMuted} />
            )}
            {isMine && item.failed && (
              <Ionicons name="alert-circle" size={12} color="#FF4444" />
            )}
            {isMine && !item.pending && !item.failed && !item.deleted && (
              <Ionicons
                name={isLastMine ? "checkmark-done" : "checkmark"}
                size={14}
                color={isLastMine ? "#4F8EF7" : C.textMuted}
              />
            )}
          </View>
        </View>
      </Pressable>
    );
  };

  const subtitleText = useMemo(() => {
    if (typingUsers.length > 0) {
      if (conv?.isGroup) {
        const names = typingUsers
          .map((u) => conv.participants.find((p) => p.id === u)?.name || "Someone")
          .join(", ");
        return `${names} typing…`;
      }
      return "typing…";
    }
    if (other) return isOnline ? "Online" : "Offline";
    if (conv?.isGroup) return `${conv.participants.length} members`;
    return "";
  }, [typingUsers, conv, other, isOnline]);

  if (!user) return null;

  const canCall = !!other;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 4 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.headerAvatarWrap}>
            {other?.avatar ? (
              <Image source={{ uri: other.avatar }} style={styles.headerAvatar} />
            ) : (
              <LinearGradient
                colors={["#4F8EF7", "#7B61FF"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.headerAvatar}
              >
                <Text style={styles.headerAvatarText}>
                  {headerTitle.charAt(0).toUpperCase()}
                </Text>
              </LinearGradient>
            )}
            {isOnline && <View style={styles.headerOnlineDot} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {headerTitle}
            </Text>
            <View style={styles.headerSubRow}>
              {conv && !conv.isGroup && (
                <Ionicons name="lock-closed" size={10} color="#22C55E" />
              )}
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {subtitleText}
              </Text>
            </View>
          </View>
        </View>
        {canCall && (
          <>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => handleStartCall("audio")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="call-outline" size={20} color={C.tint} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => handleStartCall("video")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="videocam-outline" size={22} color={C.tint} />
            </TouchableOpacity>
          </>
        )}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12, paddingTop: 8 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View style={styles.emptyChat}>
              <View style={styles.lockIconWrap}>
                <Ionicons name="lock-closed" size={28} color="#22C55E" />
              </View>
              <Text style={styles.emptyChatTitle}>End-to-end encrypted</Text>
              <Text style={styles.emptyChatSub}>
                Only you and {conv?.isGroup ? "members" : other?.name || "the recipient"}{" "}
                can read what is sent
              </Text>
            </View>
          }
        />

        {replyTo && (
          <View style={styles.replyBar2}>
            <View style={styles.replyBar2Bar} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyBar2Title}>
                Replying to {replyTo.senderId === user.id ? "yourself" : conv?.participants.find((p) => p.id === replyTo.senderId)?.name || "Someone"}
              </Text>
              <Text style={styles.replyBar2Body} numberOfLines={1}>
                {replyTo.body}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={18} color={C.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        {copyHint && (
          <View style={styles.toast}>
            <Ionicons name="checkmark-circle" size={14} color="#22C55E" />
            <Text style={styles.toastText}>Copied to clipboard</Text>
          </View>
        )}

        <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
          <TouchableOpacity
            style={styles.attachBtn}
            onPress={handlePickImage}
            disabled={uploading}
          >
            {uploading ? (
              <ActivityIndicator color={C.tint} />
            ) : (
              <Ionicons name="image-outline" size={22} color={C.tint} />
            )}
          </TouchableOpacity>
          <View style={styles.inputWrap}>
            <TextInput
              value={text}
              onChangeText={handleChangeText}
              placeholder="Message"
              placeholderTextColor={C.textMuted}
              style={styles.input}
              multiline
              maxLength={2000}
            />
          </View>
          <TouchableOpacity
            style={styles.sendBtn}
            onPress={handleSend}
            disabled={!text.trim()}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={text.trim() ? ["#4F8EF7", "#7B61FF"] : ["#2A2A38", "#2A2A38"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.sendBtnGrad}
            >
              <Ionicons name="send" size={18} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* ── Floating call PIP — shown when call is minimized ─────────────── */}
      <CallPip />

      {/* Message action sheet */}
      <Modal visible={!!actionMsg} transparent animationType="fade" onRequestClose={() => setActionMsg(null)}>
        <Pressable style={styles.actionBackdrop} onPress={() => setActionMsg(null)}>
          <Pressable style={styles.actionSheet} onPress={(e) => e.stopPropagation()}>
            {actionMsg && (
              <View style={styles.actionPreview}>
                <Text style={styles.actionPreviewText} numberOfLines={2}>
                  {actionMsg.kind === "image" ? "📷 Photo" : actionMsg.body}
                </Text>
              </View>
            )}
            <TouchableOpacity style={styles.actionBtn} onPress={handleReply} activeOpacity={0.7}>
              <View style={[styles.actionIconWrap, { backgroundColor: C.tint + "22" }]}>
                <Ionicons name="arrow-undo" size={18} color={C.tint} />
              </View>
              <Text style={styles.actionLabel}>Reply</Text>
            </TouchableOpacity>
            {actionMsg?.kind === "text" && (
              <TouchableOpacity style={styles.actionBtn} onPress={handleCopy} activeOpacity={0.7}>
                <View style={[styles.actionIconWrap, { backgroundColor: C.tintSecondary + "22" }]}>
                  <Ionicons name="copy" size={18} color={C.tintSecondary} />
                </View>
                <Text style={styles.actionLabel}>Copy text</Text>
              </TouchableOpacity>
            )}
            {actionMsg?.senderId === user.id && (
              <TouchableOpacity style={styles.actionBtn} onPress={handleDelete} activeOpacity={0.7}>
                <View style={[styles.actionIconWrap, { backgroundColor: "#EF444422" }]}>
                  <Ionicons name="trash" size={18} color="#EF4444" />
                </View>
                <Text style={[styles.actionLabel, { color: "#EF4444" }]}>Delete</Text>
              </TouchableOpacity>
            )}
            <View style={styles.actionDivider} />
            <TouchableOpacity style={styles.actionCancel} onPress={() => setActionMsg(null)} activeOpacity={0.7}>
              <Text style={styles.actionCancelText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/* ── Floating PIP widget (shown when call is minimized) ──────────────────── */
function CallPip() {
  const { status, peer, kind, isMinimized, setMinimized } = useCall();
  if (!isMinimized || status === "idle" || status === "ended") return null;
  const peerName = peer?.name ?? "Unknown";
  const initial  = peerName.charAt(0).toUpperCase();
  const label    = status === "in-call" ? "In call" : status === "outgoing" ? "Calling…" : "Incoming call";
  return (
    <View style={pipSt.pip}>
      <LG colors={["#1A1235", "#0A0E1A"]} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} />
      <View style={pipSt.row}>
        <LG colors={[C.tint, C.tintSecondary]} style={pipSt.avatar}>
          <Text style={pipSt.avatarText}>{initial}</Text>
        </LG>
        <View style={{ flex: 1 }}>
          <Text style={pipSt.name} numberOfLines={1}>{peerName}</Text>
          <Text style={pipSt.status}>{label}</Text>
        </View>
        <TouchableOpacity style={pipSt.expandBtn} onPress={() => setMinimized(false)} activeOpacity={0.85}>
          <Ionicons name={kind === "video" ? "videocam" : "call"} size={16} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={pipSt.closeBtn} onPress={() => setMinimized(false)} activeOpacity={0.85}>
          <Ionicons name="chevron-up" size={16} color="rgba(255,255,255,0.7)" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const pipSt = StyleSheet.create({
  pip: {
    position: "absolute", bottom: 80, right: 12, left: 12,
    borderRadius: 18, overflow: "hidden",
    borderWidth: 1, borderColor: "rgba(123,97,255,0.35)",
    shadowColor: "#7B61FF", shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 12, elevation: 10,
  },
  row:    { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 14, gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  name:   { color: "#fff", fontSize: 14, fontWeight: "700" },
  status: { color: "rgba(255,255,255,0.55)", fontSize: 11 },
  expandBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: C.tint, alignItems: "center", justifyContent: "center",
  },
  closeBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center",
  },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 10,
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
  },
  headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerAvatarWrap: { position: "relative" },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatarText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  headerOnlineDot: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: C.background,
  },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: "700" },
  headerSubRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  headerSubtitle: { color: C.textSecondary, fontSize: 12 },
  msgRow: {
    flexDirection: "row",
    marginBottom: 6,
    paddingHorizontal: 4,
    gap: 6,
  },
  msgRowMine: { justifyContent: "flex-end" },
  msgRowTheirs: { justifyContent: "flex-start" },
  msgAvatar: { width: 28, alignItems: "center" },
  msgAvatarImg: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  msgAvatarText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  bubbleCol: { maxWidth: "78%", gap: 3 },
  senderName: { color: C.textSecondary, fontSize: 11, marginLeft: 12, marginBottom: 2 },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
    minHeight: 34,
    justifyContent: "center",
  },
  bubbleMine: {
    borderTopRightRadius: 6,
    shadowColor: "#4F8EF7",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  bubbleTheirs: {
    backgroundColor: C.surfaceElevated,
    borderTopLeftRadius: 6,
    borderWidth: 1,
    borderColor: C.border,
  },
  bubbleDeletedTheirs: { backgroundColor: "rgba(120,120,140,0.1)" },
  bubbleDeleted: { color: "rgba(255,255,255,0.6)", fontStyle: "italic", fontSize: 13 },
  bubbleFailed: { opacity: 0.5 },
  bubbleTextMine: { color: "#fff", fontSize: 15, lineHeight: 20 },
  bubbleTextTheirs: { color: C.text, fontSize: 15, lineHeight: 20 },
  bubbleImage: {
    width: 220,
    height: 220,
    borderRadius: 12,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 4,
  },
  metaTime: { color: C.textMuted, fontSize: 10 },
  replyChip: {
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: "rgba(79,142,247,0.1)",
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 8,
    gap: 8,
    maxWidth: "100%",
  },
  replyChipMine: {
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  replyBar: {
    width: 3,
    backgroundColor: C.tint,
    borderRadius: 2,
  },
  replyName: { color: C.tint, fontSize: 11, fontWeight: "700" },
  replyBody: { color: C.textSecondary, fontSize: 11, marginTop: 1 },
  replyBar2: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: C.border,
    gap: 10,
  },
  replyBar2Bar: { width: 3, alignSelf: "stretch", backgroundColor: C.tint, borderRadius: 2 },
  replyBar2Title: { color: C.tint, fontSize: 12, fontWeight: "700" },
  replyBar2Body: { color: C.textSecondary, fontSize: 12, marginTop: 1 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.surface,
    borderColor: C.border,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    alignSelf: "center",
    marginBottom: 8,
  },
  toastText: { color: C.text, fontSize: 12, fontWeight: "600" },
  emptyChat: { alignItems: "center", paddingTop: 80, paddingHorizontal: 40, gap: 8 },
  lockIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(34,197,94,0.1)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(34,197,94,0.25)",
  },
  emptyChatTitle: { color: C.text, fontSize: 16, fontWeight: "700", marginTop: 8 },
  emptyChatSub: { color: C.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 18 },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 8,
    backgroundColor: C.background,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(79,142,247,0.08)",
    borderWidth: 1,
    borderColor: "rgba(79,142,247,0.2)",
  },
  inputWrap: {
    flex: 1,
    backgroundColor: C.inputBackground,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
    paddingVertical: 6,
    minHeight: 40,
    maxHeight: 140,
  },
  input: { color: C.text, fontSize: 15, padding: 0, margin: 0 },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: "hidden",
  },
  sendBtnGrad: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  // Action sheet
  actionBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
    padding: 14,
  },
  actionSheet: {
    backgroundColor: C.surfaceElevated,
    borderRadius: 18,
    padding: 8,
    paddingBottom: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  actionPreview: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    marginBottom: 6,
  },
  actionPreviewText: { color: C.textMuted, fontSize: 13, fontStyle: "italic" },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: { color: C.text, fontSize: 15, fontWeight: "600" },
  actionDivider: { height: 1, backgroundColor: C.border, marginVertical: 6 },
  actionCancel: { paddingVertical: 12, alignItems: "center" },
  actionCancelText: { color: C.textMuted, fontSize: 15, fontWeight: "600" },
});
