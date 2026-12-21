import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Dimensions,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { usePosts } from "@/contexts/PostsContext";
import { api } from "@/lib/api";

const C = Colors.dark;
const COLS = 3;
const GAP = 2;
const { width } = Dimensions.get("window");
const GRID_ITEM_SIZE = (width - GAP * (COLS + 1)) / COLS;

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user, logout, isAdmin, updateUser, refreshUser } = useAuth();
  const { getPostsByUser } = usePosts();
  const [activeTab, setActiveTab] = useState<"grid" | "list">("grid");
  const [kycBusy, setKycBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  /* Refresh live follower/following counts from server on every mount */
  useEffect(() => {
    refreshUser();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : 0;

  if (!user) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        <View style={styles.notLoggedIn}>
          <Feather name="user" size={48} color={C.textMuted} />
          <Text style={styles.notLoggedInText}>Sign in to view your profile</Text>
          <TouchableOpacity
            style={styles.signInBtn}
            onPress={() => router.push("/(auth)/login")}
          >
            <Text style={styles.signInBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const userPosts = getPostsByUser(user.id);
  const initials = user.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleLogout = async () => {
    setShowSettings(false);
    // On web, Alert.alert is synchronous and can interfere with React's
    // navigation state. Use window.confirm on web; Alert on native.
    const confirmed =
      Platform.OS === "web"
        ? (typeof window !== "undefined" && window.confirm(
            "Log out of Mbgramme? You will be signed out on this device."
          ))
        : await new Promise<boolean>((resolve) =>
            Alert.alert(
              "Log Out",
              "Are you sure you want to log out of Mbgramme on this device?",
              [
                { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
                { text: "Log Out", style: "destructive", onPress: () => resolve(true) },
              ]
            )
          );
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await logout();
    // Root layout's useEffect watches `user` and navigates to login when null.
    // We also call replace here as an explicit fallback.
    router.replace("/(auth)/login");
  };

  const renderPost = ({ item }: { item: typeof userPosts[0] }) => {
    if (activeTab === "grid") {
      return (
        <TouchableOpacity
          style={styles.gridItem}
          activeOpacity={0.8}
        >
          {item.imageUri ? (
            <Image
              source={{ uri: item.imageUri }}
              style={styles.gridImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.gridTextItem}>
              <Text style={styles.gridText} numberOfLines={4}>{item.text}</Text>
              <View style={styles.gridMeta}>
                <Feather name="heart" size={12} color={C.like} />
                <Text style={styles.gridMetaText}>{item.likes.length}</Text>
              </View>
            </View>
          )}
        </TouchableOpacity>
      );
    }
    return (
      <View style={styles.listItem}>
        <Text style={styles.listText}>{item.text}</Text>
        <View style={styles.listMeta}>
          <View style={styles.metaRow}>
            <Feather name="heart" size={14} color={C.like} />
            <Text style={styles.listMetaText}>{item.likes.length}</Text>
          </View>
          <View style={styles.metaRow}>
            <Feather name="message-circle" size={14} color={C.textMuted} />
            <Text style={styles.listMetaText}>{item.comments.length}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingBottom: bottomPad }]}>
      <FlatList
        data={userPosts}
        keyExtractor={(item) => item.id}
        numColumns={activeTab === "grid" ? COLS : 1}
        key={activeTab}
        renderItem={renderPost}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {/* Top bar */}
            <View style={[styles.topBar, { paddingTop: topPad }]}>
              <Text style={styles.username}>@{user.username}</Text>
              <View style={styles.topBarActions}>
                {isAdmin && (
                  <TouchableOpacity
                    style={styles.adminBtn}
                    onPress={() => router.push("/admin")}
                  >
                    <Feather name="shield" size={16} color={C.tint} />
                    <Text style={styles.adminBtnText}>Admin</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={handleLogout}
                >
                  <Feather name="log-out" size={22} color={C.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Profile info */}
            <View style={styles.profileSection}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>

              <View style={styles.stats}>
                <StatItem value={userPosts.length} label="Posts" />
                <StatItem value={user.followers} label="Followers" />
                <StatItem value={user.following} label="Following" />
              </View>
            </View>

            <View style={styles.bioSection}>
              <Text style={styles.name}>{user.name}</Text>
              {user.bio ? (
                <Text style={styles.bio}>{user.bio}</Text>
              ) : (
                <Text style={styles.bioPlaceholder}>No bio yet</Text>
              )}
              {user.isPrivate && (
                <View style={styles.privateBadge}>
                  <Feather name="lock" size={12} color={C.textMuted} />
                  <Text style={styles.privateBadgeText}>Private account</Text>
                </View>
              )}
            </View>

            {/* Action buttons */}
            <View style={styles.actionBtns}>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => router.push("/profile/edit")}
                activeOpacity={0.8}
              >
                <Text style={styles.editBtnText}>Edit Profile</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.settingsBtn}
                onPress={() => setShowSettings(true)}
              >
                <Feather name="settings" size={18} color={C.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Quick links row */}
            <View style={styles.quickRow}>
              <TouchableOpacity style={styles.quickBtn} onPress={() => router.push("/seller-dashboard")} activeOpacity={0.8}>
                <Ionicons name="storefront-outline" size={14} color={C.tintSecondary} />
                <Text style={[styles.quickBtnText, { color: C.tintSecondary }]}>Seller Dashboard</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.quickBtn} onPress={() => router.push("/wallet")} activeOpacity={0.8}>
                <Ionicons name="wallet-outline" size={14} color={C.tint} />
                <Text style={[styles.quickBtnText, { color: C.tint }]}>Wallet</Text>
              </TouchableOpacity>
            </View>

            {/* KYC / Identity Verification section */}
            <View style={styles.kycSection}>
              {user.kycStatus === "verified" ? (
                <View style={styles.kycVerified}>
                  <Ionicons name="star" size={18} color="#F59E0B" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.kycVerifiedTitle}>Gold Verified Supplier</Text>
                    <Text style={styles.kycVerifiedSub}>Your identity has been verified. Gold badge active on all listings.</Text>
                  </View>
                </View>
              ) : user.kycStatus === "pending" ? (
                <View style={styles.kycPending}>
                  <ActivityIndicator size="small" color={C.warning} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.kycPendingTitle}>Verification Pending</Text>
                    <Text style={styles.kycPendingSub}>Your KYC documents are under review. We'll notify you once verified.</Text>
                  </View>
                </View>
              ) : (
                <View style={styles.kycUnverified}>
                  <View style={styles.kycUnverifiedInfo}>
                    <Ionicons name="shield-outline" size={18} color={C.textMuted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.kycUnverifiedTitle}>Verify Your Identity</Text>
                      <Text style={styles.kycUnverifiedSub}>Get a Gold Verified badge on your marketplace listings</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={[styles.kycBtn, kycBusy && { opacity: 0.6 }]}
                    disabled={kycBusy}
                    activeOpacity={0.85}
                    onPress={async () => {
                      setKycBusy(true);
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      try {
                        await api("/marketplace/kyc", {
                          method: "POST",
                          body: JSON.stringify({ userId: user.id, kycDocUrl: "submitted_via_app" }),
                        });
                        await updateUser({ kycStatus: "pending" });
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        Alert.alert("Submitted!", "Your verification request has been received. Expect a response within 24 hours.");
                      } catch {
                        Alert.alert("Error", "Failed to submit verification. Try again.");
                      } finally {
                        setKycBusy(false);
                      }
                    }}
                  >
                    {kycBusy ? <ActivityIndicator size="small" color="#fff" /> : (
                      <>
                        <Ionicons name="star-outline" size={14} color="#F59E0B" />
                        <Text style={styles.kycBtnText}>Start Verification</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Grid/List toggle */}
            <View style={styles.viewToggle}>
              <TouchableOpacity
                style={[styles.viewBtn, activeTab === "grid" && styles.viewBtnActive]}
                onPress={() => setActiveTab("grid")}
              >
                <Feather name="grid" size={18} color={activeTab === "grid" ? C.tint : C.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.viewBtn, activeTab === "list" && styles.viewBtnActive]}
                onPress={() => setActiveTab("list")}
              >
                <Feather name="list" size={18} color={activeTab === "list" ? C.tint : C.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyPosts}>
            <Feather name="camera-off" size={36} color={C.textMuted} />
            <Text style={styles.emptyText}>No posts yet</Text>
            <Text style={styles.emptySubtext}>Share your first moment</Text>
          </View>
        }
      />

      {/* Settings modal */}
      <Modal
        visible={showSettings}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSettings(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowSettings(false)}>
          <Pressable style={styles.settingsSheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Settings</Text>

            <TouchableOpacity
              style={styles.sheetItem}
              onPress={() => { setShowSettings(false); router.push("/profile/edit"); }}
              activeOpacity={0.7}
            >
              <View style={[styles.sheetIconWrap, { backgroundColor: C.tint + "22" }]}>
                <Feather name="edit-2" size={17} color={C.tint} />
              </View>
              <View style={styles.sheetItemText}>
                <Text style={styles.sheetItemTitle}>Edit Profile</Text>
                <Text style={styles.sheetItemSub}>Update your name, bio, and photo</Text>
              </View>
              <Feather name="chevron-right" size={18} color={C.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetItem}
              onPress={() => { setShowSettings(false); router.push("/seller-dashboard"); }}
              activeOpacity={0.7}
            >
              <View style={[styles.sheetIconWrap, { backgroundColor: "#F59E0B22" }]}>
                <Ionicons name="storefront-outline" size={17} color="#F59E0B" />
              </View>
              <View style={styles.sheetItemText}>
                <Text style={styles.sheetItemTitle}>Seller Dashboard</Text>
                <Text style={styles.sheetItemSub}>Manage your listings and orders</Text>
              </View>
              <Feather name="chevron-right" size={18} color={C.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetItem}
              onPress={() => { setShowSettings(false); router.push("/wallet"); }}
              activeOpacity={0.7}
            >
              <View style={[styles.sheetIconWrap, { backgroundColor: "#22c55e22" }]}>
                <Ionicons name="wallet-outline" size={17} color="#22c55e" />
              </View>
              <View style={styles.sheetItemText}>
                <Text style={styles.sheetItemTitle}>Wallet</Text>
                <Text style={styles.sheetItemSub}>View balance and transactions</Text>
              </View>
              <Feather name="chevron-right" size={18} color={C.textMuted} />
            </TouchableOpacity>

            <View style={styles.sheetDivider} />

            <TouchableOpacity
              style={[styles.sheetItem, styles.sheetItemLogout]}
              onPress={handleLogout}
              activeOpacity={0.7}
            >
              <View style={[styles.sheetIconWrap, { backgroundColor: "#ff4d4f22" }]}>
                <Feather name="log-out" size={17} color="#ff4d4f" />
              </View>
              <View style={styles.sheetItemText}>
                <Text style={[styles.sheetItemTitle, { color: "#ff4d4f" }]}>Log Out</Text>
                <Text style={styles.sheetItemSub}>Sign out of your account</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetCancel}
              onPress={() => setShowSettings(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function StatItem({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  username: {
    color: C.text,
    fontSize: 18,
    fontWeight: "700",
  },
  topBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  adminBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: C.tint + "22",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: C.tint + "44",
  },
  adminBtnText: {
    color: C.tint,
    fontSize: 13,
    fontWeight: "700",
  },
  profileSection: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 20,
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: C.tint + "33",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: C.tint + "66",
  },
  avatarText: {
    color: C.tint,
    fontSize: 30,
    fontWeight: "700",
  },
  stats: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-around",
  },
  statItem: {
    alignItems: "center",
  },
  statValue: {
    color: C.text,
    fontSize: 20,
    fontWeight: "800",
  },
  statLabel: {
    color: C.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  bioSection: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 4,
  },
  name: {
    color: C.text,
    fontSize: 16,
    fontWeight: "700",
  },
  bio: {
    color: C.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  bioPlaceholder: {
    color: C.textMuted,
    fontSize: 14,
    fontStyle: "italic",
  },
  privateBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  privateBadgeText: {
    color: C.textMuted,
    fontSize: 12,
  },
  actionBtns: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 12,
  },
  editBtn: {
    flex: 1,
    height: 38,
    backgroundColor: C.surface,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  editBtnText: {
    color: C.text,
    fontSize: 14,
    fontWeight: "600",
  },
  settingsBtn: {
    width: 38,
    height: 38,
    backgroundColor: C.surface,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  viewToggle: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  viewBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  viewBtnActive: {
    borderBottomColor: C.tint,
  },
  list: {
    paddingBottom: 40,
  },
  gridItem: {
    width: GRID_ITEM_SIZE,
    height: GRID_ITEM_SIZE,
    margin: GAP / 2,
    backgroundColor: C.surfaceElevated,
    overflow: "hidden",
  },
  gridImage: {
    width: "100%",
    height: "100%",
  },
  gridTextItem: {
    flex: 1,
    padding: 8,
    justifyContent: "space-between",
  },
  gridText: {
    color: C.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  gridMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  gridMetaText: {
    color: C.textMuted,
    fontSize: 11,
  },
  listItem: {
    backgroundColor: C.surface,
    marginHorizontal: 14,
    marginVertical: 5,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  listText: {
    color: C.text,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 10,
  },
  listMeta: {
    flexDirection: "row",
    gap: 16,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  listMetaText: {
    color: C.textMuted,
    fontSize: 13,
  },
  quickRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, marginBottom: 10 },
  quickBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  quickBtnText: { fontSize: 12, fontWeight: "700" },
  kycSection: { marginHorizontal: 16, marginBottom: 14, borderRadius: 14, overflow: "hidden" },
  kycVerified: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F59E0B18", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#F59E0B55" },
  kycVerifiedTitle: { color: "#F59E0B", fontSize: 13, fontWeight: "800" },
  kycVerifiedSub: { color: C.textMuted, fontSize: 11, marginTop: 2, lineHeight: 16 },
  kycPending: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.warning + "18", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.warning + "55" },
  kycPendingTitle: { color: C.warning, fontSize: 13, fontWeight: "800" },
  kycPendingSub: { color: C.textMuted, fontSize: 11, marginTop: 2, lineHeight: 16 },
  kycUnverified: { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: C.border },
  kycUnverifiedInfo: { flexDirection: "row", alignItems: "center", gap: 10 },
  kycUnverifiedTitle: { color: C.text, fontSize: 13, fontWeight: "700" },
  kycUnverifiedSub: { color: C.textMuted, fontSize: 11, marginTop: 2, lineHeight: 16 },
  kycBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#F59E0B22", borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: "#F59E0B66" },
  kycBtnText: { color: "#F59E0B", fontSize: 13, fontWeight: "700" },
  emptyPosts: {
    alignItems: "center",
    paddingTop: 60,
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
  notLoggedIn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
  },
  notLoggedInText: {
    color: C.textSecondary,
    fontSize: 16,
    textAlign: "center",
  },
  signInBtn: {
    backgroundColor: C.tint,
    borderRadius: 14,
    paddingHorizontal: 32,
    paddingVertical: 12,
  },
  signInBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  settingsSheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingBottom: 36,
    paddingTop: 12,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.border,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: C.border,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sheetItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  sheetItemLogout: {
    borderBottomWidth: 0,
  },
  sheetIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetItemText: {
    flex: 1,
    gap: 2,
  },
  sheetItemTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: "700",
  },
  sheetItemSub: {
    color: C.textMuted,
    fontSize: 12,
  },
  sheetDivider: {
    height: 1,
    backgroundColor: C.border,
    marginVertical: 8,
  },
  sheetCancel: {
    alignItems: "center",
    marginTop: 12,
    paddingVertical: 14,
    backgroundColor: C.surfaceElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  sheetCancelText: {
    color: C.textSecondary,
    fontSize: 15,
    fontWeight: "600",
  },
});
