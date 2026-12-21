import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth, type User } from "@/contexts/AuthContext";
import { useChat } from "@/contexts/ChatContext";
import { usePosts } from "@/contexts/PostsContext";
import { api } from "@/lib/api";

const C = Colors.dark;

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = String(id || "");
  const insets = useSafeAreaInsets();
  const { user: me, blockUser, unblockUser, isBlocked } = useAuth();
  const { posts } = usePosts();
  const { startConversation, onlineUserIds } = useChat();

  const [profile, setProfile]         = useState<User | null>(null);
  const [loading, setLoading]         = useState(true);
  const [following, setFollowing]     = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [opening, setOpening]         = useState(false);

  const topPad  = Platform.OS === "web" ? 67 : insets.top;
  const isMe    = me?.id === userId;
  const blocked = isBlocked(userId);
  const isOnline = onlineUserIds.has(userId);

  /* ── Load profile from API ──────────────────────────────────────────── */
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setLoading(true);

    const load = async () => {
      try {
        const data = await api<{ user: User }>(`/auth/profile/${userId}`);
        if (!alive) return;
        setProfile(data.user);
        setFollowerCount(data.user.followers ?? 0);
      } catch {
        // profile not found
      } finally {
        if (alive) setLoading(false);
      }
    };

    // Check follow status
    const checkFollow = async () => {
      if (!me) return;
      try {
        const data = await api<{ isFollowing: boolean }>(
          `/follows/status?followerId=${me.id}&followingId=${userId}`
        );
        if (alive) setFollowing(data.isFollowing);
      } catch {}
    };

    Promise.all([load(), checkFollow()]);
    return () => { alive = false; };
  }, [userId, me]);

  /* ── Posts by this user (from shared context, already from DB) ────── */
  const userPosts = useMemo(
    () => posts.filter((p) => p.userId === userId),
    [posts, userId]
  );

  /* ── Follow / Unfollow ──────────────────────────────────────────────── */
  const handleFollow = useCallback(async () => {
    if (!me || !profile) return;
    setFollowLoading(true);
    const wasFollowing = following;
    // Optimistic update
    setFollowing(!wasFollowing);
    setFollowerCount((n) => wasFollowing ? Math.max(0, n - 1) : n + 1);
    try {
      const data = await api<{ isFollowing: boolean }>("/follows/toggle", {
        method: "POST",
        body: JSON.stringify({ followerId: me.id, followingId: profile.id }),
      });
      setFollowing(data.isFollowing);
      setFollowerCount((n) => {
        // Correct to server truth
        if (data.isFollowing && wasFollowing) return n + 1;
        if (!data.isFollowing && !wasFollowing) return Math.max(0, n - 1);
        return n;
      });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // Revert on error
      setFollowing(wasFollowing);
      setFollowerCount((n) => wasFollowing ? n + 1 : Math.max(0, n - 1));
    } finally {
      setFollowLoading(false);
    }
  }, [me, profile, following]);

  /* ── Message ─────────────────────────────────────────────────────────── */
  const handleMessage = async () => {
    if (!profile || !me) return;
    setOpening(true);
    try {
      const conv = await startConversation([profile.id]);
      if (conv) router.replace(`/chat/${conv.id}`);
    } finally {
      setOpening(false);
    }
  };

  /* ── Block ───────────────────────────────────────────────────────────── */
  const handleToggleBlock = async () => {
    if (!profile || isMe) return;
    if (blocked) {
      await unblockUser(profile.id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      Alert.alert(
        "Block user",
        `Block @${profile.username}? Their posts and messages will be hidden.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Block", style: "destructive",
            onPress: async () => {
              await blockUser(profile.id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            },
          },
        ]
      );
    }
  };

  /* ── Copy username ───────────────────────────────────────────────────── */
  const handleCopyId = async () => {
    if (!profile) return;
    await Clipboard.setStringAsync(profile.username || profile.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert("Copied", "Profile handle copied to clipboard");
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={C.tint} size="large" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.container, { paddingTop: topPad + 20 }]}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={C.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          <Ionicons name="person-circle-outline" size={48} color={C.textMuted} />
          <Text style={styles.emptyText}>This account isn't available.</Text>
        </View>
      </View>
    );
  }

  const initials = profile.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <View style={styles.container}>
      <View style={[styles.headerBar, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>@{profile.username}</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={userPosts}
        keyExtractor={(p) => p.id}
        numColumns={3}
        contentContainerStyle={styles.gridContent}
        ListHeaderComponent={
          <View>
            {/* Hero */}
            <View style={styles.heroWrap}>
              <LinearGradient
                colors={[C.tint + "33", C.tintSecondary + "11"]}
                style={styles.heroGrad}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              />
              <View style={styles.avatarWrap}>
                {profile.avatar ? (
                  <Image source={{ uri: profile.avatar }} style={styles.avatar} />
                ) : (
                  <LinearGradient
                    colors={[C.tint, C.tintSecondary]}
                    style={styles.avatar}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                  >
                    <Text style={styles.avatarText}>{initials}</Text>
                  </LinearGradient>
                )}
                {isOnline && <View style={styles.onlineDot} />}
              </View>
            </View>

            {/* Profile body */}
            <View style={styles.profileBody}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{profile.name}</Text>
                {profile.isAdmin && (
                  <View style={styles.adminBadge}>
                    <Ionicons name="shield-checkmark" size={10} color={C.tint} />
                    <Text style={styles.adminBadgeText}>Admin</Text>
                  </View>
                )}
                {profile.kycStatus === "verified" && (
                  <View style={[styles.adminBadge, { backgroundColor: "#D97706" + "22", borderColor: "#D97706" + "55" }]}>
                    <Ionicons name="star" size={10} color="#D97706" />
                    <Text style={[styles.adminBadgeText, { color: "#D97706" }]}>Gold</Text>
                  </View>
                )}
              </View>
              <Text style={styles.handle}>@{profile.username}</Text>
              {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

              {/* Stats */}
              <View style={styles.stats}>
                <View style={styles.statItem}>
                  <Text style={styles.statNumber}>{userPosts.length}</Text>
                  <Text style={styles.statLabel}>Posts</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statItem}>
                  <Text style={styles.statNumber}>{followerCount}</Text>
                  <Text style={styles.statLabel}>Followers</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statItem}>
                  <Text style={styles.statNumber}>{profile.following ?? 0}</Text>
                  <Text style={styles.statLabel}>Following</Text>
                </View>
              </View>

              {/* Action buttons (only for others) */}
              {!isMe && (
                <>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.followBtn}
                      onPress={handleFollow}
                      disabled={followLoading}
                      activeOpacity={0.85}
                    >
                      <LinearGradient
                        colors={following ? [C.surface, C.surface] : [C.tint, C.tintSecondary]}
                        style={[styles.followGrad, following && styles.followGradOutline]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                      >
                        {followLoading ? (
                          <ActivityIndicator size="small" color={following ? C.text : "#fff"} />
                        ) : (
                          <>
                            <Ionicons
                              name={following ? "checkmark" : "person-add"}
                              size={15}
                              color={following ? C.text : "#fff"}
                            />
                            <Text style={[styles.followText, following && { color: C.text }]}>
                              {following ? "Following" : "Follow"}
                            </Text>
                          </>
                        )}
                      </LinearGradient>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.messageBtn}
                      onPress={handleMessage}
                      disabled={opening}
                      activeOpacity={0.85}
                    >
                      {opening ? (
                        <ActivityIndicator color={C.tint} />
                      ) : (
                        <>
                          <Ionicons name="chatbubble-ellipses" size={16} color={C.tint} />
                          <Text style={styles.messageText}>Message</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={styles.secondaryRow}>
                    <TouchableOpacity style={styles.secondaryBtn} onPress={handleCopyId} activeOpacity={0.8}>
                      <Ionicons name="copy-outline" size={14} color={C.textSecondary} />
                      <Text style={styles.secondaryText}>Copy ID</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, blocked && styles.secondaryBtnActive]}
                      onPress={handleToggleBlock}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={blocked ? "checkmark-circle-outline" : "ban-outline"}
                        size={14}
                        color={blocked ? "#22C55E" : "#EF4444"}
                      />
                      <Text style={[styles.secondaryText, { color: blocked ? "#22C55E" : "#EF4444" }]}>
                        {blocked ? "Unblock" : "Block"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* Posts grid header */}
              <View style={styles.postsHeader}>
                <Ionicons name="grid-outline" size={16} color={C.tint} />
                <Text style={styles.postsHeaderText}>
                  Posts ({userPosts.length})
                </Text>
              </View>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.gridItem}>
            {item.imageUri ? (
              <Image source={{ uri: item.imageUri }} style={styles.gridImage} resizeMode="cover" />
            ) : (
              <View style={styles.gridText}>
                <Text style={styles.gridTextContent} numberOfLines={4}>{item.text}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
                  <Ionicons name="heart" size={11} color={C.like} />
                  <Text style={{ color: C.textMuted, fontSize: 10 }}>{item.likes.length}</Text>
                </View>
              </View>
            )}
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyPosts}>
            <Ionicons name="image-outline" size={36} color={C.textMuted} />
            <Text style={styles.emptyText}>No posts yet</Text>
          </View>
        }
      />
    </View>
  );
}

const GAP = 2;
const COLS = 3;
const { width } = require("react-native").Dimensions.get("window");
const ITEM = (width - GAP * (COLS + 1)) / COLS;

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: C.background },
  center:          { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  headerBar:       { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border, gap: 8 },
  iconBtn:         { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  headerTitle:     { flex: 1, color: C.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  heroWrap:        { height: 140, position: "relative", alignItems: "center", justifyContent: "flex-end", paddingBottom: 0 },
  heroGrad:        { ...StyleSheet.absoluteFillObject },
  avatarWrap:      { position: "absolute", bottom: -44, alignSelf: "center" },
  avatar:          { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: C.background },
  avatarText:      { color: "#fff", fontSize: 32, fontWeight: "800" },
  onlineDot:       { position: "absolute", bottom: 6, right: 6, width: 14, height: 14, borderRadius: 7, backgroundColor: "#22C55E", borderWidth: 2, borderColor: C.background },
  profileBody:     { paddingTop: 56, paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
  nameRow:         { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  name:            { color: C.text, fontSize: 20, fontWeight: "800" },
  adminBadge:      { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: C.tint + "22", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: C.tint + "55" },
  adminBadgeText:  { color: C.tint, fontSize: 10, fontWeight: "700" },
  handle:          { color: C.textMuted, fontSize: 14 },
  bio:             { color: C.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
  stats:           { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 0, backgroundColor: C.surface, borderRadius: 16, padding: 16, marginTop: 8, borderWidth: 1, borderColor: C.border },
  statItem:        { flex: 1, alignItems: "center", gap: 2 },
  statNumber:      { color: C.text, fontSize: 18, fontWeight: "800" },
  statLabel:       { color: C.textMuted, fontSize: 11, fontWeight: "600" },
  statDivider:     { width: 1, height: 32, backgroundColor: C.border },
  actionRow:       { flexDirection: "row", gap: 10, marginTop: 12 },
  followBtn:       { flex: 1, borderRadius: 14, overflow: "hidden" },
  followGrad:      { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
  followGradOutline: { borderWidth: 1, borderColor: C.border, borderRadius: 14 },
  followText:      { color: "#fff", fontSize: 14, fontWeight: "700" },
  messageBtn:      { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, borderWidth: 1, borderColor: C.tint + "55", paddingVertical: 11 },
  messageText:     { color: C.tint, fontSize: 14, fontWeight: "700" },
  secondaryRow:    { flexDirection: "row", gap: 8, marginTop: 8 },
  secondaryBtn:    { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  secondaryBtnActive: { borderColor: "#22C55E55", backgroundColor: "#22C55E18" },
  secondaryText:   { color: C.textSecondary, fontSize: 12, fontWeight: "600" },
  postsHeader:     { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16, marginBottom: 8, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 16 },
  postsHeaderText: { color: C.text, fontSize: 14, fontWeight: "700" },
  gridContent:     { paddingBottom: 40 },
  gridItem:        { width: ITEM, height: ITEM, margin: GAP / 2, backgroundColor: C.surface, overflow: "hidden" },
  gridImage:       { width: "100%", height: "100%" },
  gridText:        { flex: 1, padding: 8, justifyContent: "space-between" },
  gridTextContent: { color: C.textSecondary, fontSize: 11 },
  emptyPosts:      { alignItems: "center", paddingVertical: 40, gap: 8 },
  emptyText:       { color: C.textMuted, fontSize: 14 },
});
