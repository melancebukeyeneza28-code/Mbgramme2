import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import PostCard from "@/components/PostCard";
import CreatePostModal from "@/components/CreatePostModal";
import { useAuth } from "@/contexts/AuthContext";
import { usePosts } from "@/contexts/PostsContext";
import { useNotifications } from "@/contexts/NotificationsContext";

const C = Colors.dark;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { posts, isLoading, likePost, addComment, addPost, replyToComment, refreshPosts } = usePosts();
  const visiblePosts = React.useMemo(
    () => posts,
    [posts]
  );
  const { unreadCount } = useNotifications();
  const [showCreate, setShowCreate] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : 0;

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshPosts();
    setRefreshing(false);
  };

  const handleLike = (postId: string) => {
    if (!user) return;
    likePost(postId, user.id);
  };

  const handleComment = (postId: string, text: string) => {
    if (!user) return;
    addComment(postId, {
      userId: user.id,
      userName: user.name,
      userAvatar: user.avatar,
      text,
    });
  };

  const handlePost = async (text: string, imageUri?: string, mediaType?: "image" | "video") => {
    if (!user) return;
    await addPost({
      userId: user.id,
      userName: user.name,
      userUsername: user.username,
      userAvatar: user.avatar,
      text,
      imageUri,
      mediaType,
    });
  };

  const handleReply = (postId: string, commentId: string, text: string) => {
    if (!user) return;
    replyToComment(postId, commentId, {
      userId: user.id,
      userName: user.name,
      userAvatar: user.avatar,
      text,
    });
  };

  return (
    <View style={[styles.container, { paddingBottom: bottomPad }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad }]}>
        <Text style={styles.headerTitle}>Mbgramme</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.notifBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.push("/notifications")}
          >
            <Ionicons name="notifications-outline" size={23} color={C.text} />
            {unreadCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.notifBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.push("/(tabs)/messages")}
          >
            <Ionicons name="paper-plane-outline" size={22} color={C.text} />
          </TouchableOpacity>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={C.tint} size="large" />
        </View>
      ) : (
        <FlatList
          data={visiblePosts}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              currentUserId={user?.id}
              currentUserName={user?.name}
              onLike={handleLike}
              onComment={handleComment}
              onReply={handleReply}
            />
          )}
          contentContainerStyle={styles.feed}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={C.tint}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="newspaper-outline" size={44} color={C.textMuted} />
              <Text style={styles.emptyText}>No posts yet</Text>
              <Text style={styles.emptySubtext}>Be the first to share something</Text>
            </View>
          }
        />
      )}

      {/* FAB */}
      {user && (
        <TouchableOpacity
          style={[styles.fab, { bottom: (Platform.OS === "web" ? 84 + 34 : 84) + 16 }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setShowCreate(true);
          }}
          activeOpacity={0.85}
        >
          <LinearGradient
            colors={["#4F8EF7", "#7B61FF"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.fabGrad}
          >
            <Ionicons name="add" size={28} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>
      )}

      {user && (
        <CreatePostModal
          visible={showCreate}
          onClose={() => setShowCreate(false)}
          user={user}
          onPost={handlePost}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    backgroundColor: C.background,
  },
  headerTitle: {
    color: C.text,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: "row",
    gap: 8,
  },
  notifBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    backgroundColor: C.like,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "800",
  },
  feed: {
    paddingVertical: 8,
    paddingBottom: 40,
  },
  loader: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    alignItems: "center",
    paddingTop: 80,
    gap: 10,
  },
  emptyText: {
    color: C.textSecondary,
    fontSize: 18,
    fontWeight: "600",
  },
  emptySubtext: {
    color: C.textMuted,
    fontSize: 14,
  },
  fab: {
    position: "absolute",
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: "hidden",
    shadowColor: "#7B61FF",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 10,
  },
  fabGrad: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
