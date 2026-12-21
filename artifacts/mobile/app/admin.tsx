import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationsContext";
import { usePosts } from "@/contexts/PostsContext";
import { api } from "@/lib/api";
import {
  getGetAdminLiveStreamsQueryKey,
  useEndAdminLiveStream,
  useGetAdminLiveStreams,
} from "@workspace/api-client-react/generated/api";
import { REPORTS_KEY, type Report } from "@/components/PostCard";
import type { User } from "@/contexts/AuthContext";
import type { Post } from "@/contexts/PostsContext";

const C = Colors.dark;
// ─── types ───────────────────────────────────────────────────────────────────

interface AdminStats {
  totalUsers: number;
  totalTransactions: number;
  totalVolumeUsd: number;
  escrowLockedUsd: number;
  activeStreams: number;
  pendingKyc: number;
  totalCards: number;
  totalShops: number;
  openAlerts: number;
  pendingPinReset: number;
  totalWalletBalance: number;
}

interface AdminFee {
  id: string;
  transaction_type: string;
  fee_percentage: number;
  is_active: boolean;
}

interface CardTier {
  id: string;
  brand: string;
  card_level: string;
  selling_price: number;
  min_funding: number;
  is_active: boolean;
  description: string;
}

interface KycUser {
  id: string;
  email: string;
  full_name: string;
  username: string;
  kyc_status: "unverified" | "pending" | "verified";
  kyc_doc_url: string | null;
  created_at: string | null;
}

interface SecurityAlert {
  id: string;
  alert_time: string;
  intruder_id: string | null;
  event_details: string | null;
  boss_notified: boolean;
}

interface SecurityAuditLog {
  id: string;
  user_id: string | null;
  event_type: string;
  details: unknown;
  created_at: string;
}

interface AdminLiveStreamItem {
  id: string;
  title: string;
  stream_category?: string | null;
  created_at: string;
}

interface GodTrackingRow {
  user_id: string | null;
  latitude: number | null;
  longitude: number | null;
  last_active_at: string | null;
  last_country: string | null;
}

interface PinRequest {
  id: string;
  user_id: string;
  selfie_url: string | null;
  id_card_url: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

interface Transaction {
  id: string;
  sender_id: string | null;
  receiver_id: string | null;
  amount: number;
  type: string;
  status: string;
  currency: string;
  created_at: string;
}

interface BossIdentity {
  id?: string;
  boss_name: string;
  primary_whatsapp: string;
  secondary_whatsapp: string;
  primary_email: string;
  secondary_email: string;
  telegram?: string;
}

type Tab =
  | "overview"
  | "users"
  | "kyc"
  | "finance"
  | "cards"
  | "security"
  | "tracking"
  | "live"
  | "settings"
  | "stream"
  | "reports";

// ─── helpers ─────────────────────────────────────────────────────────────────

function timeAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function fmtUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

function adminHeaders(token?: string): Record<string, string> {
  return token ? { "x-admin-token": token } : {};
}

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = (name || "?").split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[s.avatarText, { fontSize: size * 0.36 }]}>{initials}</Text>
    </View>
  );
}

// ─── main screen ─────────────────────────────────────────────────────────────

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const { user: currentUser, isAdmin } = useAuth();
  const { broadcastNotification } = useNotifications();
  const { allPosts, shadowbanPost } = usePosts();

  // local (AsyncStorage) state
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [shadowbannedIds, setShadowbannedIds] = useState<Set<string>>(new Set());
  const [postCounts, setPostCounts] = useState<Record<string, number>>({});

  // supabase state
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [adminFees, setAdminFees] = useState<AdminFee[]>([]);
  const [cardTiers, setCardTiers] = useState<CardTier[]>([]);
  const [kycUsers, setKycUsers] = useState<KycUser[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [trackingRows, setTrackingRows] = useState<GodTrackingRow[]>([]);
  const [pinRequests, setPinRequests] = useState<PinRequest[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [boss, setBoss] = useState<BossIdentity | null>(null);

  // UI
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [streamFilter, setStreamFilter] = useState("");
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [showEditFeeModal, setShowEditFeeModal] = useState(false);
  const [showBossModal, setShowBossModal] = useState(false);
  const [selectedFee, setSelectedFee] = useState<AdminFee | null>(null);
  const [newFeeValue, setNewFeeValue] = useState("");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifBody, setNotifBody] = useState("");
  const [sending, setSending] = useState(false);
  const [bossForm, setBossForm] = useState<BossIdentity>({
    boss_name: "", primary_whatsapp: "", secondary_whatsapp: "",
    primary_email: "", secondary_email: "", telegram: "",
  });

  const liveStreamsQuery = useGetAdminLiveStreams({
    query: {
      queryKey: getGetAdminLiveStreamsQueryKey(),
      enabled: Boolean(isAdmin && currentUser?.adminToken),
      retry: false,
      staleTime: 0,
    },
    request: { headers: adminHeaders(currentUser?.adminToken) },
  });
  const endLiveStreamMutation = useEndAdminLiveStream({
    request: { headers: adminHeaders(currentUser?.adminToken) },
  });
  const liveStreams: AdminLiveStreamItem[] = liveStreamsQuery.data?.streams ?? [];
  const liveStreamError = liveStreamsQuery.error instanceof Error
    ? liveStreamsQuery.error.message
    : "";

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const pendingReports = reports.filter((r) => r.status === "pending");

  useEffect(() => {
    if (!isAdmin) { router.replace("/(tabs)"); return; }
    if (!currentUser?.adminToken) {
      Alert.alert(
        "Admin session expired",
        "Log out and sign in again with the admin account to open the dashboard.",
        [{ text: "OK", onPress: () => router.replace("/(tabs)") }],
      );
      return;
    }
    loadAll();
  }, [isAdmin, currentUser?.adminToken]);

  // ── data loading ────────────────────────────────────────────────────────────

  const loadLocalData = useCallback(async () => {
    try {
      const usersStr = await AsyncStorage.getItem("mbgramme_users");
      const loadedUsers: User[] = usersStr ? JSON.parse(usersStr) : [];
      setUsers(loadedUsers);
      setShadowbannedIds(new Set(loadedUsers.filter((u: any) => u.shadowbanned).map((u) => u.id)));

      const postsStr = await AsyncStorage.getItem("mbgramme_posts");
      const posts = postsStr ? JSON.parse(postsStr) : [];
      const counts: Record<string, number> = {};
      for (const p of posts) counts[p.userId] = (counts[p.userId] ?? 0) + 1;
      setPostCounts(counts);

      const reportsStr = await AsyncStorage.getItem(REPORTS_KEY);
      setReports(reportsStr ? JSON.parse(reportsStr) : []);
    } catch {/**/}
  }, []);

  const loadSupabaseData = useCallback(async () => {
    try {
      const headers = adminHeaders(currentUser?.adminToken);
      const [statsRes, feesRes, tiersRes, kycRes, alertsRes, auditRes, trackingRes, pinRes, txRes, bossRes] =
        await Promise.all([
          api<{ totalUsers: number } & AdminStats>("/admin/stats", { headers }),
          api<{ fees: AdminFee[] }>("/admin/fees", { headers }),
          api<{ cardTiers: CardTier[] }>("/admin/card-tiers", { headers }),
          api<{ kycRequests: KycUser[] }>("/admin/kyc", { headers }),
          api<{ alerts: SecurityAlert[] }>("/admin/security-alerts", { headers }),
          api<{ logs: SecurityAuditLog[] }>("/admin/security-audit-logs", { headers }),
          api<{ rows: GodTrackingRow[] }>("/admin/god-dashboard", { headers }),
          api<{ requests: PinRequest[] }>("/admin/pin-recovery", { headers }),
          api<{ transactions: Transaction[] }>("/admin/transactions?limit=30", { headers }),
          api<{ boss: BossIdentity | null }>("/admin/boss-identity", { headers }),
        ]);
      setStats(statsRes as AdminStats);
      setAdminFees(feesRes.fees ?? []);
      setCardTiers(tiersRes.cardTiers ?? []);
      setKycUsers(kycRes.kycRequests ?? []);
      setSecurityAlerts(alertsRes.alerts ?? []);
      setAuditLogs(auditRes.logs ?? []);
      setTrackingRows(trackingRes.rows ?? []);
      setPinRequests(pinRes.requests ?? []);
      setTransactions(txRes.transactions ?? []);
      if (bossRes.boss) {
        setBoss(bossRes.boss);
        setBossForm(bossRes.boss);
      }
    } catch (e: any) {
      // Supabase data is non-fatal — still show local data
    }
  }, [currentUser?.adminToken]);

  const loadLiveStreams = useCallback(async () => {
    await liveStreamsQuery.refetch();
  }, [liveStreamsQuery.refetch]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadLocalData(), loadSupabaseData(), loadLiveStreams()]);
    setLoading(false);
  }, [loadLocalData, loadSupabaseData, loadLiveStreams]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  // ── local user actions ───────────────────────────────────────────────────────

  const handleDeleteUser = (target: User) => {
    if (target.email === currentUser?.email) {
      Alert.alert("Error", "You cannot delete your own account."); return;
    }
    Alert.alert("Delete User", `Delete @${target.username}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          const updated = users.filter((u) => u.id !== target.id);
          await AsyncStorage.setItem("mbgramme_users", JSON.stringify(updated));
          setUsers(updated);
        },
      },
    ]);
  };

  const handleToggleAdmin = async (target: User) => {
    if (target.email === currentUser?.email) {
      Alert.alert("Error", "You cannot change your own admin status."); return;
    }
    Alert.alert(
      target.isAdmin ? `Remove admin from @${target.username}?` : `Make @${target.username} admin?`,
      undefined,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: target.isAdmin ? "Remove" : "Grant",
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            const updated = users.map((u) => u.id === target.id ? { ...u, isAdmin: !u.isAdmin } : u);
            await AsyncStorage.setItem("mbgramme_users", JSON.stringify(updated));
            setUsers(updated);
          },
        },
      ]
    );
  };

  const handleShadowban = async (target: User) => {
    const banned = shadowbannedIds.has(target.id);
    Alert.alert(banned ? `Unshadowban @${target.username}?` : `Shadowban @${target.username}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: banned ? "Unshadowban" : "Shadowban",
        onPress: async () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          const updated = users.map((u) => u.id === target.id ? { ...u, shadowbanned: !banned } : u);
          await AsyncStorage.setItem("mbgramme_users", JSON.stringify(updated));
          setUsers(updated);
          setShadowbannedIds((prev) => {
            const next = new Set(prev);
            if (banned) next.delete(target.id); else next.add(target.id);
            return next;
          });
        },
      },
    ]);
  };

  // ── Supabase actions ─────────────────────────────────────────────────────────

  const handleKycAction = async (user: KycUser, status: "verified" | "unverified") => {
    Alert.alert(
      status === "verified" ? `Approve KYC for ${user.full_name || user.email}?` : `Reject KYC?`,
      undefined,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: status === "verified" ? "Approve" : "Reject",
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            try {
              await api(`/admin/users/${user.id}/kyc`, {
                method: "PATCH",
                headers: adminHeaders(currentUser?.adminToken),
                body: JSON.stringify({ status }),
              });
              setKycUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, kyc_status: status } : u));
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch (e: any) {
              Alert.alert("Error", e.message);
            }
          },
        },
      ]
    );
  };

  const handleUpdateFee = async () => {
    if (!selectedFee) return;
    const val = parseFloat(newFeeValue);
    if (isNaN(val) || val < 0 || val > 100) {
      Alert.alert("Invalid", "Enter a value between 0 and 100"); return;
    }
    try {
      await api(`/admin/fees/${selectedFee.id}`, {
        method: "PATCH",
        headers: adminHeaders(currentUser?.adminToken),
        body: JSON.stringify({ feePercentage: val }),
      });
      setAdminFees((prev) => prev.map((f) => f.id === selectedFee.id ? { ...f, fee_percentage: val } : f));
      setShowEditFeeModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const handleResolveAlert = async (alert: SecurityAlert) => {
    try {
      await api(`/admin/security-alerts/${alert.id}/resolve`, {
        method: "POST",
        headers: adminHeaders(currentUser?.adminToken),
      });
      setSecurityAlerts((prev) => prev.map((a) => a.id === alert.id ? { ...a, boss_notified: true } : a));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const handlePinRequest = async (req: PinRequest, status: "approved" | "rejected") => {
    Alert.alert(`${status === "approved" ? "Approve" : "Reject"} PIN Reset?`, undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: status === "approved" ? "Approve" : "Reject",
        onPress: async () => {
          try {
            await api(`/admin/pin-recovery/${req.id}`, {
              method: "PATCH",
              headers: adminHeaders(currentUser?.adminToken),
              body: JSON.stringify({ status }),
            });
            setPinRequests((prev) => prev.map((r) => r.id === req.id ? { ...r, status } : r));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (e: any) {
            Alert.alert("Error", e.message);
          }
        },
      },
    ]);
  };

  const handleToggleCardTier = async (tier: CardTier) => {
    try {
      await api(`/admin/card-tiers/${tier.id}`, {
        method: "PATCH",
        headers: adminHeaders(currentUser?.adminToken),
        body: JSON.stringify({ isActive: !tier.is_active }),
      });
      setCardTiers((prev) => prev.map((t) => t.id === tier.id ? { ...t, is_active: !t.is_active } : t));
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const handleSaveBoss = async () => {
    try {
      await api("/admin/boss-identity", {
        method: "PATCH",
        headers: adminHeaders(currentUser?.adminToken),
        body: JSON.stringify({
          bossName: bossForm.boss_name,
          primaryWhatsapp: bossForm.primary_whatsapp,
          secondaryWhatsapp: bossForm.secondary_whatsapp,
          primaryEmail: bossForm.primary_email,
          secondaryEmail: bossForm.secondary_email,
          telegram: bossForm.telegram,
        }),
      });
      setBoss(bossForm);
      setShowBossModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const handleSendNotification = async () => {
    if (!notifTitle.trim() || !notifBody.trim()) return;
    setSending(true);
    try {
      await broadcastNotification(notifTitle.trim(), notifBody.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Sent!", `Delivered to all ${users.length} user(s).`);
      setNotifTitle(""); setNotifBody(""); setShowNotifModal(false);
    } catch { Alert.alert("Error", "Failed to send."); }
    finally { setSending(false); }
  };

  const handleReportAction = async (report: Report, action: "dismissed" | "removed") => {
    Alert.alert(action === "removed" ? "Remove Post" : "Dismiss Report", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: action === "removed" ? "Remove" : "Dismiss",
        style: action === "removed" ? "destructive" : "default",
        onPress: async () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          if (action === "removed") {
            try {
              await shadowbanPost(report.postId, currentUser?.adminToken);
            } catch {
              Alert.alert("Could not remove post", "Admin access is required, or the post could not be removed.");
              return;
            }
          }
          const updated = reports.map((r) => r.id === report.id ? { ...r, status: action } : r);
          await AsyncStorage.setItem(REPORTS_KEY, JSON.stringify(updated));
          setReports(updated);
        },
      },
    ]);
  };

  const handleNukePost = (post: Post) => {
    Alert.alert("Nuke Post", `Delete post by @${post.userUsername}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Nuke", style: "destructive",
        onPress: async () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          try {
            await shadowbanPost(post.id, currentUser?.adminToken);
          } catch {
            Alert.alert("Could not delete post", "Admin access is required, or the post could not be removed.");
          }
        },
      },
    ]);
  };

  const handleEndLiveStream = (stream: AdminLiveStreamItem) => {
    Alert.alert("End this live broadcast?", `Viewers will be disconnected from “${stream.title}”.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "End broadcast",
        style: "destructive",
        onPress: async () => {
          try {
            await endLiveStreamMutation.mutateAsync({ id: stream.id });
            await loadLiveStreams();
          } catch (error: any) {
            Alert.alert("Could not end live", error?.message || "The live service could not stop this broadcast.");
          }
        },
      },
    ]);
  };

  // ── tabs config ──────────────────────────────────────────────────────────────

  const TABS: { key: Tab; label: string; icon: keyof typeof Feather.glyphMap; badge?: number }[] = [
    { key: "overview",  label: "Overview",  icon: "grid" },
    { key: "users",     label: "Users",     icon: "users",    badge: users.length },
    { key: "kyc",       label: "KYC",       icon: "shield",   badge: kycUsers.filter(u => u.kyc_status === "pending").length },
    { key: "finance",   label: "Finance",   icon: "dollar-sign" },
    { key: "cards",     label: "Cards",     icon: "credit-card" },
    { key: "security",  label: "Security",  icon: "alert-triangle", badge: securityAlerts.filter(a => !a.boss_notified).length + auditLogs.length },
    { key: "tracking",  label: "Tracking",  icon: "map-pin" },
    { key: "live",      label: "Live",      icon: "radio",    badge: liveStreams.length },
    { key: "stream",    label: "Posts",     icon: "file-text" },
    { key: "reports",   label: "Reports",   icon: "flag",     badge: pendingReports.length },
    { key: "settings",  label: "Settings",  icon: "settings" },
  ];

  const filteredStream = streamFilter.trim()
    ? allPosts.filter((p) =>
        p.text.toLowerCase().includes(streamFilter.toLowerCase()) ||
        p.userName.toLowerCase().includes(streamFilter.toLowerCase())
      )
    : allPosts;

  // ── render ───────────────────────────────────────────────────────────────────

  if (!isAdmin) return null;

  return (
    <View style={[s.container, { paddingBottom: Platform.OS === "web" ? 34 : 0 }]}>
      {/* Header */}
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={C.text} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>Admin Console</Text>
          <View style={s.liveRow}>
            <View style={s.liveDot} />
            <Text style={s.liveText}>LIVE</Text>
          </View>
        </View>
        <TouchableOpacity onPress={onRefresh} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          {refreshing
            ? <ActivityIndicator size="small" color={C.tint} />
            : <Feather name="refresh-cw" size={20} color={C.textMuted} />
          }
        </TouchableOpacity>
      </View>

      {/* Quick stats strip */}
      {stats && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.statsStrip}>
          <StatPill icon="users"         label="Users"       value={stats.totalUsers}         />
          <StatPill icon="repeat"        label="Txns"        value={stats.totalTransactions}   />
          <StatPill icon="dollar-sign"   label="Volume"      value={fmtUsd(stats.totalVolumeUsd)} raw />
          <StatPill icon="lock"          label="Escrow"      value={fmtUsd(stats.escrowLockedUsd)} raw />
          <StatPill icon="radio"         label="Live"        value={stats.activeStreams}        color="#22C55E" />
          <StatPill icon="shield"        label="KYC"         value={stats.pendingKyc}           color={stats.pendingKyc > 0 ? C.warning : undefined} />
          <StatPill icon="alert-triangle" label="Alerts"    value={stats.openAlerts}           color={stats.openAlerts > 0 ? C.like : undefined} />
          <StatPill icon="credit-card"   label="Cards"       value={stats.totalCards}           />
        </ScrollView>
      )}

      {/* Notify button */}
      <TouchableOpacity style={s.notifyBtn} onPress={() => setShowNotifModal(true)} activeOpacity={0.85}>
        <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.notifyGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <Feather name="bell" size={16} color="#fff" />
          <Text style={s.notifyBtnText}>Broadcast Notification</Text>
        </LinearGradient>
      </TouchableOpacity>

      {/* Tab bar */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabBar}>
        {TABS.map(({ key, label, icon, badge }) => (
          <TouchableOpacity
            key={key}
            style={[s.tab, activeTab === key && s.tabActive]}
            onPress={() => setActiveTab(key)}
          >
            <Feather name={icon} size={13} color={activeTab === key ? C.tint : C.textMuted} />
            {badge != null && badge > 0 && (
              <View style={s.tabBadge}><Text style={s.tabBadgeText}>{badge}</Text></View>
            )}
            <Text style={[s.tabText, activeTab === key && s.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* ── OVERVIEW ─────────────────────────────────────────────────────────── */}
      {activeTab === "overview" && (
        <ScrollView
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
        >
          {/* Platform summary */}
          <SectionTitle title="Platform Summary" />
          <View style={s.gridRow}>
            <BigStatCard label="Registered Users"   value={stats?.totalUsers ?? users.length} icon="users" />
            <BigStatCard label="Total Transactions"  value={stats?.totalTransactions ?? 0}    icon="repeat" />
          </View>
          <View style={s.gridRow}>
            <BigStatCard label="Volume (USD)"        value={fmtUsd(stats?.totalVolumeUsd ?? 0)}   icon="dollar-sign" raw />
            <BigStatCard label="Wallet Balances"     value={fmtUsd(stats?.totalWalletBalance ?? 0)} icon="briefcase" raw />
          </View>
          <View style={s.gridRow}>
            <BigStatCard label="Virtual Cards"       value={stats?.totalCards ?? 0}   icon="credit-card" />
            <BigStatCard label="Active Shops"        value={stats?.totalShops ?? 0}   icon="shopping-bag" />
          </View>

          {/* Boss identity summary */}
          {boss && (
            <>
              <SectionTitle title="Boss Identity" />
              <View style={s.bossCard}>
                <Text style={s.bossName}>{boss.boss_name}</Text>
                <InfoRow icon="message-circle" iconColor="#25D366" label="WhatsApp" value={boss.primary_whatsapp} />
                <InfoRow icon="mail"           iconColor={C.tint}    label="Email"     value={boss.primary_email} />
                <TouchableOpacity style={s.editBtn} onPress={() => setShowBossModal(true)}>
                  <Feather name="edit-2" size={13} color={C.tint} />
                  <Text style={s.editBtnText}>Edit Identity</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* Recent transactions preview */}
          {transactions.length > 0 && (
            <>
              <SectionTitle title="Recent Transactions" action="See all" onAction={() => setActiveTab("finance")} />
              {transactions.slice(0, 5).map((t) => (
                <View key={t.id} style={s.txRow}>
                  <View style={[s.txTypeDot, { backgroundColor: t.status === "Completed" ? "#22C55E" : C.warning }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.txType}>{t.type} · {t.currency}</Text>
                    <Text style={s.txTime}>{timeAgo(t.created_at)}</Text>
                  </View>
                  <Text style={[s.txAmt, { color: t.status === "Completed" ? "#22C55E" : C.warning }]}>
                    ${Number(t.amount).toFixed(2)}
                  </Text>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      )}

      {/* ── USERS ────────────────────────────────────────────────────────────── */}
      {activeTab === "users" && (
        <FlatList
          data={users}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
          ListEmptyComponent={<Empty icon="users" text="No users registered yet" />}
          renderItem={({ item }) => {
            const banned = shadowbannedIds.has(item.id);
            return (
              <View style={[s.userCard, banned && s.userCardBanned]}>
                <Avatar name={item.name} size={44} />
                <View style={{ flex: 1 }}>
                  <View style={s.nameRow}>
                    <Text style={s.userName}>{item.name}</Text>
                    {item.isAdmin && <Badge label="Admin" color={C.tint} />}
                    {banned && <Badge label="Shadow" color={C.warning} />}
                  </View>
                  <Text style={s.userSub}>@{item.username} · {item.email}</Text>
                  <Text style={s.userMeta}>{postCounts[item.id] ?? 0} posts · Joined {new Date(item.createdAt).toLocaleDateString()}</Text>
                </View>
                <View style={s.iconRow}>
                  <IconBtn icon="eye-off"  active={banned}       color={C.warning} onPress={() => handleShadowban(item)} />
                  <IconBtn icon="shield"   active={item.isAdmin} color={C.tint}    onPress={() => handleToggleAdmin(item)} />
                  <IconBtn icon="trash-2"  danger                                  onPress={() => handleDeleteUser(item)} />
                </View>
              </View>
            );
          }}
        />
      )}

      {/* ── KYC ──────────────────────────────────────────────────────────────── */}
      {activeTab === "kyc" && (
        <FlatList
          data={kycUsers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
          ListEmptyComponent={<Empty icon="shield" text="No KYC requests" />}
          renderItem={({ item }) => (
            <View style={s.kycCard}>
              <View style={s.nameRow}>
                <Avatar name={item.full_name || item.email} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={s.userName}>{item.full_name || "—"}</Text>
                  <Text style={s.userSub}>{item.email}</Text>
                </View>
                <KycBadge status={item.kyc_status} />
              </View>
              <Text style={s.userMeta}>Registered {timeAgo(item.created_at)}</Text>
              {item.kyc_doc_url && (
                <Text style={[s.userSub, { color: C.tint }]} numberOfLines={1}>Doc: {item.kyc_doc_url}</Text>
              )}
              {item.kyc_status === "pending" && (
                <View style={s.kycActions}>
                  <TouchableOpacity style={s.approveBtn} onPress={() => handleKycAction(item, "verified")}>
                    <Feather name="check" size={14} color="#fff" />
                    <Text style={s.approveBtnText}>Approve</Text>
                  </TouchableOpacity>
                   <TouchableOpacity style={s.rejectBtn} onPress={() => handleKycAction(item, "unverified")}>
                    <Feather name="x" size={14} color="#fff" />
                    <Text style={s.rejectBtnText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      )}

      {/* ── FINANCE ──────────────────────────────────────────────────────────── */}
      {activeTab === "finance" && (
        <ScrollView
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
        >
          <SectionTitle title="Fee Schedule" />
          {adminFees.map((fee) => (
            <View key={fee.id} style={s.feeRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.feeName}>
                  {fee.transaction_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </Text>
                <Text style={[s.userMeta, { color: fee.is_active ? C.success : C.textMuted }]}>
                  {fee.is_active ? "Active" : "Disabled"}
                </Text>
              </View>
              <Text style={s.feeValue}>{fee.fee_percentage}%</Text>
              <TouchableOpacity
                style={s.editIconBtn}
                onPress={() => { setSelectedFee(fee); setNewFeeValue(String(fee.fee_percentage)); setShowEditFeeModal(true); }}
              >
                <Feather name="edit-2" size={14} color={C.tint} />
              </TouchableOpacity>
            </View>
          ))}

          <SectionTitle title="Recent Transactions" />
          {transactions.map((t) => (
            <View key={t.id} style={s.txRow}>
              <View style={[s.txTypeDot, { backgroundColor: t.status === "Completed" ? "#22C55E" : C.warning }]} />
              <View style={{ flex: 1 }}>
                <Text style={s.txType}>{t.type} · {t.status}</Text>
                <Text style={s.txTime}>{t.currency} · {timeAgo(t.created_at)}</Text>
              </View>
              <Text style={[s.txAmt, { color: t.status === "Completed" ? "#22C55E" : C.warning }]}>
                ${Number(t.amount).toFixed(2)}
              </Text>
            </View>
          ))}
          {transactions.length === 0 && <Empty icon="dollar-sign" text="No transactions yet" />}
        </ScrollView>
      )}

      {/* ── CARDS ────────────────────────────────────────────────────────────── */}
      {activeTab === "cards" && (
        <FlatList
          data={cardTiers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
          ListHeaderComponent={<SectionTitle title="Card Tier Catalog" />}
          ListEmptyComponent={<Empty icon="credit-card" text="No card tiers configured" />}
          renderItem={({ item }) => (
            <View style={[s.cardTierRow, !item.is_active && s.cardTierInactive]}>
              <View style={[s.brandChip, { backgroundColor: item.brand === "VISA" ? "#1A1F71" : "#EB001B22" }]}>
                <Text style={[s.brandChipText, { color: item.brand === "VISA" ? "#fff" : "#EB001B" }]}>
                  {item.brand}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTierName}>{item.card_level}</Text>
                <Text style={s.userMeta}>Min. fund: ${item.min_funding.toFixed(2)}</Text>
                {item.description ? <Text style={[s.userMeta, { color: C.textSecondary }]}>{item.description}</Text> : null}
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <Text style={s.tierPrice}>${item.selling_price.toFixed(2)}</Text>
                <TouchableOpacity
                  style={[s.toggleBtn, { backgroundColor: item.is_active ? "#22C55E22" : C.surfaceElevated }]}
                  onPress={() => handleToggleCardTier(item)}
                >
                  <Text style={{ color: item.is_active ? "#22C55E" : C.textMuted, fontSize: 11, fontWeight: "700" }}>
                    {item.is_active ? "Active" : "Disabled"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      {/* ── SECURITY ─────────────────────────────────────────────────────────── */}
      {activeTab === "security" && (
        <ScrollView
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
        >
          <SectionTitle title="Security Alerts" />
          {securityAlerts.length === 0 && <Empty icon="shield" text="No security alerts" />}
          {securityAlerts.map((alert) => (
            <View key={alert.id} style={[s.alertCard, alert.boss_notified && { opacity: 0.5 }]}>
              <View style={s.nameRow}>
                <View style={[s.severityDot, { backgroundColor: alert.boss_notified ? C.textMuted : "#EF4444" }]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.alertType}>Security alert</Text>
                  <Text style={s.userSub}>{alert.event_details || "No details"}</Text>
                </View>
                <Text style={s.userMeta}>{timeAgo(alert.alert_time)}</Text>
              </View>
              {!alert.boss_notified && (
                <TouchableOpacity style={s.resolveBtn} onPress={() => handleResolveAlert(alert)}>
                  <Feather name="check-circle" size={13} color="#22C55E" />
                  <Text style={s.resolveBtnText}>Resolve</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}

          <SectionTitle title="PIN Recovery Requests" />
          {pinRequests.length === 0 && <Empty icon="key" text="No PIN recovery requests" />}
          {pinRequests.map((req) => (
            <View key={req.id} style={s.alertCard}>
              <View style={s.nameRow}>
                <Feather name="key" size={16} color={C.tint} />
                <View style={{ flex: 1 }}>
                  <Text style={s.alertType}>PIN Reset · {req.status}</Text>
                  <Text style={s.userMeta}>{timeAgo(req.created_at)}</Text>
                </View>
                <View style={[s.severityDot, { backgroundColor: req.status === "pending" ? C.warning : req.status === "approved" ? "#22C55E" : C.like }]} />
              </View>
              {req.status === "pending" && (
                <View style={s.kycActions}>
                  <TouchableOpacity style={s.approveBtn} onPress={() => handlePinRequest(req, "approved")}>
                    <Feather name="check" size={13} color="#fff" />
                    <Text style={s.approveBtnText}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.rejectBtn} onPress={() => handlePinRequest(req, "rejected")}>
                    <Feather name="x" size={13} color="#fff" />
                    <Text style={s.rejectBtnText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      )}

      {/* ── GOD TRACKING ─────────────────────────────────────────────────────── */}
      {activeTab === "tracking" && (
        <ScrollView
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
        >
          <SectionTitle title="User Location Tracking" action="Refresh" onAction={onRefresh} />
          <Text style={s.userSub}>
            Live rows from god_tracking_dashboard. Only the user id, coordinates,
            country, and last activity are shown.
          </Text>
          {trackingRows.length === 0 && (
            <Empty icon="map-pin" text="No tracking rows" sub="No user location has been recorded yet" />
          )}
          {trackingRows.map((row, index) => (
            <View key={`${row.user_id ?? "unknown"}-${row.last_active_at ?? index}`} style={s.alertCard}>
              <View style={s.nameRow}>
                <Feather name="map-pin" size={16} color={C.tint} />
                <View style={{ flex: 1 }}>
                  <Text style={s.alertType}>{row.last_country || "Unknown country"}</Text>
                  <Text style={s.userSub}>{row.user_id || "Unknown user"}</Text>
                </View>
                <Text style={s.userMeta}>
                  {row.last_active_at ? timeAgo(row.last_active_at) : "No activity"}
                </Text>
              </View>
              <Text style={s.userMeta}>
                Coordinates: {row.latitude ?? "—"}, {row.longitude ?? "—"}
              </Text>
            </View>
          ))}
        </ScrollView>
      )}

      {/* ── LIVE STREAM ───────────────────────────────────────────────────────── */}
      {activeTab === "stream" && (
        <View style={{ flex: 1 }}>
          <View style={s.searchBar}>
            <Feather name="search" size={16} color={C.textMuted} />
            <TextInput
              style={s.searchInput}
              placeholder="Filter posts..."
              placeholderTextColor={C.textMuted}
              value={streamFilter}
              onChangeText={setStreamFilter}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {streamFilter ? <TouchableOpacity onPress={() => setStreamFilter("")}><Feather name="x" size={14} color={C.textMuted} /></TouchableOpacity> : null}
          </View>
          <FlatList
            data={filteredStream}
            keyExtractor={(item) => item.id}
            contentContainerStyle={s.list}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={<Empty icon="activity" text="No posts in stream" />}
            ListHeaderComponent={
              <View style={s.liveRow}>
                <View style={s.liveDot} />
                <Text style={[s.userMeta, { color: C.success }]}>{filteredStream.length} posts</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={[s.streamCard, item.shadowbanned && s.streamCardBanned]}>
                <View style={s.nameRow}>
                  <Avatar name={item.userName} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.userName}>{item.userName}</Text>
                    <Text style={s.userMeta}>@{item.userUsername} · ❤️ {item.likes.length} · 💬 {item.comments.length}</Text>
                  </View>
                  {item.shadowbanned && <Badge label="Shadow" color={C.warning} />}
                </View>
                {item.text ? <Text style={s.postText} numberOfLines={3}>{item.text}</Text> : null}
                <View style={s.streamActions}>
                  <TouchableOpacity
                    style={[s.streamActionBtn, item.shadowbanned ? s.streamActionActive : s.streamActionDefault]}
                    onPress={async () => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      try {
                        await shadowbanPost(item.id, currentUser?.adminToken);
                      } catch {
                        Alert.alert("Could not remove post", "Admin access is required, or the post could not be removed.");
                      }
                    }}
                  >
                    <Feather name="eye-off" size={13} color={item.shadowbanned ? C.warning : C.textMuted} />
                    <Text style={[s.streamActionText, item.shadowbanned && { color: C.warning }]}>
                      {item.shadowbanned ? "Unshadow" : "Shadowban"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.nukeBtn} onPress={() => handleNukePost(item)}>
                    <Feather name="zap" size={13} color="#fff" />
                    <Text style={s.nukeBtnText}>Nuke</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        </View>
      )}

      {activeTab === "live" && (
        <FlatList
          data={liveStreams}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
          ListHeaderComponent={
            liveStreamError ? (
              <Text style={s.liveAdminError}>{liveStreamError}</Text>
            ) : (
              <SectionTitle title="Provider-verified Mbgramme broadcasts" action="Refresh" onAction={loadLiveStreams} />
            )
          }
          ListEmptyComponent={
            <Empty
              icon="radio"
              text={liveStreamError.includes("503") || liveStreamError.toLowerCase().includes("livekit")
                ? "Add LiveKit server settings to manage real broadcasts."
                : "No active Mbgramme broadcasts"}
            />
          }
          renderItem={({ item }) => (
            <View style={s.adminLiveCard}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={s.liveRow}><View style={s.liveDot} /><Text style={[s.userMeta, { color: C.success }]}>LIVE</Text></View>
                <Text style={s.userName}>{item.title}</Text>
                <Text style={s.userMeta}>{item.stream_category || "General"} · started {timeAgo(item.created_at)}</Text>
              </View>
              <TouchableOpacity style={s.endLiveButton} onPress={() => handleEndLiveStream(item)}>
                <Text style={s.endLiveButtonText}>End live</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}

      {/* ── REPORTS ───────────────────────────────────────────────────────────── */}
      {activeTab === "reports" && (
        <FlatList
          data={reports}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<Empty icon="flag" text="No reports" sub="User reports will appear here" />}
          renderItem={({ item }) => (
            <View style={[s.reportCard, item.status !== "pending" && { opacity: 0.6 }]}>
              <View style={s.nameRow}>
                <View style={[s.severityDot, { backgroundColor: item.status === "pending" ? C.like : C.success }]} />
                <Text style={[s.feeName, { flex: 1 }]}>{item.reason}</Text>
                <Text style={s.userMeta}>{new Date(item.createdAt).toLocaleDateString()}</Text>
              </View>
              <View style={s.reportPreview}>
                <Text style={[s.userSub, { color: C.tint }]}>@{item.postAuthorUsername}</Text>
                <Text style={s.postText} numberOfLines={2}>{item.postText || "(no text)"}</Text>
              </View>
              <Text style={s.userMeta}>Reported by: {item.reportedByName}</Text>
              {item.status === "pending" ? (
                <View style={s.kycActions}>
                  <TouchableOpacity style={s.approveBtn} onPress={() => handleReportAction(item, "dismissed")}>
                    <Feather name="check" size={13} color="#fff" /><Text style={s.approveBtnText}>Dismiss</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.rejectBtn} onPress={() => handleReportAction(item, "removed")}>
                    <Feather name="trash-2" size={13} color="#fff" /><Text style={s.rejectBtnText}>Remove Post</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={s.resolvedTag}>
                  <Text style={s.resolvedTagText}>{item.status === "removed" ? "Post removed" : "Dismissed"}</Text>
                </View>
              )}
            </View>
          )}
        />
      )}

      {/* ── SETTINGS ─────────────────────────────────────────────────────────── */}
      {activeTab === "settings" && (
        <ScrollView
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
        >
          <SectionTitle title="Boss Identity" />
          {boss ? (
            <View style={s.bossCard}>
              <Text style={s.bossName}>{boss.boss_name}</Text>
              <InfoRow icon="message-circle" iconColor="#25D366" label="WhatsApp 1"   value={boss.primary_whatsapp} />
              <InfoRow icon="message-circle" iconColor="#25D366" label="WhatsApp 2"   value={boss.secondary_whatsapp} />
              <InfoRow icon="mail"           iconColor={C.tint}   label="Email 1"      value={boss.primary_email} />
              <InfoRow icon="mail"           iconColor={C.tint}   label="Email 2"      value={boss.secondary_email} />
              {boss.telegram ? <InfoRow icon="send" iconColor="#2CA5E0" label="Telegram" value={boss.telegram} /> : null}
              <TouchableOpacity style={s.editBtn} onPress={() => setShowBossModal(true)}>
                <Feather name="edit-2" size={13} color={C.tint} />
                <Text style={s.editBtnText}>Edit Boss Identity</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={s.editBtn} onPress={() => setShowBossModal(true)}>
              <Feather name="plus" size={13} color={C.tint} />
              <Text style={s.editBtnText}>Set Boss Identity</Text>
            </TouchableOpacity>
          )}

          <SectionTitle title="Platform" />
          <View style={s.settingsCard}>
            <View style={s.settingsRow}>
              <Feather name="database" size={16} color="#22C55E" />
              <Text style={s.settingsLabel}>Supabase Connected</Text>
              <View style={s.connectedDot} />
            </View>
            <View style={s.settingsRow}>
              <Feather name="users" size={16} color={C.tint} />
              <Text style={s.settingsLabel}>Local Users</Text>
              <Text style={s.settingsValue}>{users.length}</Text>
            </View>
            <View style={s.settingsRow}>
              <Feather name="credit-card" size={16} color="#F59E0B" />
              <Text style={s.settingsLabel}>Card Tiers</Text>
              <Text style={s.settingsValue}>{cardTiers.length}</Text>
            </View>
            <View style={s.settingsRow}>
              <Feather name="percent" size={16} color={C.tint} />
              <Text style={s.settingsLabel}>Fee Types</Text>
              <Text style={s.settingsValue}>{adminFees.length}</Text>
            </View>
          </View>
        </ScrollView>
      )}

      {/* ── MODALS ───────────────────────────────────────────────────────────── */}

      {/* Notification Modal */}
      <Modal visible={showNotifModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowNotifModal(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.modal, { paddingTop: Platform.OS === "web" ? 60 : 20 }]}>
            <ModalHeader title="Broadcast Notification" onClose={() => setShowNotifModal(false)} />
            <Text style={s.modalSub}>Delivered to all {users.length} user(s) via in-app notification.</Text>
            <Text style={s.fieldLabel}>Title</Text>
            <TextInput style={s.fieldInput} placeholder="e.g. New Feature!" placeholderTextColor={C.textMuted} value={notifTitle} onChangeText={setNotifTitle} maxLength={60} />
            <Text style={s.fieldLabel}>Message</Text>
            <TextInput style={[s.fieldInput, { height: 100, textAlignVertical: "top" }]} placeholder="Write your message..." placeholderTextColor={C.textMuted} value={notifBody} onChangeText={setNotifBody} multiline maxLength={300} />
            <Text style={s.charCount}>{notifBody.length}/300</Text>
            <TouchableOpacity
              style={[s.primaryBtn, { opacity: notifTitle.trim() && notifBody.trim() && !sending ? 1 : 0.4 }]}
              onPress={handleSendNotification}
              disabled={!notifTitle.trim() || !notifBody.trim() || sending}
            >
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.primaryBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Feather name="send" size={16} color="#fff" />
                <Text style={s.primaryBtnText}>{sending ? "Sending..." : "Send to All"}</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Fee Modal */}
      <Modal visible={showEditFeeModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowEditFeeModal(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[s.modal, { paddingTop: Platform.OS === "web" ? 60 : 20 }]}>
            <ModalHeader title="Edit Fee" onClose={() => setShowEditFeeModal(false)} />
            {selectedFee && (
              <>
                <Text style={s.modalSub}>
                  {selectedFee.transaction_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </Text>
                <Text style={s.fieldLabel}>Fee Percentage (%)</Text>
                <TextInput
                  style={s.fieldInput}
                  placeholder="e.g. 1.5"
                  placeholderTextColor={C.textMuted}
                  value={newFeeValue}
                  onChangeText={setNewFeeValue}
                  keyboardType="decimal-pad"
                />
                <TouchableOpacity style={s.primaryBtn} onPress={handleUpdateFee}>
                  <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.primaryBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                    <Feather name="save" size={16} color="#fff" />
                    <Text style={s.primaryBtnText}>Save Fee</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Boss Identity Modal */}
      <Modal visible={showBossModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowBossModal(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView style={[s.modal, { paddingTop: Platform.OS === "web" ? 60 : 20 }]} contentContainerStyle={{ paddingBottom: 40 }}>
            <ModalHeader title="Edit Boss Identity" onClose={() => setShowBossModal(false)} />
            {(["boss_name", "primary_whatsapp", "secondary_whatsapp", "primary_email", "secondary_email", "telegram"] as (keyof BossIdentity)[]).map((field) => (
              <View key={field}>
                <Text style={s.fieldLabel}>{field.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}</Text>
                <TextInput
                  style={s.fieldInput}
                  value={bossForm[field] as string}
                  onChangeText={(v) => setBossForm((prev) => ({ ...prev, [field]: v }))}
                  placeholderTextColor={C.textMuted}
                  placeholder={field}
                  keyboardType={field.includes("email") ? "email-address" : "default"}
                  autoCapitalize="none"
                />
              </View>
            ))}
            <TouchableOpacity style={[s.primaryBtn, { marginTop: 8 }]} onPress={handleSaveBoss}>
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.primaryBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Feather name="save" size={16} color="#fff" />
                <Text style={s.primaryBtnText}>Save Identity</Text>
              </LinearGradient>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ─── sub-components ──────────────────────────────────────────────────────────

function StatPill({ icon, label, value, color, raw }: {
  icon: keyof typeof Feather.glyphMap; label: string; value: number | string; color?: string; raw?: boolean;
}) {
  return (
    <View style={s.statPill}>
      <Feather name={icon} size={13} color={color ?? C.tint} />
      <Text style={[s.statPillValue, color ? { color } : {}]}>{raw ? value : value}</Text>
      <Text style={s.statPillLabel}>{label}</Text>
    </View>
  );
}

function BigStatCard({ label, value, icon, raw }: { label: string; value: number | string; icon: keyof typeof Feather.glyphMap; raw?: boolean }) {
  return (
    <View style={s.bigStat}>
      <Feather name={icon} size={20} color={C.tint} />
      <Text style={s.bigStatValue}>{raw ? value : value}</Text>
      <Text style={s.bigStatLabel}>{label}</Text>
    </View>
  );
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.sectionHeader}>
      <Text style={s.sectionTitle}>{title}</Text>
      {action && onAction && (
        <TouchableOpacity onPress={onAction}><Text style={s.sectionAction}>{action}</Text></TouchableOpacity>
      )}
    </View>
  );
}

function InfoRow({ icon, iconColor, label, value }: { icon: keyof typeof Feather.glyphMap; iconColor: string; label: string; value: string }) {
  return (
    <View style={s.infoRow}>
      <Feather name={icon} size={13} color={iconColor} />
      <Text style={s.infoLabel}>{label}:</Text>
      <Text style={s.infoValue} numberOfLines={1}>{value || "—"}</Text>
    </View>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[s.badge, { backgroundColor: color + "22", borderColor: color + "55" }]}>
      <Text style={[s.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function KycBadge({ status }: { status: string }) {
  const color = status === "verified" ? "#22C55E" : status === "pending" ? C.warning : C.textMuted;
  return <Badge label={status} color={color} />;
}

function IconBtn({ icon, active, color, danger, onPress }: {
  icon: keyof typeof Feather.glyphMap; active?: boolean; color?: string; danger?: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[s.iconBtn, active ? { backgroundColor: (color ?? C.tint) + "22" } : danger ? { backgroundColor: C.like + "22" } : s.iconBtnDefault]}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Feather name={icon} size={14} color={active ? (color ?? C.tint) : danger ? C.like : C.textMuted} />
    </TouchableOpacity>
  );
}

function ModalHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={s.modalHeader}>
      <Text style={s.modalTitle}>{title}</Text>
      <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
        <Feather name="x" size={22} color={C.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

function Empty({ icon, text, sub }: { icon: keyof typeof Feather.glyphMap; text: string; sub?: string }) {
  return (
    <View style={s.empty}>
      <Feather name={icon} size={36} color={C.textMuted} />
      <Text style={s.emptyText}>{text}</Text>
      {sub && <Text style={s.emptySub}>{sub}</Text>}
    </View>
  );
}

function severityColor(severity: string): string {
  if (severity === "critical") return "#EF4444";
  if (severity === "high") return "#F97316";
  if (severity === "medium") return "#F59E0B";
  return "#22C55E";
}

// ─── styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container:       { flex: 1, backgroundColor: C.background },
  header:          { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, gap: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  headerCenter:    { flex: 1, alignItems: "center", gap: 3 },
  headerTitle:     { color: C.text, fontSize: 16, fontWeight: "800" },
  liveRow:         { flexDirection: "row", alignItems: "center", gap: 5 },
  liveDot:         { width: 7, height: 7, borderRadius: 4, backgroundColor: C.success },
  liveText:        { color: C.success, fontSize: 10, fontWeight: "800", letterSpacing: 1 },

  statsStrip:      { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  statPill:        { backgroundColor: C.surface, borderRadius: 12, padding: 10, alignItems: "center", gap: 3, borderWidth: 1, borderColor: C.border, minWidth: 70 },
  statPillValue:   { color: C.text, fontSize: 14, fontWeight: "800" },
  statPillLabel:   { color: C.textMuted, fontSize: 9, fontWeight: "600" },

  notifyBtn:       { marginHorizontal: 14, marginBottom: 8, borderRadius: 12, overflow: "hidden" },
  notifyGrad:      { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 11 },
  notifyBtnText:   { color: "#fff", fontSize: 14, fontWeight: "700" },

  tabBar:          { paddingHorizontal: 12, gap: 6, marginBottom: 6 },
  tab:             { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, gap: 5 },
  tabActive:       { backgroundColor: C.tint + "22", borderColor: C.tint + "55" },
  tabBadge:        { backgroundColor: C.like, borderRadius: 8, paddingHorizontal: 4, paddingVertical: 1 },
  tabBadgeText:    { color: "#fff", fontSize: 8, fontWeight: "800" },
  tabText:         { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  tabTextActive:   { color: C.tint },

  list:            { padding: 14, paddingBottom: 60 },

  gridRow:         { flexDirection: "row", gap: 10, marginBottom: 10 },
  bigStat:         { flex: 1, backgroundColor: C.surface, borderRadius: 14, padding: 14, alignItems: "center", gap: 5, borderWidth: 1, borderColor: C.border },
  bigStatValue:    { color: C.text, fontSize: 20, fontWeight: "900" },
  bigStatLabel:    { color: C.textMuted, fontSize: 10, textAlign: "center", fontWeight: "600" },

  sectionHeader:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8, marginTop: 12 },
  sectionTitle:    { color: C.text, fontSize: 14, fontWeight: "800" },
  sectionAction:   { color: C.tint, fontSize: 12, fontWeight: "600" },

  bossCard:        { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: C.border, marginBottom: 8 },
  bossName:        { color: C.text, fontSize: 16, fontWeight: "800", marginBottom: 4 },
  infoRow:         { flexDirection: "row", alignItems: "center", gap: 8 },
  infoLabel:       { color: C.textMuted, fontSize: 12, fontWeight: "600", width: 100 },
  infoValue:       { color: C.text, fontSize: 12, fontWeight: "600", flex: 1 },

  editBtn:         { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: C.tint + "15", borderRadius: 10, borderWidth: 1, borderColor: C.tint + "40", alignSelf: "flex-start", marginTop: 4 },
  editBtnText:     { color: C.tint, fontSize: 12, fontWeight: "700" },

  txRow:           { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 12, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: C.border },
  txTypeDot:       { width: 8, height: 8, borderRadius: 4 },
  txType:          { color: C.text, fontSize: 12, fontWeight: "700" },
  txTime:          { color: C.textMuted, fontSize: 11, marginTop: 1 },
  txAmt:           { fontSize: 13, fontWeight: "800" },

  userCard:        { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 10 },
  userCardBanned:  { borderColor: C.warning + "55", backgroundColor: C.warning + "06" },
  nameRow:         { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  userName:        { color: C.text, fontSize: 14, fontWeight: "700" },
  userSub:         { color: C.textMuted, fontSize: 12, marginTop: 1 },
  userMeta:        { color: C.textMuted, fontSize: 10, marginTop: 2 },
  liveAdminError:  { color: C.warning, backgroundColor: C.surface, borderRadius: 12, padding: 12, marginBottom: 10, overflow: "hidden" },
  adminLiveCard:   { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  endLiveButton:   { backgroundColor: C.like, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  endLiveButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  iconRow:         { flexDirection: "row", gap: 5 },
  iconBtn:         { padding: 7, borderRadius: 10 },
  iconBtnDefault:  { backgroundColor: C.surfaceElevated },

  kycCard:         { backgroundColor: C.surface, borderRadius: 14, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 8 },
  kycActions:      { flexDirection: "row", gap: 8, marginTop: 4 },
  approveBtn:      { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 9, borderRadius: 10, backgroundColor: "#22C55E" },
  approveBtnText:  { color: "#fff", fontSize: 13, fontWeight: "700" },
  rejectBtn:       { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 9, borderRadius: 10, backgroundColor: C.like },
  rejectBtnText:   { color: "#fff", fontSize: 13, fontWeight: "700" },

  feeRow:          { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 12, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: C.border, gap: 10 },
  feeName:         { color: C.text, fontSize: 13, fontWeight: "700" },
  feeValue:        { color: "#F59E0B", fontSize: 15, fontWeight: "900" },
  editIconBtn:     { padding: 8, backgroundColor: C.tint + "15", borderRadius: 10 },

  cardTierRow:     { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 10 },
  cardTierInactive: { opacity: 0.5 },
  brandChip:       { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, minWidth: 80, alignItems: "center" },
  brandChipText:   { fontSize: 12, fontWeight: "900" },
  cardTierName:    { color: C.text, fontSize: 14, fontWeight: "700" },
  tierPrice:       { color: "#F59E0B", fontSize: 16, fontWeight: "900" },
  toggleBtn:       { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },

  alertCard:       { backgroundColor: C.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 8 },
  alertType:       { color: C.text, fontSize: 13, fontWeight: "700" },
  severityDot:     { width: 10, height: 10, borderRadius: 5 },
  resolveBtn:      { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: "#22C55E22", borderRadius: 10, alignSelf: "flex-start", borderWidth: 1, borderColor: "#22C55E44" },
  resolveBtnText:  { color: "#22C55E", fontSize: 12, fontWeight: "700" },

  streamCard:      { backgroundColor: C.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 8 },
  streamCardBanned: { borderColor: C.warning + "55", backgroundColor: C.warning + "05" },
  postText:        { color: C.textSecondary, fontSize: 13, lineHeight: 18 },
  streamActions:   { flexDirection: "row", gap: 8 },
  streamActionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  streamActionDefault: { borderColor: C.border, backgroundColor: C.surfaceElevated },
  streamActionActive:  { borderColor: C.warning + "55", backgroundColor: C.warning + "15" },
  streamActionText: { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  nukeBtn:         { flex: 0.5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 10, backgroundColor: C.like, borderWidth: 1, borderColor: C.like },
  nukeBtnText:     { color: "#fff", fontSize: 12, fontWeight: "700" },

  reportCard:      { backgroundColor: C.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border, gap: 8 },
  reportPreview:   { backgroundColor: C.surfaceElevated, borderRadius: 10, padding: 10, gap: 4, borderLeftWidth: 3, borderLeftColor: C.like },
  resolvedTag:     { alignSelf: "flex-start", backgroundColor: C.surfaceElevated, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  resolvedTagText: { color: C.textMuted, fontSize: 11, fontWeight: "600" },

  settingsCard:    { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: C.border },
  settingsRow:     { flexDirection: "row", alignItems: "center", gap: 10 },
  settingsLabel:   { flex: 1, color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  settingsValue:   { color: C.text, fontSize: 13, fontWeight: "700" },
  connectedDot:    { width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E" },

  avatar:          { backgroundColor: C.tint + "33", alignItems: "center", justifyContent: "center" },
  avatarText:      { color: C.tint, fontWeight: "700" },
  badge:           { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  badgeText:       { fontSize: 9, fontWeight: "700" },

  searchBar:       { flexDirection: "row", alignItems: "center", marginHorizontal: 14, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, gap: 8 },
  searchInput:     { flex: 1, color: C.text, fontSize: 14 },

  empty:           { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyText:       { color: C.textMuted, fontSize: 15 },
  emptySub:        { color: C.textMuted, fontSize: 12, textAlign: "center" },

  modal:           { flex: 1, backgroundColor: C.background, padding: 16 },
  modalHeader:     { flexDirection: "row", alignItems: "center", paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: C.border, marginBottom: 16 },
  modalTitle:      { flex: 1, color: C.text, fontSize: 17, fontWeight: "800", textAlign: "center" },
  modalSub:        { color: C.textSecondary, fontSize: 13, marginBottom: 16, lineHeight: 18 },
  fieldLabel:      { color: C.textSecondary, fontSize: 12, fontWeight: "600", marginBottom: 4, marginTop: 8 },
  fieldInput:      { backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 15 },
  charCount:       { color: C.textMuted, fontSize: 11, textAlign: "right", marginTop: 4, marginBottom: 8 },
  primaryBtn:      { borderRadius: 14, overflow: "hidden", marginTop: 16 },
  primaryBtnGrad:  { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 15 },
  primaryBtnText:  { color: "#fff", fontSize: 15, fontWeight: "700" },
});
