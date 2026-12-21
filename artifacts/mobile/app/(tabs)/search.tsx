import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { usePosts } from "@/contexts/PostsContext";
import { useAuth, type User } from "@/contexts/AuthContext";

const C = Colors.dark;

type Tab = "posts" | "people" | "tags";

function Avatar({ name, uri, size = 44 }: { name: string; uri?: string; size?: number }) {
  const initials = name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.34 }]}>{initials}</Text>
    </View>
  );
}

const TAG_COLORS: [string, string][] = [
  [C.tint, C.tintSecondary],
  [C.tintSecondary, "#FF6B6B"],
  ["#22C55E", C.tint],
  ["#F59E0B", "#FF6B6B"],
  ["#EC4899", C.tintSecondary],
  ["#06B6D4", C.tint],
];

function TrendingTag({ tag, count, rank, onPress }: { tag: string; count: number; rank: number; onPress: () => void }) {
  const [c1, c2] = TAG_COLORS[rank % TAG_COLORS.length];
  return (
    <TouchableOpacity style={styles.trendingCard} onPress={onPress} activeOpacity={0.8}>
      <LinearGradient colors={[c1 + "33", c2 + "11"]} style={styles.trendingGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <Text style={styles.trendingRank}>#{rank + 1}</Text>
        <Text style={[styles.trendingTag, { color: c1 }]}>{tag}</Text>
        <Text style={styles.trendingCount}>{count} post{count !== 1 ? "s" : ""}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { posts } = usePosts();
  const { user: me } = useAuth();
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("posts");
  const inputRef = useRef<TextInput>(null);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : 0;

  useEffect(() => {
    const load = async () => {
      try {
        const stored = await AsyncStorage.getItem("mbgramme_users");
        if (stored) setUsers(JSON.parse(stored));
      } catch {
        //
      }
    };
    load();
  }, []);

  const trendingTags = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const post of posts) {
      for (const tag of post.hashtags ?? []) {
        counts[tag] = (counts[tag] ?? 0) + 1;
      }
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag, count]) => ({ tag, count }));
  }, [posts]);

  const visiblePosts = useMemo(
    () => posts,
    [posts]
  );
  const visibleUsers = useMemo(
    () => users.filter((u) => u.id !== me?.id),
    [users, me]
  );

  const filteredPosts = useMemo(() => {
    if (!query.trim()) return visiblePosts.slice(0, 20);
    const q = query.toLowerCase();
    if (q.startsWith("#")) {
      return visiblePosts.filter((p) => p.hashtags?.some((h) => h.includes(q)));
    }
    return visiblePosts.filter(
      (p) =>
        p.text.toLowerCase().includes(q) ||
        p.userName.toLowerCase().includes(q) ||
        p.userUsername.toLowerCase().includes(q)
    );
  }, [visiblePosts, query]);

  const filteredUsers = useMemo(() => {
    if (!query.trim()) return visibleUsers;
    const q = query.toLowerCase();
    return visibleUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.bio?.toLowerCase().includes(q))
    );
  }, [visibleUsers, query]);

  const showTrending = !query.trim();

  return (
    <View style={[styles.container, { paddingBottom: bottomPad }]}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        <Text style={styles.headerTitle}>Discover</Text>
      </View>

      <View style={styles.searchBarWrap}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={query ? C.tint : C.textMuted} />
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            placeholder="Search posts, people, #hashtags..."
            placeholderTextColor={C.textMuted}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <View style={styles.clearBtn}>
                <Ionicons name="close" size={14} color={C.textMuted} />
              </View>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {showTrending && trendingTags.length > 0 && (
        <View style={styles.trendingSection}>
          <View style={styles.trendingHeader}>
            <Ionicons name="trending-up-outline" size={15} color={C.tint} />
            <Text style={styles.trendingTitle}>Trending Now</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendingScroll}>
            {trendingTags.map(({ tag, count }, i) => (
              <TrendingTag
                key={tag}
                tag={tag}
                count={count}
                rank={i}
                onPress={() => { setQuery(tag); setActiveTab("posts"); }}
              />
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {([
          { key: "posts", label: "Posts", icon: "document-text-outline" as const },
          { key: "people", label: "People", icon: "people-outline" as const },
          { key: "tags", label: "Hashtags", icon: "pricetag-outline" as const },
        ] as { key: Tab; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[]).map(({ key, label, icon }) => (
          <TouchableOpacity
            key={key}
            style={[styles.tab, activeTab === key && styles.tabActive]}
            onPress={() => setActiveTab(key)}
          >
            <Ionicons name={icon} size={14} color={activeTab === key ? C.tint : C.textMuted} />
            <Text style={[styles.tabText, activeTab === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {activeTab === "posts" && (
        <FlatList
          data={filteredPosts}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.postRow} activeOpacity={0.8}>
              <Avatar name={item.userName} uri={item.userAvatar} size={44} />
              <View style={styles.postContent}>
                <View style={styles.postTopRow}>
                  <Text style={styles.postUser}>{item.userName}</Text>
                  <Text style={styles.postUsername}>@{item.userUsername}</Text>
                </View>
                <Text style={styles.postText} numberOfLines={2}>{item.text}</Text>
                {item.hashtags && item.hashtags.length > 0 && (
                  <View style={styles.postTags}>
                    {item.hashtags.slice(0, 3).map((h) => (
                      <TouchableOpacity key={h} onPress={() => setQuery(h)} style={styles.inlineTag}>
                        <Text style={styles.inlineTagText}>{h}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                <Text style={styles.postMeta}>{item.likes.length} likes · {item.comments.length} comments</Text>
              </View>
            </TouchableOpacity>
          )}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            !query.trim() ? (
              <Text style={styles.sectionLabel}>Recent Posts</Text>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="search-outline" size={36} color={C.textMuted} />
              <Text style={styles.emptyText}>No posts found</Text>
            </View>
          }
        />
      )}

      {activeTab === "people" && (
        <FlatList
          data={filteredUsers}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.userRow}
              activeOpacity={0.7}
              onPress={() => router.push(`/profile/${item.id}`)}
            >
              <Avatar name={item.name} uri={item.avatar} size={50} />
              <View style={styles.userInfo}>
                <View style={styles.userNameRow}>
                  <Text style={styles.userName}>{item.name}</Text>
                  {item.isAdmin && (
                    <View style={styles.adminBadge}>
                      <Ionicons name="shield-checkmark-outline" size={9} color={C.tint} />
                      <Text style={styles.adminBadgeText}>Admin</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.userUsername}>@{item.username}</Text>
                {item.bio ? <Text style={styles.userBio} numberOfLines={1}>{item.bio}</Text> : null}
              </View>
              <TouchableOpacity
                style={styles.followBtn}
                activeOpacity={0.8}
                onPress={() => router.push(`/profile/${item.id}`)}
              >
                <LinearGradient colors={[C.tint, C.tintSecondary]} style={styles.followGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Text style={styles.followBtnText}>View</Text>
                </LinearGradient>
              </TouchableOpacity>
            </TouchableOpacity>
          )}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={36} color={C.textMuted} />
              <Text style={styles.emptyText}>No users found</Text>
            </View>
          }
        />
      )}

      {activeTab === "tags" && (
        <FlatList
          data={trendingTags}
          keyExtractor={(item) => item.tag}
          renderItem={({ item, index }) => {
            const [c1] = TAG_COLORS[index % TAG_COLORS.length];
            return (
              <TouchableOpacity
                style={styles.tagListRow}
                onPress={() => { setQuery(item.tag); setActiveTab("posts"); }}
                activeOpacity={0.8}
              >
                <View style={[styles.tagRankBadge, { backgroundColor: c1 + "22" }]}>
                  <Text style={[styles.tagRankText, { color: c1 }]}>{index + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.tagListName, { color: c1 }]}>{item.tag}</Text>
                  <Text style={styles.tagListCount}>{item.count} post{item.count !== 1 ? "s" : ""}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
              </TouchableOpacity>
            );
          }}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="pricetag-outline" size={36} color={C.textMuted} />
              <Text style={styles.emptyText}>No hashtags yet</Text>
              <Text style={styles.emptySubtext}>Post something with #hashtags to see them here</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: { color: C.text, fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  searchBarWrap: { padding: 12 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    gap: 10,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15 },
  clearBtn: { backgroundColor: C.surfaceElevated, borderRadius: 10, padding: 4 },
  trendingSection: { paddingBottom: 8 },
  trendingHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  trendingTitle: { color: C.text, fontSize: 15, fontWeight: "700" },
  trendingScroll: { paddingHorizontal: 14, gap: 10 },
  trendingCard: {
    width: 110,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
  },
  trendingGrad: { padding: 12, gap: 4 },
  trendingRank: { color: C.textMuted, fontSize: 10, fontWeight: "700" },
  trendingTag: { fontSize: 13, fontWeight: "800" },
  trendingCount: { color: C.textMuted, fontSize: 11 },
  tabs: { paddingHorizontal: 14, paddingBottom: 8, gap: 8 },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  tabActive: { backgroundColor: C.tint + "22", borderColor: C.tint + "55" },
  tabText: { color: C.textMuted, fontSize: 13, fontWeight: "600" },
  tabTextActive: { color: C.tint },
  list: { padding: 14, paddingBottom: 40 },
  sectionLabel: {
    color: C.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  postRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  avatar: { backgroundColor: C.tint + "33", alignItems: "center", justifyContent: "center" },
  avatarText: { color: C.tint, fontWeight: "700" },
  postContent: { flex: 1, gap: 4 },
  postTopRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  postUser: { color: C.text, fontSize: 14, fontWeight: "700" },
  postUsername: { color: C.textMuted, fontSize: 12 },
  postText: { color: C.textSecondary, fontSize: 14, lineHeight: 20 },
  postTags: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 2 },
  inlineTag: {
    backgroundColor: C.tint + "18",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  inlineTagText: { color: C.tint, fontSize: 11, fontWeight: "600" },
  postMeta: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  userInfo: { flex: 1, gap: 2 },
  userNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  userName: { color: C.text, fontSize: 15, fontWeight: "700" },
  adminBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: C.tint + "22",
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  adminBadgeText: { color: C.tint, fontSize: 9, fontWeight: "700" },
  userUsername: { color: C.textMuted, fontSize: 13 },
  userBio: { color: C.textSecondary, fontSize: 12 },
  followBtn: { borderRadius: 20, overflow: "hidden" },
  followGrad: { paddingHorizontal: 14, paddingVertical: 7 },
  followBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  tagListRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  tagRankBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.tint + "22",
    alignItems: "center",
    justifyContent: "center",
  },
  tagRankText: { color: C.tint, fontSize: 14, fontWeight: "800" },
  tagListName: { color: C.tint, fontSize: 15, fontWeight: "700" },
  tagListCount: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  empty: { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyText: { color: C.textMuted, fontSize: 16 },
  emptySubtext: { color: C.textMuted, fontSize: 13, textAlign: "center" },
});
