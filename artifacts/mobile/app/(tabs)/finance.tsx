/**
 * Finance Hub — Central Fintech screen for Mbgramme
 * Send · Receive · Cards · Exchange · Mobile Money · Crypto
 */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useMarketplace } from "@/contexts/MarketplaceContext";
import { api } from "@/lib/api";

const C = Colors.dark;

interface CardTier {
  id: string; brand: string; card_level: string;
  selling_price: number; min_funding: number;
}
interface AdminFee {
  transaction_type: string; fee_percentage: number;
}
interface SbTransaction {
  id: string; amount: number; description?: string;
  type?: string; status?: string; currency?: string;
  created_at: string; sender_id: string; receiver_id?: string;
}
interface SbProfile {
  balance: number; kyc_status: string; full_name: string;
}

function fmt(n: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
}

/* ── Quick Action Button ── */
function QAction({ icon, label, color, onPress }: { icon: string; label: string; color: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={qa.wrap} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }} activeOpacity={0.8}>
      <View style={[qa.icon, { backgroundColor: color + "22", borderColor: color + "44" }]}>
        <Ionicons name={icon as any} size={22} color={color} />
      </View>
      <Text style={qa.label}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ── Service Tile ── */
function ServiceTile({ icon, label, sub, color, locked, onPress }: {
  icon: string; label: string; sub: string; color: string; locked?: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity style={st.tile} onPress={onPress} activeOpacity={0.8}>
      <LinearGradient colors={[color + "22", color + "08"]} style={st.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <View style={st.top}>
          <View style={[st.iconBox, { backgroundColor: color + "22" }]}>
            <Ionicons name={icon as any} size={20} color={color} />
          </View>
          {locked && <Ionicons name="lock-closed" size={12} color={C.textMuted} style={st.lock} />}
        </View>
        <Text style={st.label}>{label}</Text>
        <Text style={st.sub}>{sub}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export default function FinanceScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { wallet: pgWallet } = useMarketplace();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sbProfile, setSbProfile] = useState<SbProfile | null>(null);
  const [cardTiers, setCardTiers] = useState<CardTier[]>([]);
  const [adminFees, setAdminFees] = useState<AdminFee[]>([]);
  const [recentTx, setRecentTx] = useState<SbTransaction[]>([]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    try {
      const dash = await api<{
        profile: SbProfile | null;
        transactions: SbTransaction[];
        cardTiers: CardTier[];
        adminFees: AdminFee[];
      }>(`/sb/dashboard?userId=${encodeURIComponent(user.id)}`, {
        headers: user.sessionToken ? { Authorization: `Bearer ${user.sessionToken}` } : {},
      });
      setSbProfile(dash.profile);
      setCardTiers(dash.cardTiers ?? []);
      setAdminFees(dash.adminFees ?? []);
      setRecentTx((dash.transactions ?? []).slice(0, 5));
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const onRefresh = useCallback(async () => { setRefreshing(true); await fetchData(); setRefreshing(false); }, [fetchData]);

  const totalBalance = (sbProfile?.balance ?? 0) + (pgWallet?.availableBalance ?? 0);
  const isKycVerified = sbProfile?.kyc_status?.toLowerCase() === "verified";

  const getDepositFee = () => adminFees.find(f => f.transaction_type === "deposit")?.fee_percentage ?? 1;
  const getWithdrawFee = () => adminFees.find(f => f.transaction_type === "withdrawal")?.fee_percentage ?? 1;
  const getExchangeFee = () => adminFees.find(f => f.transaction_type === "exchange")?.fee_percentage ?? 2;

  const QUICK_ACTIONS = [
    { icon: "arrow-up-circle",    label: "Send",     color: C.tint,      onPress: () => router.push("/send-money") },
    { icon: "arrow-down-circle",  label: "Receive",  color: "#22C55E",   onPress: () => router.push("/wallet") },
    { icon: "card-outline",       label: "Cards",    color: "#F59E0B",   onPress: () => router.push("/cards") },
    { icon: "swap-horizontal",    label: "Exchange",  color: "#8B5CF6",   onPress: () => router.push("/exchange") },
    { icon: "phone-portrait",     label: "MoMo",     color: "#EC4899",   onPress: () => router.push("/deposit") },
    { icon: "logo-bitcoin",       label: "Crypto",   color: "#F97316",   onPress: () => router.push("/wallet") },
    { icon: "sparkles-outline",   label: "AI Chat",  color: "#7B61FF",   onPress: () => router.push("/ai-chat") },
    { icon: "radio-outline",      label: "Live",     color: "#EF4444",   onPress: () => router.push("/streams") },
  ];

  const SERVICES = [
    { icon: "card-outline",        label: "Virtual Cards",     sub: `${cardTiers.length} card options`,  color: "#F59E0B",  locked: false, onPress: () => router.push("/cards") },
    { icon: "swap-horizontal",     label: "Exchange",           sub: `Fee: ${getExchangeFee()}%`,         color: "#8B5CF6",  locked: false, onPress: () => router.push("/exchange") },
    { icon: "phone-portrait-outline", label: "Mobile Money",   sub: "MTN · Airtel · LUMICASH",           color: "#EC4899",  locked: false, onPress: () => router.push("/deposit") },
    { icon: "storefront-outline",  label: "Marketplace",       sub: "B2B Trade Assurance",              color: C.tint,     locked: false, onPress: () => router.push("/(tabs)/marketplace") },
    { icon: "people-outline",      label: "Partner Program",   sub: "Earn commissions",                 color: "#22C55E",  locked: !isKycVerified, onPress: () => isKycVerified ? router.push("/partner") : router.push("/kyc-full") },
    { icon: "megaphone-outline",   label: "Campaigns",         sub: "Boost your content",              color: "#F97316",  locked: !isKycVerified, onPress: () => isKycVerified ? {} : router.push("/kyc-full") },
    { icon: "shield-checkmark-outline", label: "Trade Escrow", sub: "Buyer & seller protection",       color: "#14B8A6",  locked: false, onPress: () => router.push("/(tabs)/marketplace") },
    { icon: "cube-outline",        label: "Crypto Wallet",     sub: "USDT · BTC · ETH",                color: "#F97316",  locked: !isKycVerified, onPress: () => isKycVerified ? router.push("/wallet") : router.push("/kyc-full") },
    { icon: "receipt-outline",     label: "My Wallet",         sub: "Balance & transactions",          color: "#60A5FA",  locked: false, onPress: () => router.push("/wallet") },
    { icon: "person-circle-outline", label: "KYC Verification", sub: isKycVerified ? "✅ Verified" : "Required for full access", color: isKycVerified ? "#22C55E" : "#EF4444", locked: false, onPress: () => router.push("/kyc-full") },
    { icon: "sparkles-outline",    label: "AI Assistant",      sub: "Ask Mbgramme AI",                 color: "#7B61FF",  locked: false, onPress: () => router.push("/ai-chat") },
    { icon: "radio-outline",       label: "Live Streams",      sub: "Watch & go live",                 color: "#EF4444",  locked: false, onPress: () => router.push("/streams") },
  ];

  return (
    <View style={s.container}>
      <LinearGradient
        colors={[C.tint + "33", C.tintSecondary + "22", "transparent"]}
        style={[s.headerGrad, { paddingTop: topPad + 8 }]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <View style={s.headerRow}>
          <View>
            <Text style={s.greeting}>💳 Finance Hub</Text>
            <Text style={s.subGreeting}>Mbgramme Fintech</Text>
          </View>
          <View style={s.headerRight}>
            {isKycVerified && (
              <View style={s.kycBadge}>
                <Ionicons name="shield-checkmark" size={12} color="#F59E0B" />
                <Text style={s.kycBadgeText}>KYC</Text>
              </View>
            )}
            <TouchableOpacity onPress={() => router.push("/wallet")} style={s.historyBtn}>
              <Ionicons name="time-outline" size={20} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Balance card */}
        <View style={s.balCard}>
          <Text style={s.balLabel}>Total Balance</Text>
          {loading ? (
            <ActivityIndicator color="#fff" style={{ marginTop: 6 }} />
          ) : (
            <Text style={s.balValue}>{fmt(totalBalance)}</Text>
          )}
          <View style={s.balRow}>
            <View style={s.balChip}>
              <Text style={s.balChipText}>Wallet: {fmt(pgWallet?.availableBalance ?? 0)}</Text>
            </View>
            {pgWallet && pgWallet.escrowLockedBalance > 0 && (
              <View style={[s.balChip, { backgroundColor: "rgba(245,158,11,0.2)" }]}>
                <Ionicons name="lock-closed" size={10} color={C.warning} />
                <Text style={[s.balChipText, { color: C.warning }]}>Escrow: {fmt(pgWallet.escrowLockedBalance)}</Text>
              </View>
            )}
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
      >
        {/* Quick Actions */}
        <View style={s.section}>
          <View style={s.quickGrid}>
            {QUICK_ACTIONS.map((a) => (
              <QAction key={a.label} icon={a.icon} label={a.label} color={a.color} onPress={a.onPress} />
            ))}
          </View>
        </View>

        {/* Fee Overview */}
        {adminFees.length > 0 && (
          <View style={s.feeBanner}>
            <Ionicons name="information-circle-outline" size={13} color={C.textMuted} />
            <Text style={s.feeBannerText}>
              Deposit {getDepositFee()}% · Withdrawal {getWithdrawFee()}% · Exchange {getExchangeFee()}%
            </Text>
          </View>
        )}

        {/* Card Tiers */}
        {cardTiers.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>Virtual Cards</Text>
              <TouchableOpacity onPress={() => router.push("/cards")}>
                <Text style={s.seeAll}>View All →</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {cardTiers.map((ct) => {
                const isPlatinum = ct.card_level === "Platinum";
                const isVisa = ct.brand === "VISA";
                const g: [string, string] = isPlatinum ? ["#3B0764", "#7C3AED"] : isVisa ? ["#1E3A5F", "#1D4ED8"] : ["#1A2E1A", "#15803D"];
                return (
                  <TouchableOpacity key={ct.id} onPress={() => router.push("/cards")} activeOpacity={0.9}>
                    <LinearGradient colors={g} style={card.card} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                      <View style={card.top}>
                        <Text style={card.brand}>{ct.brand}</Text>
                        <View style={card.level}><Text style={card.levelText}>{ct.card_level}</Text></View>
                      </View>
                      <View style={card.chip}><View style={card.chipInner} /></View>
                      <View style={card.bottom}>
                        <View>
                          <Text style={card.priceLbl}>Card Price</Text>
                          <Text style={card.price}>${ct.selling_price.toFixed(2)}</Text>
                        </View>
                        <View>
                          <Text style={card.priceLbl}>Min. Load</Text>
                          <Text style={card.minLoad}>${ct.min_funding.toFixed(2)}</Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Services Grid */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>All Services</Text>
            {!isKycVerified && (
              <TouchableOpacity onPress={() => router.push("/kyc-full")} style={s.kycAlert}>
                <Ionicons name="alert-circle" size={12} color="#EF4444" />
                <Text style={s.kycAlertText}>Verify KYC for full access</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={s.servicesGrid}>
            {SERVICES.map((sv) => (
              <ServiceTile key={sv.label} {...sv} />
            ))}
          </View>
        </View>

        {/* Recent Transactions */}
        {recentTx.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>Recent Transactions</Text>
              <TouchableOpacity onPress={() => router.push("/wallet")}>
                <Text style={s.seeAll}>See All →</Text>
              </TouchableOpacity>
            </View>
            {recentTx.map((tx) => {
              const isOut = tx.sender_id === user?.id;
              const color = isOut ? "#EF4444" : "#22C55E";
              return (
                <View key={tx.id} style={s.txRow}>
                  <View style={[s.txIcon, { backgroundColor: color + "22" }]}>
                    <Ionicons name={isOut ? "arrow-up" : "arrow-down"} size={16} color={color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.txDesc}>{tx.description || tx.type || "Transfer"}</Text>
                    <Text style={s.txDate}>{new Date(tx.created_at).toLocaleDateString()} · {tx.currency}</Text>
                  </View>
                  <Text style={[s.txAmt, { color }]}>{isOut ? "-" : "+"}{tx.amount}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Powered by */}
        <View style={s.poweredBy}>
          <Text style={s.poweredByText}>Mbgramme Fintech · Powered by Supabase + PostgreSQL</Text>
          <Text style={s.poweredByVersion}>v2.0 · 62 tables connected</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container:       { flex: 1, backgroundColor: C.background },
  headerGrad:      { paddingHorizontal: 16, paddingBottom: 20 },
  headerRow:       { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  greeting:        { color: C.text, fontSize: 20, fontWeight: "800" },
  subGreeting:     { color: C.textMuted, fontSize: 12, marginTop: 2 },
  headerRight:     { flexDirection: "row", alignItems: "center", gap: 8 },
  kycBadge:        { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#F59E0B22", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: "#F59E0B44" },
  kycBadgeText:    { color: "#F59E0B", fontSize: 10, fontWeight: "800" },
  historyBtn:      { width: 36, height: 36, borderRadius: 18, backgroundColor: C.surfaceElevated, alignItems: "center", justifyContent: "center" },
  balCard:         { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  balLabel:        { color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "600" },
  balValue:        { color: "#fff", fontSize: 30, fontWeight: "800", marginTop: 4 },
  balRow:          { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  balChip:         { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  balChipText:     { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "600" },
  scroll:          { paddingBottom: 100, gap: 20 },
  section:         { paddingHorizontal: 16, gap: 12 },
  sectionHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle:    { color: C.text, fontSize: 16, fontWeight: "700" },
  seeAll:          { color: C.tint, fontSize: 13, fontWeight: "700" },
  quickGrid:       { flexDirection: "row", flexWrap: "wrap", gap: 4, justifyContent: "space-between" },
  feeBanner:       { marginHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.surfaceElevated, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.border },
  feeBannerText:   { color: C.textMuted, fontSize: 11 },
  servicesGrid:    { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kycAlert:        { flexDirection: "row", alignItems: "center", gap: 4 },
  kycAlertText:    { color: "#EF4444", fontSize: 11, fontWeight: "600" },
  txRow:           { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  txIcon:          { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  txDesc:          { color: C.text, fontSize: 13, fontWeight: "600" },
  txDate:          { color: C.textMuted, fontSize: 11, marginTop: 2 },
  txAmt:           { fontSize: 15, fontWeight: "800" },
  poweredBy:       { alignItems: "center", paddingVertical: 10, gap: 4 },
  poweredByText:   { color: C.textMuted, fontSize: 11 },
  poweredByVersion:{ color: C.textMuted, fontSize: 10 },
});

const qa = StyleSheet.create({
  wrap:  { alignItems: "center", gap: 6, width: "15.5%" },
  icon:  { width: 50, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  label: { color: C.textSecondary, fontSize: 10, fontWeight: "600", textAlign: "center" },
});

const st = StyleSheet.create({
  tile: { width: "48%", borderRadius: 14, overflow: "hidden" },
  grad: { padding: 14, minHeight: 100, gap: 6 },
  top:  { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  lock: { marginTop: 2 },
  label: { color: C.text, fontSize: 13, fontWeight: "700" },
  sub:   { color: C.textMuted, fontSize: 11 },
});

const card = StyleSheet.create({
  card:      { width: 180, borderRadius: 16, padding: 16, gap: 8 },
  top:       { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand:     { color: "#fff", fontSize: 14, fontWeight: "800" },
  level:     { backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  levelText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  chip:      { width: 30, height: 22, borderRadius: 5, backgroundColor: "#D4A017", alignItems: "center", justifyContent: "center" },
  chipInner: { width: 18, height: 13, borderRadius: 3, borderWidth: 1, borderColor: "#B8860B" },
  bottom:    { flexDirection: "row", justifyContent: "space-between" },
  priceLbl:  { color: "rgba(255,255,255,0.5)", fontSize: 9, fontWeight: "700" },
  price:     { color: "#fff", fontSize: 18, fontWeight: "800" },
  minLoad:   { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "700" },
});
