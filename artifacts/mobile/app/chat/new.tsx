import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useChat, type ChatUser } from "@/contexts/ChatContext";

const C = Colors.dark;

export default function NewChatScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { users, refreshUsers, startConversation, onlineUserIds } = useChat();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ChatUser[]>([]);
  const [groupName, setGroupName] = useState("");
  const [isGroup, setIsGroup] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    refreshUsers();
  }, [refreshUsers]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return users;
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
    );
  }, [users, search]);

  const toggle = (u: ChatUser) => {
    if (isGroup) {
      setSelected((s) =>
        s.some((x) => x.id === u.id) ? s.filter((x) => x.id !== u.id) : [...s, u]
      );
    } else {
      // Direct: start immediately
      handleStart([u]);
    }
  };

  const handleStart = async (people?: ChatUser[]) => {
    const list = people || selected;
    if (list.length === 0) return;
    setCreating(true);
    const conv = await startConversation(
      list.map((p) => p.id),
      isGroup,
      isGroup ? groupName.trim() || "New group" : undefined
    );
    setCreating(false);
    if (conv) {
      router.replace(`/chat/${conv.id}`);
    }
  };

  if (!user) return null;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="close" size={24} color={C.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isGroup ? "New group" : "New chat"}</Text>
        <TouchableOpacity onPress={() => setIsGroup((g) => !g)} style={styles.toggleBtn}>
          <Ionicons
            name={isGroup ? "person" : "people"}
            size={20}
            color={C.tint}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={C.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search people"
          placeholderTextColor={C.textMuted}
          style={styles.searchInput}
        />
      </View>

      {isGroup && (
        <View style={styles.groupNameWrap}>
          <Ionicons name="pencil" size={16} color={C.textMuted} />
          <TextInput
            value={groupName}
            onChangeText={setGroupName}
            placeholder="Group name"
            placeholderTextColor={C.textMuted}
            style={styles.groupNameInput}
          />
        </View>
      )}

      {isGroup && selected.length > 0 && (
        <View style={styles.chips}>
          {selected.map((s) => (
            <View key={s.id} style={styles.chip}>
              <Text style={styles.chipText}>{s.name}</Text>
              <TouchableOpacity onPress={() => toggle(s)}>
                <Ionicons name="close" size={14} color={C.text} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ paddingBottom: 120 }}
        renderItem={({ item }) => {
          const isOnline = onlineUserIds.has(item.id);
          const isSelected = selected.some((s) => s.id === item.id);
          const initial = item.name.charAt(0).toUpperCase();
          return (
            <TouchableOpacity
              style={styles.userRow}
              activeOpacity={0.7}
              onPress={() => toggle(item)}
            >
              <View style={styles.avatarWrap}>
                {item.avatar ? (
                  <Image source={{ uri: item.avatar }} style={styles.avatar} />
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
              <View style={styles.userBody}>
                <Text style={styles.userName}>{item.name}</Text>
                <Text style={styles.userHandle}>@{item.username}</Text>
              </View>
              {isGroup && (
                <View style={[styles.checkbox, isSelected && styles.checkboxOn]}>
                  {isSelected && <Ionicons name="checkmark" size={14} color="#fff" />}
                </View>
              )}
              {!isGroup && (
                <Ionicons name="chevron-forward" size={20} color={C.textMuted} />
              )}
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No users found</Text>
            <Text style={styles.emptyHint}>
              Other Mbgramme users will appear here once they sign in
            </Text>
          </View>
        }
      />

      {isGroup && selected.length > 0 && (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity
            style={styles.createBtn}
            onPress={() => handleStart()}
            disabled={creating}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={["#4F8EF7", "#7B61FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.createBtnGrad}
            >
              {creating ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="checkmark" size={20} color="#fff" />
                  <Text style={styles.createBtnText}>
                    Create group ({selected.length})
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: C.text, fontSize: 18, fontWeight: "700" },
  toggleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(79,142,247,0.12)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(79,142,247,0.3)",
  },
  searchWrap: {
    marginHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: C.inputBackground,
    borderWidth: 1,
    borderColor: C.border,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15 },
  groupNameWrap: {
    marginHorizontal: 16,
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: C.inputBackground,
    borderWidth: 1,
    borderColor: C.border,
  },
  groupNameInput: { flex: 1, color: C.text, fontSize: 15 },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: "rgba(79,142,247,0.18)",
    borderWidth: 1,
    borderColor: "rgba(79,142,247,0.4)",
  },
  chipText: { color: C.text, fontSize: 13, fontWeight: "600" },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 12,
  },
  avatarWrap: { position: "relative" },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  onlineDot: {
    position: "absolute",
    bottom: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: C.background,
  },
  userBody: { flex: 1 },
  userName: { color: C.text, fontSize: 15, fontWeight: "600" },
  userHandle: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: {
    backgroundColor: C.tint,
    borderColor: C.tint,
  },
  empty: { paddingTop: 80, alignItems: "center", gap: 6, paddingHorizontal: 40 },
  emptyText: { color: C.text, fontSize: 16, fontWeight: "600" },
  emptyHint: { color: C.textMuted, fontSize: 13, textAlign: "center" },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: C.background,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  createBtn: { borderRadius: 28, overflow: "hidden" },
  createBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
  },
  createBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
