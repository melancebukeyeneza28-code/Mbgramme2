/**
 * Partner Program screen — Earn commissions on referrals
 * Uses: partner_commissions (Supabase)
 */
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

const C = Colors.dark;
interface Commission { id: string; amount: number; status: string; created_at: string; description?: string; }

export default function PartnerScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(0);

  const refCode = `MBG-${(user?.id ?? "").slice(0, 6).toUpperCase()}`;
  const refLink = `https://mbgramme.app/join?ref=${refCode}`;

  const fetchData = useCallback(async () => {
    try {
      const res = await api<{ commissions: Commission[] }>(`/sb/partner-commissions?userId=${user?.id}`);
      const list = res.commissions ?? [];
      setCommissions(list);
      setTotal(list.filter(c => c.status === "paid").reduce((s, c) => s + c.amount, 0));
      setPending(list.filter(c => c.status === "pending").reduce((s, c) => s + c.amount, 0));
    } catch { /* non-fatal */ }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleShare = async () => {
    await Share.share({ message: `Join Mbgramme Fintech Super App! 🚀\nUse my referral link: ${refLink}`, url: refLink });
  };

  const TIERS = [
    { label: "Bronze",   min: 0,    max: 10,  rate: "2%",   color: "#CD7F32" },
    { label: "Silver",   min: 10,   max: 50,  rate: "3%",   color: "#C0C0C0" },
    { label: "Gold",     min: 50,   max: 200, rate: "5%",   color: "#F59E0B" },
    { label: "Platinum", min: 200,  max: 999, rate: "8%",   color: "#8B5CF6" },
  ];

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>Partner Program</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <LinearGradient colors={[C.tint, C.tintSecondary, "#9B4DCA"]} style={s.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <Text style={s.heroTitle}>💰 Earn with Mbgramme</Text>
          <Text style={s.heroSub}>Refer friends and earn commissions on every transaction they make</Text>
          <View style={s.heroStats}>
            <View style={s.heroStat}>
              <Text style={s.heroStatVal}>${total.toFixed(2)}</Text>
              <Text style={s.heroStatLbl}>Earned</Text>
            </View>
            <View style={s.heroStatDivider} />
            <View style={s.heroStat}>
              <Text style={s.heroStatVal}>${pending.toFixed(2)}</Text>
              <Text style={s.heroStatLbl}>Pending</Text>
            </View>
            <View style={s.heroStatDivider} />
            <View style={s.heroStat}>
              <Text style={s.heroStatVal}>{commissions.length}</Text>
              <Text style={s.heroStatLbl}>Referrals</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Referral code */}
        <View style={s.refBox}>
          <Text style={s.refLabel}>Your Referral Code</Text>
          <View style={s.refCodeRow}>
            <Text style={s.refCode}>{refCode}</Text>
            <TouchableOpacity style={s.copyBtn} onPress={handleShare}>
              <Ionicons name="share-outline" size={16} color={C.tint} />
              <Text style={s.copyBtnText}>Share</Text>
            </TouchableOpacity>
          </View>
          <Text style={s.refLink} numberOfLines={1}>{refLink}</Text>
        </View>

        {/* Commission Tiers */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Commission Tiers</Text>
          <View style={s.tiersGrid}>
            {TIERS.map((t) => (
              <View key={t.label} style={[s.tierCard, { borderColor: t.color + "44" }]}>
                <Text style={[s.tierLabel, { color: t.color }]}>{t.label}</Text>
                <Text style={s.tierRate}>{t.rate}</Text>
                <Text style={s.tierMin}>{t.min}+ referrals</Text>
              </View>
            ))}
          </View>
        </View>

        {/* How it works */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>How it works</Text>
          {[
            { step: "1", icon: "share-social-outline",      text: "Share your referral link with friends" },
            { step: "2", icon: "person-add-outline",         text: "They sign up and complete KYC" },
            { step: "3", icon: "swap-horizontal-outline",    text: "They make transactions on Mbgramme" },
            { step: "4", icon: "cash-outline",               text: "You earn % of their transaction fees" },
          ].map((item) => (
            <View key={item.step} style={s.howRow}>
              <View style={s.howStep}><Text style={s.howStepText}>{item.step}</Text></View>
              <Ionicons name={item.icon as any} size={18} color={C.tint} />
              <Text style={s.howText}>{item.text}</Text>
            </View>
          ))}
        </View>

        {/* Commissions history */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Commission History</Text>
          {commissions.length === 0 ? (
            <View style={s.emptyWrap}>
              <Ionicons name="people-outline" size={40} color={C.textMuted} />
              <Text style={s.emptyTitle}>No commissions yet</Text>
              <Text style={s.emptySub}>Start sharing your referral link to earn</Text>
            </View>
          ) : (
            commissions.map((c) => (
              <View key={c.id} style={s.commRow}>
                <View style={s.commIcon}>
                  <Ionicons name="cash" size={18} color="#22C55E" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.commDesc}>{c.description ?? "Commission"}</Text>
                  <Text style={s.commDate}>{new Date(c.created_at).toLocaleDateString()}</Text>
                </View>
                <View>
                  <Text style={s.commAmt}>+${c.amount.toFixed(2)}</Text>
                  <Text style={[s.commStatus, c.status === "paid" ? s.commPaid : s.commPending]}>{c.status}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: C.background },
  header:         { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:        { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  title:          { flex: 1, color: C.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  scroll:         { gap: 20, paddingBottom: 50 },
  hero:           { padding: 24, gap: 10 },
  heroTitle:      { color: "#fff", fontSize: 22, fontWeight: "800" },
  heroSub:        { color: "rgba(255,255,255,0.8)", fontSize: 13, lineHeight: 18 },
  heroStats:      { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.2)", borderRadius: 14, padding: 16, marginTop: 6 },
  heroStat:       { flex: 1, alignItems: "center", gap: 4 },
  heroStatVal:    { color: "#fff", fontSize: 20, fontWeight: "800" },
  heroStatLbl:    { color: "rgba(255,255,255,0.7)", fontSize: 11 },
  heroStatDivider:{ width: 1, height: 30, backgroundColor: "rgba(255,255,255,0.2)" },
  refBox:         { marginHorizontal: 16, backgroundColor: C.surface, borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: C.border },
  refLabel:       { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  refCodeRow:     { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  refCode:        { color: C.tint, fontSize: 22, fontWeight: "800", letterSpacing: 2 },
  copyBtn:        { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.tint + "22", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.tint + "44" },
  copyBtnText:    { color: C.tint, fontSize: 13, fontWeight: "700" },
  refLink:        { color: C.textMuted, fontSize: 11 },
  section:        { paddingHorizontal: 16, gap: 12 },
  sectionTitle:   { color: C.text, fontSize: 16, fontWeight: "700" },
  tiersGrid:      { flexDirection: "row", gap: 8 },
  tierCard:       { flex: 1, backgroundColor: C.surface, borderRadius: 12, padding: 12, alignItems: "center", gap: 4, borderWidth: 1 },
  tierLabel:      { fontSize: 12, fontWeight: "800" },
  tierRate:       { color: C.text, fontSize: 18, fontWeight: "800" },
  tierMin:        { color: C.textMuted, fontSize: 10 },
  howRow:         { flexDirection: "row", alignItems: "center", gap: 12 },
  howStep:        { width: 28, height: 28, borderRadius: 14, backgroundColor: C.tint + "22", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.tint + "44" },
  howStepText:    { color: C.tint, fontSize: 12, fontWeight: "800" },
  howText:        { flex: 1, color: C.textSecondary, fontSize: 13 },
  emptyWrap:      { alignItems: "center", paddingVertical: 30, gap: 8 },
  emptyTitle:     { color: C.text, fontSize: 15, fontWeight: "700" },
  emptySub:       { color: C.textMuted, fontSize: 12 },
  commRow:        { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  commIcon:       { width: 36, height: 36, borderRadius: 18, backgroundColor: "#22C55E22", alignItems: "center", justifyContent: "center" },
  commDesc:       { color: C.text, fontSize: 13, fontWeight: "600" },
  commDate:       { color: C.textMuted, fontSize: 11, marginTop: 2 },
  commAmt:        { color: "#22C55E", fontSize: 14, fontWeight: "800", textAlign: "right" },
  commStatus:     { fontSize: 10, fontWeight: "700", textAlign: "right" },
  commPaid:       { color: "#22C55E" },
  commPending:    { color: C.warning },
});
