import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useNotifications, type AppNotification } from "@/contexts/NotificationsContext";

const C = Colors.dark;

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

const TYPE_ICON: Record<AppNotification["type"], keyof typeof Feather.glyphMap> = {
  admin_broadcast: "bell",
  like: "heart",
  comment: "message-circle",
  system: "info",
  message: "send",
  follow: "user-plus",
  marketplace: "shopping-bag",
  live: "video",
};

const TYPE_COLOR: Record<AppNotification["type"], string> = {
  admin_broadcast: C.tint,
  like: C.like,
  comment: C.success,
  system: C.warning,
  message: C.tint,
  follow: C.tintSecondary,
  marketplace: C.warning,
  live: C.like,
};

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const { notifications, markAllRead, markRead } = useNotifications();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const renderItem = ({ item }: { item: AppNotification }) => (
    <TouchableOpacity
      style={[styles.card, !item.read && styles.cardUnread]}
      activeOpacity={0.8}
      onPress={() => markRead(item.id)}
    >
      <View style={[styles.iconCircle, { backgroundColor: TYPE_COLOR[item.type] + "22" }]}>
        <Feather name={TYPE_ICON[item.type]} size={18} color={TYPE_COLOR[item.type]} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.text}>{item.body}</Text>
        <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
      </View>
      {!item.read && <View style={styles.dot} />}
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { paddingBottom: Platform.OS === "web" ? 34 : 0 }]}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <TouchableOpacity
          onPress={markAllRead}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.markAllText}>Mark all read</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="bell-off" size={40} color={C.textMuted} />
            <Text style={styles.emptyText}>No notifications yet</Text>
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
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: {
    flex: 1,
    color: C.text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  markAllText: { color: C.tint, fontSize: 13, fontWeight: "600" },
  list: { padding: 14, paddingBottom: 40 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: C.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.border,
    gap: 12,
  },
  cardUnread: {
    borderColor: C.tint + "44",
    backgroundColor: C.tint + "08",
  },
  empty: {
    alignItems: "center",
    paddingVertical: 80,
    gap: 10,
  },
  emptyText: {
    color: C.textMuted,
    fontSize: 15,
    fontWeight: "500",
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: 3 },
  title: { color: C.text, fontSize: 14, fontWeight: "700" },
  text: { color: C.textSecondary, fontSize: 13, lineHeight: 19 },
  time: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.tint,
    marginTop: 6,
  },
});
