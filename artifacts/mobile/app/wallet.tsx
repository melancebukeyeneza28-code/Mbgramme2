import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useMarketplace, type Order } from "@/contexts/MarketplaceContext";
import { api } from "@/lib/api";

const C = Colors.dark;

function fmt(n: number, currency = "USD") {
  return n.toLocaleString("en-US", { style: "currency", currency });
}

/* ── Types ── */
interface SbTransaction {
  id: string;
  sender_id: string;
  receiver_id?: string;
  amount: number;
  description?: string;
  type?: string;
  status?: string;
  currency?: string;
  reference?: string;
  created_at: string;
}
interface SbBeneficiary {
  id: string;
  user_id: string;
  account_name: string;
  provider_name: string;
  account_number: string;
  currency: string;
  balance: number;
  status: string;
  created_at: string;
}
interface SbWallet {
  balanceUsd: number;
  balanceUsdt: number;
  assetSymbol: string;
}
interface SbProfile {
  id: string;
  full_name: string;
  email: string;
  balance: number;
  kyc_status: string;
  role: string;
}
interface CardTier {
  id: string;
  brand: string;
  card_level: string;
  cost_price: number;
  selling_price: number;
  min_funding: number;
  is_active: boolean;
}
interface AdminFee {
  id: string;
  transaction_type: string;
  fee_percentage: number;
}

/* ─── Status badge ─── */
function StatusBadge({ status }: { status: Order["status"] }) {
  const map: Record<Order["status"], { color: string; label: string }> = {
    PENDING:        { color: C.textMuted, label: "Pending" },
    PAID_TO_ESCROW: { color: C.warning,   label: "In Escrow" },
    SHIPPED:        { color: C.tint,      label: "Shipped" },
    COMPLETED:      { color: "#22C55E",   label: "Completed" },
  };
  const { color, label } = map[status];
  return (
    <View style={[badge.wrap, { backgroundColor: color + "20", borderColor: color + "55" }]}>
      <Text style={[badge.text, { color }]}>{label}</Text>
    </View>
  );
}

/* ─── Deposit modal ─── */
function DepositModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={dep.container}>
        <View style={dep.handle} />
        <View style={dep.header}>
          <Text style={dep.title}>Deposits unavailable</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={24} color={C.textSecondary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={dep.body} showsVerticalScrollIndicator={false}>
          <View style={dep.warningBox}>
            <Ionicons name="warning-outline" size={14} color={C.warning} />
            <Text style={dep.warningText}>
              PayRam Crypto was selected, but its hosted payment server and verified callbacks are not configured yet.
              No payment will be sent or credited. Do not use any deposit address shown by an older app version.
            </Text>
          </View>
          <TouchableOpacity style={dep.simBtn} onPress={onClose} activeOpacity={0.85}>
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={dep.simGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Text style={dep.simBtnText}>Close</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ─── Main wallet screen ─── */
export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { wallet: pgWallet, orders, confirmDelivery } = useMarketplace();
  const [showDeposit, setShowDeposit] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Supabase data
  const [sbProfile, setSbProfile]           = useState<SbProfile | null>(null);
  const [sbWallet, setSbWallet]             = useState<SbWallet | null>(null);
  const [sbTx, setSbTx]                     = useState<SbTransaction[]>([]);
  const [sbBeneficiaries, setSbBeneficiaries] = useState<SbBeneficiary[]>([]);
  const [cardTiers, setCardTiers]           = useState<CardTier[]>([]);
  const [adminFees, setAdminFees]           = useState<AdminFee[]>([]);
  const [loading, setLoading]               = useState(true);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const myOrders = orders.filter((o) => o.buyerId === user?.id);

  /* ── Fetch all Supabase data via dashboard endpoint ── */
  const fetchSbData = useCallback(async () => {
    if (!user) return;
    try {
      // Use dashboard endpoint for one-shot fetch
      const dash = await api<{
        profile: SbProfile | null;
        transactions: SbTransaction[];
        beneficiaries: SbBeneficiary[];
        wallet: { balance_usd: number } | null;
        cardTiers: CardTier[];
        adminFees: AdminFee[];
      }>(`/sb/dashboard?userId=${encodeURIComponent(user.id)}`, {
        headers: user.sessionToken ? { Authorization: `Bearer ${user.sessionToken}` } : {},
      });

      setSbProfile(dash.profile);
      setSbTx(dash.transactions ?? []);
      setSbBeneficiaries(dash.beneficiaries ?? []);
      setCardTiers(dash.cardTiers ?? []);
      setAdminFees(dash.adminFees ?? []);

      // Also fetch wallet balances
      const wData = await api<{ wallet: SbWallet }>(`/sb/wallet?userId=${encodeURIComponent(user.id)}`, {
        headers: user.sessionToken ? { Authorization: `Bearer ${user.sessionToken}` } : {},
      });
      setSbWallet(wData.wallet);
    } catch {
      // Non-fatal — Supabase data is supplementary
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchSbData(); }, [fetchSbData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchSbData();
    setRefreshing(false);
  }, [fetchSbData]);

  const handleConfirm = async (orderId: string) => {
    Alert.alert(
      "Confirm Delivery",
      "Are you sure you received the goods? This will release the escrow funds to the seller.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm Delivery",
          onPress: async () => {
            const result = await confirmDelivery(orderId);
            if (result.ok) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("Done", result.message);
            } else {
              Alert.alert("Error", result.message);
            }
          },
        },
      ]
    );
  };

  const initials = user?.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2) ?? "MB";

  // Total balance = Supabase profile balance + PG wallet + USDT
  const totalUsd = (sbProfile?.balance ?? 0) + (pgWallet?.availableBalance ?? 0) + (sbWallet?.balanceUsd ?? 0);
  const escrow   = pgWallet?.escrowLockedBalance ?? 0;

  return (
    <View style={s.container}>
      {/* Header */}
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Mbgramme Wallet</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.tint} />}
      >
        {/* ── Supabase Profile Badge ── */}
        {sbProfile && (
          <View style={s.profileBadge}>
            <View style={s.profileBadgeLeft}>
              <Ionicons
                name={sbProfile.kyc_status?.toLowerCase() === "verified" ? "shield-checkmark" : "shield-outline"}
                size={18}
                color={sbProfile.kyc_status?.toLowerCase() === "verified" ? "#F59E0B" : C.textMuted}
              />
              <View>
                <Text style={s.profileBadgeName}>{sbProfile.full_name}</Text>
                <Text style={s.profileBadgeSub}>
                  {sbProfile.kyc_status} · {sbProfile.role?.trim()}
                </Text>
              </View>
            </View>
            <View style={[s.kycChip, sbProfile.kyc_status?.toLowerCase() === "verified" && s.kycChipGold]}>
              <Text style={[s.kycChipText, sbProfile.kyc_status?.toLowerCase() === "verified" && { color: "#F59E0B" }]}>
                {sbProfile.kyc_status}
              </Text>
            </View>
          </View>
        )}

        {/* ── Balance card ── */}
        <LinearGradient
          colors={[C.tint, C.tintSecondary, "#9B4DCA"]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={s.balanceCard}
        >
          <View style={s.balanceTop}>
            <View>
              <Text style={s.balanceLabel}>Total Balance</Text>
              {loading ? (
                <ActivityIndicator color="#fff" style={{ marginTop: 8 }} />
              ) : (
                <Text style={s.balanceValue}>{fmt(totalUsd)}</Text>
              )}
              {sbWallet && sbWallet.balanceUsdt > 0 && (
                <Text style={s.usdtBal}>+ {sbWallet.balanceUsdt.toFixed(2)} USDT</Text>
              )}
            </View>
            <View style={s.escrowCol}>
              <View style={s.escrowChip}>
                <Ionicons name="lock-closed" size={11} color={C.warning} />
                <Text style={s.escrowChipText}>Escrow</Text>
              </View>
              <Text style={s.escrowAmount}>{fmt(escrow)}</Text>
            </View>
          </View>
          <View style={s.balanceActions}>
            <TouchableOpacity style={s.balanceBtn} onPress={() => setShowDeposit(true)} activeOpacity={0.85}>
              <Ionicons name="arrow-down-circle-outline" size={16} color="#fff" />
              <Text style={s.balanceBtnText}>Deposit Crypto</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.balanceBtn, { backgroundColor: "rgba(255,255,255,0.12)" }]} onPress={() => router.push("/(tabs)/marketplace")} activeOpacity={0.85}>
              <Ionicons name="storefront-outline" size={16} color="#fff" />
              <Text style={s.balanceBtnText}>Marketplace</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* ── Card Tiers (from Supabase) ── */}
        {cardTiers.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Ionicons name="card-outline" size={16} color="#F59E0B" />
              <Text style={s.sectionTitle}>Mbgramme Cards ({cardTiers.length})</Text>
              <Text style={s.sectionSubtitle}>Live from Supabase</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
              {cardTiers.map((ct) => {
                const isVisa = ct.brand === "VISA";
                const isPlatinum = ct.card_level === "Platinum";
                const gradColors: [string, string] = isPlatinum
                  ? ["#1A1A36", "#6B21A8"]
                  : isVisa
                  ? ["#1E3A5F", "#1E40AF"]
                  : ["#1A2E1A", "#166534"];
                return (
                  <LinearGradient
                    key={ct.id}
                    colors={gradColors}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                    style={ct_s.card}
                  >
                    <View style={ct_s.topRow}>
                      <View style={ct_s.brandChip}>
                        <Text style={ct_s.brandText}>{ct.brand}</Text>
                      </View>
                      <View style={ct_s.levelChip}>
                        <Text style={ct_s.levelText}>{ct.card_level}</Text>
                      </View>
                    </View>
                    <View style={ct_s.chipIcon}><View style={ct_s.chipInner} /></View>
                    <View style={ct_s.bottom}>
                      <View>
                        <Text style={ct_s.priceLabel}>Card Price</Text>
                        <Text style={ct_s.price}>${ct.selling_price.toFixed(2)}</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={ct_s.priceLabel}>Min. Funding</Text>
                        <Text style={ct_s.minFunding}>${ct.min_funding.toFixed(2)}</Text>
                      </View>
                    </View>
                    <TouchableOpacity style={ct_s.getBtn} activeOpacity={0.85}>
                      <Text style={ct_s.getBtnText}>Get This Card</Text>
                    </TouchableOpacity>
                  </LinearGradient>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* ── Admin Fees (from Supabase) ── */}
        {adminFees.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Ionicons name="information-circle-outline" size={16} color={C.textMuted} />
              <Text style={s.sectionTitle}>Fee Schedule</Text>
            </View>
            <View style={fee_s.grid}>
              {adminFees.map((f) => (
                <View key={f.id} style={fee_s.item}>
                  <Text style={fee_s.type}>
                    {f.transaction_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                  </Text>
                  <Text style={fee_s.pct}>{f.fee_percentage}%</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ── Virtual Card ── */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="card-outline" size={16} color={C.tint} />
            <Text style={s.sectionTitle}>My Virtual Card</Text>
            <TouchableOpacity onPress={() => setFlipped((f) => !f)} style={s.flipBtn}>
              <Text style={s.flipBtnText}>{flipped ? "Show front" : "Show back"}</Text>
            </TouchableOpacity>
          </View>
          {!flipped ? (
            <LinearGradient colors={["#1A1A36", C.tint + "CC", C.tintSecondary + "CC"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={vc.card}>
              <View style={vc.chip}><View style={vc.chipInner} /></View>
              <Text style={vc.cardBalance}>{fmt(totalUsd)}</Text>
              <Text style={vc.cardBalanceLabel}>Available Balance</Text>
              <Text style={vc.cardNumber}>MBGR  ····  ····  {(user?.id ?? "0000").slice(-4).toUpperCase()}</Text>
              <View style={vc.cardBottom}>
                <View>
                  <Text style={vc.cardMeta}>CARD HOLDER</Text>
                  <Text style={vc.cardName}>{(user?.name ?? "").toUpperCase()}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={vc.cardMeta}>VALID THRU</Text>
                  <Text style={vc.cardName}>12/28</Text>
                </View>
                <View style={vc.logoWrap}><Text style={vc.logoText}>mb</Text></View>
              </View>
            </LinearGradient>
          ) : (
            <View style={vc.cardBack}>
              <View style={vc.magStripe} />
              <View style={vc.cvvRow}>
                <View style={vc.cvvBar} />
                <View style={vc.cvvBox}>
                  <Text style={vc.cvvLabel}>CVV</Text>
                  <Text style={vc.cvvValue}>···</Text>
                </View>
              </View>
              <Text style={vc.backNote}>This card is linked to your Mbgramme wallet balance. For Trade Assurance purchases only.</Text>
              <View style={vc.backLogoRow}><Text style={vc.backLogo}>mbgramme</Text></View>
            </View>
          )}
        </View>

        {/* ── Beneficiaries ── */}
        {sbBeneficiaries.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Ionicons name="people-outline" size={16} color="#22C55E" />
              <Text style={s.sectionTitle}>Beneficiaries ({sbBeneficiaries.length})</Text>
            </View>
            {sbBeneficiaries.map((b) => (
              <View key={b.id} style={s.benefCard}>
                <View style={s.benefIconWrap}>
                  <Ionicons name="person-circle-outline" size={28} color={C.tint} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.benefName}>{b.account_name}</Text>
                  <Text style={s.benefSub}>{b.provider_name} · {b.account_number}</Text>
                </View>
                <View style={[s.benefStatus, b.status?.trim() === "active" && s.benefStatusActive]}>
                  <Text style={[s.benefStatusText, b.status?.trim() === "active" && { color: "#22C55E" }]}>
                    {b.status?.trim()}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* ── Transaction History (Supabase) ── */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="swap-horizontal-outline" size={16} color={C.tint} />
            <Text style={s.sectionTitle}>Transactions ({sbTx.length})</Text>
            {loading && <ActivityIndicator size="small" color={C.tint} />}
          </View>
          {!loading && sbTx.length === 0 ? (
            <View style={s.emptyOrders}>
              <Ionicons name="receipt-outline" size={32} color={C.textMuted} />
              <Text style={s.emptyText}>No transactions yet</Text>
            </View>
          ) : (
            sbTx.map((tx) => {
              const isOut = tx.sender_id === user?.id && tx.receiver_id !== user?.id;
              const color = isOut ? "#EF4444" : "#22C55E";
              return (
                <View key={tx.id} style={s.txCard}>
                  <View style={s.txRow}>
                    <View style={s.txIconWrap}>
                      <Ionicons name={isOut ? "arrow-up-circle" : "arrow-down-circle"} size={22} color={color} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.txType}>{tx.description || tx.type || "Transfer"}</Text>
                      <Text style={s.txRef}>{tx.reference} · {tx.currency}</Text>
                      <Text style={s.txDate}>{new Date(tx.created_at).toLocaleString()}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={[s.txAmount, { color }]}>
                        {isOut ? "-" : "+"}{tx.amount}
                      </Text>
                      <View style={[s.txStatusChip, { backgroundColor: color + "22", borderColor: color + "55" }]}>
                        <Text style={[s.txStatusText, { color }]}>{tx.status}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* ── Marketplace Orders ── */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="receipt-outline" size={16} color={C.tint} />
            <Text style={s.sectionTitle}>My Orders ({myOrders.length})</Text>
          </View>
          {myOrders.length === 0 ? (
            <View style={s.emptyOrders}>
              <Ionicons name="bag-outline" size={36} color={C.textMuted} />
              <Text style={s.emptyText}>No orders yet</Text>
              <TouchableOpacity onPress={() => router.push("/(tabs)/marketplace")}>
                <Text style={s.browseLink}>Browse Marketplace →</Text>
              </TouchableOpacity>
            </View>
          ) : (
            myOrders.map((order) => (
              <View key={order.id} style={s.orderCard}>
                <View style={s.orderTop}>
                  <Text style={s.orderTitle} numberOfLines={1}>{order.productTitle}</Text>
                  <StatusBadge status={order.status} />
                </View>
                <View style={s.orderMeta}>
                  <Text style={s.orderQty}>×{order.quantity}</Text>
                  <Text style={s.orderAmount}>{fmt(order.totalAmount)}</Text>
                </View>
                <Text style={s.orderDate}>{new Date(order.createdAt).toLocaleDateString()}</Text>
                {(order.status === "PAID_TO_ESCROW" || order.status === "SHIPPED") && (
                  <TouchableOpacity style={s.confirmBtn} onPress={() => handleConfirm(order.id)} activeOpacity={0.85}>
                    <Ionicons name="checkmark-circle-outline" size={14} color="#22C55E" />
                    <Text style={s.confirmText}>Confirm Delivery</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </View>

        {/* ── Escrow info ── */}
        <View style={s.infoBox}>
          <Ionicons name="shield-checkmark-outline" size={18} color={C.tint} />
          <View style={{ flex: 1 }}>
            <Text style={s.infoTitle}>Trade Assurance Protection</Text>
            <Text style={s.infoText}>
              Funds move from your balance → escrow when you buy. They are only released to the seller after you confirm delivery.
            </Text>
          </View>
        </View>
      </ScrollView>

      {showDeposit && pgWallet && (
        <DepositModal
          onClose={() => setShowDeposit(false)}
        />
      )}
    </View>
  );
}

/* ─────────── Styles ─────────── */
const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: C.background },
  header:         { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border, gap: 8 },
  backBtn:        { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  headerTitle:    { flex: 1, color: C.text, fontSize: 17, fontWeight: "800", textAlign: "center" },
  scroll:         { padding: 16, gap: 20, paddingBottom: 50 },
  profileBadge:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border },
  profileBadgeLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  profileBadgeName: { color: C.text, fontSize: 14, fontWeight: "700" },
  profileBadgeSub:  { color: C.textMuted, fontSize: 11, marginTop: 2 },
  kycChip:        { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: C.surfaceElevated, borderWidth: 1, borderColor: C.border },
  kycChipGold:    { backgroundColor: "#F59E0B22", borderColor: "#F59E0B55" },
  kycChipText:    { color: C.textMuted, fontSize: 11, fontWeight: "700" },
  balanceCard:    { borderRadius: 20, padding: 20, gap: 16 },
  balanceTop:     { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  balanceLabel:   { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "600" },
  balanceValue:   { color: "#fff", fontSize: 28, fontWeight: "800", marginTop: 4 },
  usdtBal:        { color: "rgba(255,255,255,0.6)", fontSize: 11, marginTop: 2 },
  escrowCol:      { alignItems: "flex-end", gap: 4 },
  escrowChip:     { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.3)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 },
  escrowChipText: { color: C.warning, fontSize: 10, fontWeight: "700" },
  escrowAmount:   { color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "700" },
  balanceActions: { flexDirection: "row", gap: 10 },
  balanceBtn:     { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 12, paddingVertical: 10 },
  balanceBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  section:        { gap: 10 },
  sectionHeader:  { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle:   { flex: 1, color: C.text, fontSize: 15, fontWeight: "700" },
  sectionSubtitle:{ color: C.textMuted, fontSize: 10, fontWeight: "600" },
  flipBtn:        { backgroundColor: C.surfaceElevated, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: C.border },
  flipBtnText:    { color: C.textSecondary, fontSize: 11, fontWeight: "600" },
  benefCard:      { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  benefIconWrap:  { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surfaceElevated, alignItems: "center", justifyContent: "center" },
  benefName:      { color: C.text, fontSize: 14, fontWeight: "700" },
  benefSub:       { color: C.textMuted, fontSize: 11, marginTop: 2 },
  benefStatus:    { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: C.surfaceElevated, borderWidth: 1, borderColor: C.border },
  benefStatusActive: { backgroundColor: "#22C55E18", borderColor: "#22C55E44" },
  benefStatusText:   { color: C.textMuted, fontSize: 11, fontWeight: "600" },
  txCard:         { backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  txRow:          { flexDirection: "row", alignItems: "center", gap: 12 },
  txIconWrap:     { width: 38, height: 38, borderRadius: 19, backgroundColor: C.surfaceElevated, alignItems: "center", justifyContent: "center" },
  txType:         { color: C.text, fontSize: 13, fontWeight: "700" },
  txRef:          { color: C.textMuted, fontSize: 11 },
  txDate:         { color: C.textMuted, fontSize: 11 },
  txAmount:       { fontSize: 15, fontWeight: "800" },
  txStatusChip:   { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  txStatusText:   { fontSize: 10, fontWeight: "700" },
  emptyOrders:    { alignItems: "center", paddingVertical: 24, gap: 8 },
  emptyText:      { color: C.textMuted, fontSize: 14 },
  browseLink:     { color: C.tint, fontSize: 13, fontWeight: "700" },
  orderCard:      { backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 6 },
  orderTop:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  orderTitle:     { flex: 1, color: C.text, fontSize: 14, fontWeight: "700" },
  orderMeta:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderQty:       { color: C.textMuted, fontSize: 13 },
  orderAmount:    { color: C.tint, fontSize: 15, fontWeight: "800" },
  orderDate:      { color: C.textMuted, fontSize: 11 },
  confirmBtn:     { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#22C55E18", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: "#22C55E44" },
  confirmText:    { color: "#22C55E", fontSize: 12, fontWeight: "700" },
  infoBox:        { flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border },
  infoTitle:      { color: C.text, fontSize: 13, fontWeight: "700", marginBottom: 4 },
  infoText:       { color: C.textSecondary, fontSize: 12, lineHeight: 18 },
});

const vc = StyleSheet.create({
  card:           { borderRadius: 18, padding: 22, minHeight: 190, justifyContent: "space-between" },
  chip:           { width: 36, height: 26, borderRadius: 6, backgroundColor: "#D4A017", alignItems: "center", justifyContent: "center" },
  chipInner:      { width: 22, height: 16, borderRadius: 4, borderWidth: 1, borderColor: "#B8860B" },
  cardBalance:    { color: "#fff", fontSize: 22, fontWeight: "800", marginTop: 10 },
  cardBalanceLabel: { color: "rgba(255,255,255,0.6)", fontSize: 10, fontWeight: "600" },
  cardNumber:     { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: "600", letterSpacing: 2, marginTop: 14 },
  cardBottom:     { flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: 10 },
  cardMeta:       { color: "rgba(255,255,255,0.5)", fontSize: 8, fontWeight: "700", letterSpacing: 1 },
  cardName:       { color: "#fff", fontSize: 11, fontWeight: "700", letterSpacing: 1, marginTop: 2 },
  logoWrap:       { marginLeft: "auto", width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" },
  logoText:       { color: "#fff", fontSize: 10, fontWeight: "800" },
  cardBack:       { backgroundColor: "#1A1A36", borderRadius: 18, minHeight: 190, overflow: "hidden" },
  magStripe:      { backgroundColor: "#0A0A1A", height: 44, marginTop: 24 },
  cvvRow:         { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, marginTop: 16 },
  cvvBar:         { flex: 1, height: 36, backgroundColor: "#fff", borderRadius: 4 },
  cvvBox:         { width: 60, height: 36, backgroundColor: "#fff", borderRadius: 4, alignItems: "center", justifyContent: "center" },
  cvvLabel:       { color: "#333", fontSize: 8, fontWeight: "700" },
  cvvValue:       { color: "#333", fontSize: 14, fontWeight: "700" },
  backNote:       { color: "rgba(255,255,255,0.5)", fontSize: 10, lineHeight: 14, margin: 16 },
  backLogoRow:    { alignItems: "center", paddingBottom: 14 },
  backLogo:       { color: C.tint, fontSize: 13, fontWeight: "800", letterSpacing: 2 },
});

const badge = StyleSheet.create({
  wrap: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  text: { fontSize: 10, fontWeight: "700" },
});

const ct_s = StyleSheet.create({
  card:      { width: 200, borderRadius: 16, padding: 16, gap: 10 },
  topRow:    { flexDirection: "row", gap: 6 },
  brandChip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: "rgba(255,255,255,0.2)" },
  brandText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  levelChip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: "rgba(255,255,255,0.1)" },
  levelText: { color: "rgba(255,255,255,0.8)", fontSize: 10, fontWeight: "700" },
  chipIcon:  { width: 32, height: 22, borderRadius: 5, backgroundColor: "#D4A017", alignItems: "center", justifyContent: "center" },
  chipInner: { width: 20, height: 14, borderRadius: 3, borderWidth: 1, borderColor: "#B8860B" },
  bottom:    { flexDirection: "row", justifyContent: "space-between" },
  priceLabel:{ color: "rgba(255,255,255,0.5)", fontSize: 9, fontWeight: "700", letterSpacing: 0.5 },
  price:     { color: "#fff", fontSize: 20, fontWeight: "800", marginTop: 2 },
  minFunding:{ color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: "700", marginTop: 2 },
  getBtn:    { backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  getBtnText:{ color: "#fff", fontSize: 12, fontWeight: "700" },
});

const fee_s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.border, flex: 1, minWidth: "45%" },
  type: { color: C.textSecondary, fontSize: 11, fontWeight: "600", flex: 1 },
  pct:  { color: C.tint, fontSize: 14, fontWeight: "800" },
});

const dep = StyleSheet.create({
  container:    { flex: 1, backgroundColor: C.background },
  handle:       { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: "center", marginTop: 12, marginBottom: 4 },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  title:        { color: C.text, fontSize: 16, fontWeight: "800" },
  body:         { padding: 20, gap: 16 },
  qrBox:        { alignItems: "center" },
  qrPlaceholder:{ width: 140, height: 140, borderRadius: 16, backgroundColor: C.surface, borderWidth: 2, borderColor: C.tint + "55", alignItems: "center", justifyContent: "center", gap: 6 },
  qrLabel:      { color: C.textMuted, fontSize: 11 },
  networkBadge: { alignSelf: "center", color: "#22C55E", fontSize: 12, fontWeight: "700", backgroundColor: "#22C55E22", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, borderWidth: 1, borderColor: "#22C55E44" },
  addressLabel: { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  addressBox:   { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  address:      { flex: 1, color: C.text, fontSize: 12, fontWeight: "600", fontFamily: Platform.OS === "ios" ? "Courier" : "monospace" },
  copiedText:   { color: "#22C55E", fontSize: 12, fontWeight: "600", textAlign: "center" },
  warningBox:   { flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: C.warning + "18", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.warning + "44" },
  warningText:  { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  divider:      { flexDirection: "row", alignItems: "center", gap: 10 },
  line:         { flex: 1, height: 1, backgroundColor: C.border },
  dividerText:  { color: C.textMuted, fontSize: 11 },
  simLabel:     { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  simRow:       { flexDirection: "row", gap: 10 },
  simInput:     { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.inputBackground, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14 },
  simCurrency:  { color: C.textMuted, fontSize: 16, fontWeight: "700" },
  simText:      { flex: 1, color: C.text, fontSize: 18, fontWeight: "700", paddingVertical: 12 },
  simBtn:       { borderRadius: 12, overflow: "hidden" },
  simGrad:      { paddingHorizontal: 18, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  simBtnText:   { color: "#fff", fontSize: 13, fontWeight: "700" },
});
