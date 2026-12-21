import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useState, useRef, useCallback } from "react";
import {
  Alert,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import type { Post, Comment } from "@/contexts/PostsContext";
import { ProfileActionSheet, type ProfileTarget } from "./ProfileActionSheet";

const C = Colors.dark;

export const REPORTS_KEY = "mbgramme_reports";

export interface Report {
  id: string;
  postId: string;
  postText: string;
  postAuthorName: string;
  postAuthorUsername: string;
  reportedBy: string;
  reportedByName: string;
  reason: string;
  status: "pending" | "dismissed" | "removed";
  createdAt: string;
}

const REPORT_REASONS = [
  "Hate speech or harassment",
  "Spam or misleading",
  "Nudity or sexual content",
  "Violence or dangerous content",
  "False information",
  "Other",
];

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

interface PostCardProps {
  post: Post;
  currentUserId?: string;
  currentUserName?: string;
  onLike: (postId: string) => void;
  onComment: (postId: string, text: string) => void;
  onReply?: (postId: string, commentId: string, text: string) => void;
}

function Avatar({ name, uri, size = 40 }: { name: string; uri?: string; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  const initials = name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.35 }]}>{initials}</Text>
    </View>
  );
}

function VideoPlayer({ uri }: { uri: string }) {
  const [playing, setPlaying] = useState(false);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = false;
  });

  const toggle = () => {
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      player.play();
      setPlaying(true);
    }
  };

  return (
    <View style={styles.videoWrap}>
      <VideoView
        player={player}
        style={styles.videoPlayer}
        contentFit="cover"
        nativeControls={false}
      />
      {/* Tap overlay — play/pause */}
      <TouchableOpacity style={styles.videoOverlay} onPress={toggle} activeOpacity={0.85}>
        {!playing && (
          <View style={styles.playBtn}>
            <Ionicons name="play" size={30} color="#fff" />
          </View>
        )}
      </TouchableOpacity>
      {/* Bottom-right: Share + video label */}
      <View style={styles.videoControls}>
        <TouchableOpacity style={styles.videoShareBtn} activeOpacity={0.8}>
          <Ionicons name="paper-plane-outline" size={20} color="#fff" />
        </TouchableOpacity>
        <View style={styles.videoLabel}>
          <Ionicons name="videocam" size={11} color="rgba(255,255,255,0.85)" />
          <Text style={styles.videoLabelText}>Video</Text>
        </View>
      </View>
    </View>
  );
}

function CommentItem({
  comment,
  onReply,
}: {
  comment: Comment;
  onReply?: (commentId: string) => void;
}) {
  const [showReplies, setShowReplies] = useState(false);
  const replies = comment.replies ?? [];

  return (
    <View style={styles.commentItem}>
      <Avatar name={comment.userName} uri={comment.userAvatar} size={32} />
      <View style={{ flex: 1 }}>
        <View style={styles.commentBubble}>
          <Text style={styles.commentUser}>{comment.userName}</Text>
          <Text style={styles.commentText}>{comment.text}</Text>
        </View>
        <View style={styles.commentMeta}>
          <Text style={styles.commentTime}>{timeAgo(comment.createdAt)}</Text>
          {onReply && (
            <TouchableOpacity onPress={() => onReply(comment.id)}>
              <Text style={styles.replyBtn}>Reply</Text>
            </TouchableOpacity>
          )}
          {replies.length > 0 && (
            <TouchableOpacity onPress={() => setShowReplies((v) => !v)}>
              <Text style={styles.replyBtn}>
                {showReplies ? "Hide" : `${replies.length} repl${replies.length === 1 ? "y" : "ies"}`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {showReplies && replies.map((reply) => (
          <View key={reply.id} style={styles.replyRow}>
            <Avatar name={reply.userName} uri={reply.userAvatar} size={26} />
            <View style={styles.replyBubble}>
              <Text style={styles.commentUser}>{reply.userName}</Text>
              <Text style={styles.commentText}>{reply.text}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function CommentDrawer({
  post, visible, onClose, currentUserId, currentUserName, onAddComment, onAddReply,
}: {
  post: Post; visible: boolean; onClose: () => void; currentUserId?: string;
  currentUserName?: string; onAddComment: (text: string) => void; onAddReply?: (commentId: string, text: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const inputRef = useRef<TextInput>(null);

  const handleReply = useCallback((commentId: string) => {
    const c = post.comments.find((c) => c.id === commentId);
    if (c) {
      setReplyingTo({ id: commentId, name: c.userName });
      inputRef.current?.focus();
    }
  }, [post.comments]);

  const submit = () => {
    if (!text.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (replyingTo && onAddReply) onAddReply(replyingTo.id, text.trim());
    else onAddComment(text.trim());
    setText("");
    setReplyingTo(null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.drawerContainer, { paddingTop: Platform.OS === "web" ? 60 : 0 }]}>
        <View style={styles.drawerHandle} />
        <View style={styles.drawerHeader}>
          <Text style={styles.drawerTitle}>
            Comments <Text style={styles.drawerCount}>{post.comments.length}</Text>
          </Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={24} color={C.textSecondary} />
          </TouchableOpacity>
        </View>
        <FlatList
          data={post.comments}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <CommentItem comment={item} onReply={handleReply} />}
          contentContainerStyle={styles.commentsList}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyComments}>
              <Ionicons name="chatbubble-outline" size={36} color={C.textMuted} />
              <Text style={styles.emptyText}>Be the first to comment</Text>
            </View>
          }
        />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {replyingTo && (
            <View style={styles.replyingBanner}>
              <Text style={styles.replyingText}>Replying to <Text style={{ color: C.tint }}>@{replyingTo.name}</Text></Text>
              <TouchableOpacity onPress={() => setReplyingTo(null)}>
                <Ionicons name="close" size={16} color={C.textMuted} />
              </TouchableOpacity>
            </View>
          )}
          <View style={[styles.commentInputRow, { paddingBottom: insets.bottom + 8 }]}>
            <TextInput
              ref={inputRef}
              style={styles.commentInput}
              placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : "Add a comment..."}
              placeholderTextColor={C.textMuted}
              value={text}
              onChangeText={setText}
              multiline
            />
            <TouchableOpacity onPress={submit} disabled={!text.trim()} style={[{ opacity: text.trim() ? 1 : 0.4 }]}>
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={styles.sendGrad}>
                <Ionicons name="paper-plane" size={16} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function ReportModal({
  post, visible, onClose, currentUserId, currentUserName,
}: {
  post: Post; visible: boolean; onClose: () => void; currentUserId?: string; currentUserName?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!selected || !currentUserId) return;
    setSubmitting(true);
    try {
      const stored = await AsyncStorage.getItem(REPORTS_KEY);
      const current: Report[] = stored ? JSON.parse(stored) : [];
      const newReport: Report = {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        postId: post.id,
        postText: post.text,
        postAuthorName: post.userName,
        postAuthorUsername: post.userUsername,
        reportedBy: currentUserId,
        reportedByName: currentUserName ?? "User",
        reason: selected,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      await AsyncStorage.setItem(REPORTS_KEY, JSON.stringify([newReport, ...current]));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Report submitted", "Thank you. Our team will review this post.");
      setSelected(null);
      onClose();
    } catch {
      Alert.alert("Error", "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.drawerContainer, { paddingTop: Platform.OS === "web" ? 60 : 20 }]}>
        <View style={styles.drawerHeader}>
          <Text style={styles.drawerTitle}>Report Post</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={24} color={C.textSecondary} />
          </TouchableOpacity>
        </View>
        <Text style={styles.reportSubtitle}>Why are you reporting this post?</Text>
        <View style={styles.reasonList}>
          {REPORT_REASONS.map((reason) => (
            <TouchableOpacity
              key={reason}
              style={[styles.reasonRow, selected === reason && styles.reasonRowSelected]}
              onPress={() => setSelected(reason)}
              activeOpacity={0.7}
            >
              <Text style={[styles.reasonText, selected === reason && styles.reasonTextSelected]}>{reason}</Text>
              {selected === reason && <Ionicons name="checkmark" size={18} color={C.tint} />}
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.reportSubmitBtn, { opacity: selected && !submitting ? 1 : 0.4 }]}
          onPress={submit}
          disabled={!selected || submitting}
        >
          <Text style={styles.reportSubmitText}>{submitting ? "Submitting..." : "Submit Report"}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

function MenuSheet({ visible, onClose, onReport }: { visible: boolean; onClose: () => void; onReport: () => void }) {
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.menuSheet}>
          <TouchableOpacity style={styles.menuItem} onPress={() => { onClose(); setTimeout(onReport, 200); }}>
            <Ionicons name="flag-outline" size={20} color="#FF4444" />
            <Text style={[styles.menuItemText, { color: "#FF4444" }]}>Report post</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.menuItem} onPress={onClose}>
            <Ionicons name="share-social-outline" size={20} color={C.textSecondary} />
            <Text style={styles.menuItemText}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.menuItem} onPress={onClose}>
            <Ionicons name="bookmark-outline" size={20} color={C.textSecondary} />
            <Text style={styles.menuItemText}>Save post</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.menuItem, { borderBottomWidth: 0 }]} onPress={onClose}>
            <Ionicons name="close-circle-outline" size={20} color={C.textMuted} />
            <Text style={[styles.menuItemText, { color: C.textMuted }]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

export default function PostCard({ post, currentUserId, currentUserName, onLike, onComment, onReply }: PostCardProps) {
  const isLiked = currentUserId ? post.likes.includes(currentUserId) : false;
  const [showComments, setShowComments] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [profileTarget, setProfileTarget] = useState<ProfileTarget | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const heartAnim = useRef(new Animated.Value(0)).current;
  const likeGlow = useRef(new Animated.Value(isLiked ? 1 : 0)).current;
  const bookmarkScale = useRef(new Animated.Value(1)).current;
  const shareScale = useRef(new Animated.Value(1)).current;

  const handleLike = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.sequence([
      Animated.spring(scaleAnim, { toValue: 1.5, useNativeDriver: true, speed: 60, bounciness: 18 }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, speed: 20 }),
    ]).start();
    Animated.timing(likeGlow, {
      toValue: isLiked ? 0 : 1,
      duration: 200,
      useNativeDriver: false,
    }).start();
    if (!isLiked) {
      Animated.sequence([
        Animated.timing(heartAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
        Animated.delay(600),
        Animated.timing(heartAnim, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]).start();
    }
    onLike(post.id);
  };

  const handleBookmark = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBookmarked((v) => !v);
    Animated.sequence([
      Animated.spring(bookmarkScale, { toValue: 1.4, useNativeDriver: true, speed: 60, bounciness: 15 }),
      Animated.spring(bookmarkScale, { toValue: 1, useNativeDriver: true, speed: 20 }),
    ]).start();
  };

  const handleShare = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.sequence([
      Animated.spring(shareScale, { toValue: 0.85, useNativeDriver: true, speed: 60 }),
      Animated.spring(shareScale, { toValue: 1, useNativeDriver: true, speed: 20 }),
    ]).start();
  };

  const heartScale = heartAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.1, 1.4, 1] });
  const likeBg = likeGlow.interpolate({ inputRange: [0, 1], outputRange: ["rgba(255,68,68,0)", "rgba(255,68,68,0.14)"] });
  const likeBorder = likeGlow.interpolate({ inputRange: [0, 1], outputRange: ["rgba(255,255,255,0.07)", "rgba(255,68,68,0.35)"] });

  const isVideo = post.mediaType === "video";

  return (
    <View style={styles.card}>
      {/* Top gradient accent line */}
      <LinearGradient
        colors={[C.tint + "88", C.tintSecondary + "44", "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.cardAccent}
      />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerTap}
          activeOpacity={0.7}
          onPress={() => {
            Haptics.selectionAsync();
            setProfileTarget({
              id: post.userId,
              name: post.userName,
              username: post.userUsername,
              avatar: post.userAvatar,
            });
          }}
        >
          <Avatar name={post.userName} uri={post.userAvatar} size={42} />
          <View style={styles.headerText}>
            <Text style={styles.userName}>{post.userName}</Text>
            <Text style={styles.username}>@{post.userUsername} · {timeAgo(post.createdAt)}</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.moreBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => setShowMenu(true)}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={C.textMuted} />
        </TouchableOpacity>
      </View>
      <ProfileActionSheet target={profileTarget} onClose={() => setProfileTarget(null)} />

      {/* Text */}
      {post.text ? <Text style={styles.postText}>{post.text}</Text> : null}

      {/* Hashtags */}
      {post.hashtags && post.hashtags.length > 0 && (
        <View style={styles.hashtagsRow}>
          {post.hashtags.map((h) => (
            <View key={h} style={styles.hashtagChip}>
              <Text style={styles.hashtagText}>{h}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Media — image or video */}
      {post.imageUri && !isVideo && (
        <Image source={{ uri: post.imageUri }} style={styles.postImage} resizeMode="cover" />
      )}
      {post.imageUri && isVideo && (
        <VideoPlayer uri={post.imageUri} />
      )}

      {/* Heart burst overlay */}
      <Animated.View
        pointerEvents="none"
        style={[styles.heartBurst, { opacity: heartAnim, transform: [{ scale: heartScale }] }]}
      >
        <Ionicons name="heart" size={86} color="#FF4444" />
      </Animated.View>

      {/* ── Premium Action Bar ── */}
      <View style={styles.actions}>

        {/* Like pill */}
        <Animated.View style={[styles.actionPill, { backgroundColor: likeBg, borderColor: likeBorder }]}>
          <TouchableOpacity style={styles.pillInner} onPress={handleLike} activeOpacity={0.75}>
            <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
              <Ionicons
                name={isLiked ? "heart" : "heart-outline"}
                size={22}
                color={isLiked ? "#FF4444" : C.textSecondary}
              />
            </Animated.View>
            {post.likes.length > 0 && (
              <Text style={[styles.pillCount, isLiked && styles.likedCount]}>
                {post.likes.length >= 1000 ? `${(post.likes.length / 1000).toFixed(1)}k` : post.likes.length}
              </Text>
            )}
          </TouchableOpacity>
        </Animated.View>

        {/* Comment pill */}
        <View style={[styles.actionPill, styles.commentPill]}>
          <TouchableOpacity style={styles.pillInner} onPress={() => setShowComments(true)} activeOpacity={0.75}>
            <Ionicons name="chatbubble-outline" size={21} color={C.textSecondary} />
            {post.comments.length > 0 && (
              <Text style={styles.pillCount}>{post.comments.length}</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Share pill */}
        <View style={[styles.actionPill, styles.sharePill]}>
          <TouchableOpacity style={styles.pillInner} onPress={handleShare} activeOpacity={0.75}>
            <Animated.View style={{ transform: [{ scale: shareScale }] }}>
              <Ionicons name="paper-plane-outline" size={21} color={C.textSecondary} />
            </Animated.View>
          </TouchableOpacity>
        </View>

        <View style={{ flex: 1 }} />

        {/* Bookmark pill */}
        <View style={[styles.actionPill, bookmarked && styles.bookmarkPillActive]}>
          <TouchableOpacity style={styles.pillInner} onPress={handleBookmark} activeOpacity={0.75}>
            <Animated.View style={{ transform: [{ scale: bookmarkScale }] }}>
              <Ionicons
                name={bookmarked ? "bookmark" : "bookmark-outline"}
                size={21}
                color={bookmarked ? "#F59E0B" : C.textSecondary}
              />
            </Animated.View>
          </TouchableOpacity>
        </View>
      </View>

      <CommentDrawer
        post={post}
        visible={showComments}
        onClose={() => setShowComments(false)}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        onAddComment={(text) => onComment(post.id, text)}
        onAddReply={onReply ? (commentId, text) => onReply(post.id, commentId, text) : undefined}
      />
      <MenuSheet visible={showMenu} onClose={() => setShowMenu(false)} onReport={() => setShowReport(true)} />
      <ReportModal
        post={post}
        visible={showReport}
        onClose={() => setShowReport(false)}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.surface,
    borderRadius: 0,
    marginVertical: 0,
    borderTopWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    overflow: "hidden",
  },
  cardAccent: { height: 2, width: "100%" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  headerTap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  avatarFallback: {
    backgroundColor: C.tint + "33",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: C.tint, fontWeight: "700" },
  headerText: { flex: 1 },
  userName: { color: C.text, fontSize: 14, fontWeight: "700" },
  username: { color: C.textMuted, fontSize: 12, marginTop: 1 },
  postText: {
    color: C.text,
    fontSize: 15,
    lineHeight: 22,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  hashtagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 6,
  },
  hashtagChip: {
    backgroundColor: C.tint + "18",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: C.tint + "30",
  },
  hashtagText: { color: C.tint, fontSize: 12, fontWeight: "600" },
  postImage: { width: "100%", height: 340, backgroundColor: C.surfaceElevated },
  videoWrap: { width: "100%", height: 340, backgroundColor: "#000", position: "relative" },
  videoPlayer: { width: "100%", height: "100%" },
  videoOverlay: {
    position: "absolute",
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.3)",
  },
  videoControls: {
    position: "absolute",
    bottom: 12,
    right: 12,
    alignItems: "flex-end",
    gap: 8,
  },
  videoShareBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  videoLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  videoLabelText: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "600" },
  heartBurst: {
    position: "absolute",
    top: "38%",
    alignSelf: "center",
    pointerEvents: "none",
  },
  moreBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
  },
  actions: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    alignItems: "center",
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
    backgroundColor: "rgba(255,255,255,0.04)",
    overflow: "hidden",
  },
  commentPill: {
    backgroundColor: "rgba(79,142,247,0.06)",
    borderColor: "rgba(79,142,247,0.15)",
  },
  sharePill: {
    backgroundColor: "rgba(123,97,255,0.06)",
    borderColor: "rgba(123,97,255,0.15)",
  },
  bookmarkPillActive: {
    backgroundColor: "rgba(245,158,11,0.12)",
    borderColor: "rgba(245,158,11,0.35)",
  },
  pillInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  pillCount: {
    color: C.textSecondary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  likedCount: { color: "#FF4444" },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 5 },
  actionCount: { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  drawerContainer: { flex: 1, backgroundColor: C.background },
  drawerHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: C.border, alignSelf: "center",
    marginTop: 8, marginBottom: 4,
  },
  drawerHeader: {
    flexDirection: "row", alignItems: "center",
    padding: 16, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  drawerTitle: { flex: 1, color: C.text, fontSize: 17, fontWeight: "700" },
  drawerCount: { color: C.textMuted, fontSize: 14, fontWeight: "400" },
  commentsList: { padding: 16, flexGrow: 1, paddingBottom: 20 },
  commentItem: { flexDirection: "row", gap: 10, marginBottom: 14 },
  commentBubble: {
    backgroundColor: C.surfaceElevated,
    borderRadius: 14, padding: 10, flex: 1,
  },
  commentUser: { color: C.text, fontSize: 13, fontWeight: "700", marginBottom: 2 },
  commentText: { color: C.textSecondary, fontSize: 14, lineHeight: 19 },
  commentMeta: { flexDirection: "row", gap: 12, paddingHorizontal: 4, marginTop: 4 },
  commentTime: { color: C.textMuted, fontSize: 11 },
  replyBtn: { color: C.tint, fontSize: 12, fontWeight: "600" },
  replyRow: { flexDirection: "row", gap: 8, marginTop: 8, paddingLeft: 8 },
  replyBubble: {
    backgroundColor: C.background, borderRadius: 12,
    padding: 8, flex: 1, borderWidth: 1, borderColor: C.border,
  },
  replyingBanner: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 8,
    backgroundColor: C.tint + "15",
    borderTopWidth: 1, borderTopColor: C.tint + "30",
  },
  replyingText: { color: C.textSecondary, fontSize: 13 },
  emptyComments: { alignItems: "center", paddingVertical: 60, gap: 12 },
  emptyText: { color: C.textMuted, fontSize: 15 },
  commentInputRow: {
    flexDirection: "row", alignItems: "flex-end",
    padding: 12, gap: 10,
    borderTopWidth: 1, borderTopColor: C.border,
    backgroundColor: C.surface,
  },
  commentInput: {
    flex: 1,
    backgroundColor: C.inputBackground,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    color: C.text,
    fontSize: 15,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: C.border,
  },
  sendGrad: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
  },
  reportSubtitle: {
    color: C.textSecondary, fontSize: 14,
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8,
  },
  reasonList: { paddingHorizontal: 16 },
  reasonRow: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14, paddingHorizontal: 16,
    borderRadius: 12, marginBottom: 6,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  reasonRowSelected: { borderColor: C.tint, backgroundColor: C.tint + "15" },
  reasonText: { color: C.textSecondary, fontSize: 14 },
  reasonTextSelected: { color: C.text, fontWeight: "600" },
  reportSubmitBtn: {
    marginHorizontal: 16, marginTop: 16,
    backgroundColor: "#FF4444",
    borderRadius: 14, height: 50,
    alignItems: "center", justifyContent: "center",
  },
  reportSubmitText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  menuOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  menuSheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingBottom: 34, paddingTop: 8,
    borderWidth: 1, borderColor: C.border,
  },
  menuItem: {
    flexDirection: "row", alignItems: "center",
    gap: 14, paddingHorizontal: 20, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: C.borderLight,
  },
  menuItemText: { color: C.text, fontSize: 15, fontWeight: "500" },
});
