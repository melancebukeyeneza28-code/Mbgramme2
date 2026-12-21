import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useChat } from "@/contexts/ChatContext";

const C = Colors.dark;

export interface ProfileTarget {
  id: string;
  name: string;
  username?: string;
  avatar?: string;
}

interface Props {
  target: ProfileTarget | null;
  onClose: () => void;
}

export function ProfileActionSheet({ target, onClose }: Props) {
  const { user, blockUser, unblockUser, isBlocked } = useAuth();
  const { startConversation } = useChat();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  if (!target) return null;
  const isMe = user?.id === target.id;
  const blocked = isBlocked(target.id);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1400);
  };

  const handleCopy = async () => {
    setBusy("copy");
    try {
      await Clipboard.setStringAsync(target.username || target.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast("Profile ID copied");
    } finally {
      setBusy(null);
    }
  };

  const handleViewPosts = () => {
    onClose();
    router.push(`/profile/${target.id}`);
  };

  const handleMessage = async () => {
    if (isMe) return;
    setBusy("message");
    try {
      const conv = await startConversation([target.id]);
      onClose();
      if (conv) router.push(`/chat/${conv.id}`);
    } finally {
      setBusy(null);
    }
  };

  const handleBlock = async () => {
    if (isMe) return;
    if (blocked) {
      await unblockUser(target.id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      showToast("User unblocked");
    } else {
      await blockUser(target.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      showToast("User blocked");
    }
    setTimeout(onClose, 600);
  };

  const initials = target.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            {target.avatar ? (
              <Image source={{ uri: target.avatar }} style={styles.avatar} />
            ) : (
              <LinearGradient
                colors={[C.tint, C.tintSecondary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.avatar}
              >
                <Text style={styles.avatarText}>{initials}</Text>
              </LinearGradient>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{target.name}</Text>
              {target.username ? (
                <Text style={styles.username} numberOfLines={1}>@{target.username}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.divider} />

          <ActionRow
            icon="copy-outline"
            color={C.tint}
            label="Copy Profile ID"
            onPress={handleCopy}
            loading={busy === "copy"}
          />
          <ActionRow
            icon="grid-outline"
            color={C.tintSecondary}
            label="See Publications"
            onPress={handleViewPosts}
          />
          {!isMe && (
            <ActionRow
              icon="chatbubble-ellipses-outline"
              color="#22C55E"
              label="Private Message"
              onPress={handleMessage}
              loading={busy === "message"}
            />
          )}
          {!isMe && (
            <ActionRow
              icon={blocked ? "checkmark-circle-outline" : "ban-outline"}
              color="#EF4444"
              label={blocked ? "Unblock User" : "Block User"}
              onPress={handleBlock}
              danger={!blocked}
            />
          )}

          <View style={styles.divider} />
          <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.cancelText}>Close</Text>
          </TouchableOpacity>

          {toast && (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={14} color="#22C55E" />
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ActionRow({
  icon,
  color,
  label,
  onPress,
  loading,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  onPress: () => void;
  loading?: boolean;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.7}
      disabled={loading}
    >
      <View style={[styles.iconWrap, { backgroundColor: color + "22" }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.rowLabel, danger && { color: "#EF4444" }]}>
        {loading ? "Working…" : label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
    padding: Platform.OS === "ios" ? 14 : 10,
  },
  sheet: {
    backgroundColor: C.surfaceElevated,
    borderRadius: 18,
    padding: 8,
    paddingBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  name: { color: C.text, fontSize: 16, fontWeight: "700" },
  username: { color: C.textMuted, fontSize: 13, marginTop: 2 },
  divider: { height: 1, backgroundColor: C.border, marginVertical: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { color: C.text, fontSize: 15, fontWeight: "600" },
  cancelBtn: { alignItems: "center", paddingVertical: 12 },
  cancelText: { color: C.textMuted, fontSize: 15, fontWeight: "600" },
  toast: {
    position: "absolute",
    top: -44,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.surface,
    borderColor: C.border,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  toastText: { color: C.text, fontSize: 12, fontWeight: "600" },
});
