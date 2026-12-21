/**
 * Virtual Cards screen — Apply for VISA/MASTERCARD cards
 * Data from Supabase: card_tiers + mbgramme_cards
 */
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
import { api } from "@/lib/api";

const C = Colors.dark;

interface CardTier {
  id: string; brand: string; card_level: string;
  selling_price: number; min_funding: number; cost_price: number;
}
interface UserCard {
  id: string; card_tier_id: string; brand: string;
  card_level: string; card_number?: string; status: string;
  balance: number; created_at: string;
}

const BRAND_COLORS: Record<string, [string, string]> = {
  "VISA-Classic":    ["#1E3A5F", "#1D4ED8"],
  "VISA-Platinum":   ["#3B0764", "#7C3AED"],
  "MASTERCARD-Classic": ["#1A2E1A", "#15803D"],
};

function CardDisplay({ tier, mini }: { tier: CardTier; mini?: boolean }) {
  const key = `${tier.brand}-${tier.card_level}`;
  const g = BRAND_COLORS[key] ?? ["#1A1A36", "#4F46E5"];
  return (
    <LinearGradient colors={g as [string, string]} style={mini ? cd.cardMini : cd.card} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
      <View style={cd.top}>
        <Text style={[cd.brand, mini && { fontSize: 12 }]}>{tier.brand}</Text>
        <View style={cd.levelBadge}><Text style={cd.levelText}>{tier.card_level}</Text></View>
      </View>
      <View style={cd.chip}><View style={cd.chipInner} /></View>
      {!mini && <Text style={cd.cardNum}>•••• •••• •••• ####</Text>}
      <View style={cd.priceRow}>
        <View>
          <Text style={cd.priceLbl}>{mini ? "Price" : "Card Price"}</Text>
          <Text style={cd.price}>${tier.selling_price.toFixed(2)}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={cd.priceLbl}>{mini ? "Min." : "Min. Funding"}</Text>
          <Text style={cd.minFund}>${tier.min_funding.toFixed(2)}</Text>
        </View>
      </View>
    </LinearGradient>
  );
}

export default function CardsScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [tiers, setTiers] = useState<CardTier[]>([]);
  const [userCards, setUserCards] = useState<UserCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CardTier | null>(null);
  const [showApply, setShowApply] = useState(false);
  const [fundAmount, setFundAmount] = useState("");
  const [applying, setApplying] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [tiersRes, cardsRes] = await Promise.all([
        api<{ cardTiers: CardTier[] }>("/sb/card-tiers"),
        api<{ cards: UserCard[] }>(`/sb/user-cards?userId=${user?.id}`),
      ]);
      setTiers(tiersRes.cardTiers ?? []);
      setUserCards(cardsRes.cards ?? []);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleApply = async () => {
    if (!selected || !user) return;
    const fund = parseFloat(fundAmount);
    if (isNaN(fund) || fund < selected.min_funding) {
      Alert.alert("Invalid Amount", `Minimum funding for this card is $${selected.min_funding.toFixed(2)}`);
      return;
    }
    if (fund < selected.selling_price + selected.min_funding) {
      Alert.alert("Insufficient", `You need at least $${(selected.selling_price + selected.min_funding).toFixed(2)} (card fee + funding)`);
      return;
    }
    setApplying(true);
    try {
      await api("/sb/apply-card", { method: "POST", body: JSON.stringify({ userId: user.id, cardTierId: selected.id, fundAmount: fund }) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Application Submitted", `Your ${selected.brand} ${selected.card_level} card application has been submitted. Processing in 24-48 hours.`);
      setShowApply(false);
      setFundAmount("");
      fetchData();
    } catch {
      Alert.alert("Error", "Card application failed. Please try again.");
    } finally {
      setApplying(false);
    }
  };

  const totalCost = selected ? selected.selling_price + parseFloat(fundAmount || "0") : 0;

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>Virtual Cards</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.tint} size="large" /></View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {/* My Cards */}
          {userCards.length > 0 && (
            <View style={s.section}>
              <Text style={s.sectionTitle}>My Cards ({userCards.length})</Text>
              {userCards.map((uc) => (
                <View key={uc.id} style={s.myCard}>
                  <LinearGradient colors={["#1A1A36", "#2D2D5E"]} style={s.myCardGrad}>
                    <View style={s.myCardTop}>
                      <Text style={s.myCardBrand}>{uc.brand}</Text>
                      <View style={[s.statusChip, uc.status === "active" ? s.statusActive : s.statusPending]}>
                        <Text style={[s.statusText, uc.status === "active" ? { color: "#22C55E" } : { color: C.warning }]}>
                          {uc.status}
                        </Text>
                      </View>
                    </View>
                    <Text style={s.myCardNum}>{uc.card_number ?? "•••• •••• •••• ••••"}</Text>
                    <View style={s.myCardBottom}>
                      <Text style={s.myCardBal}>Balance: ${uc.balance.toFixed(2)}</Text>
                      <Text style={s.myCardDate}>{new Date(uc.created_at).toLocaleDateString()}</Text>
                    </View>
                  </LinearGradient>
                </View>
              ))}
            </View>
          )}

          {/* Available Card Tiers */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Available Cards ({tiers.length})</Text>
            <Text style={s.sectionSub}>Choose a card tier and apply</Text>
            {tiers.map((tier) => (
              <TouchableOpacity
                key={tier.id}
                onPress={() => { setSelected(tier); setShowApply(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); }}
                activeOpacity={0.9}
              >
                <CardDisplay tier={tier} />
                <View style={s.applyBar}>
                  <View style={s.applyDetails}>
                    <Text style={s.applyDetail}>Card fee: ${tier.selling_price.toFixed(2)}</Text>
                    <Text style={s.applyDetail}>Min funding: ${tier.min_funding.toFixed(2)}</Text>
                  </View>
                  <View style={s.applyBtn}>
                    <Ionicons name="add-circle" size={16} color={C.tint} />
                    <Text style={s.applyBtnText}>Apply Now</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Benefits */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Card Benefits</Text>
            {[
              { icon: "globe-outline", text: "Use anywhere VISA/MASTERCARD is accepted" },
              { icon: "shield-checkmark-outline", text: "Secured by Mbgramme Trade Assurance" },
              { icon: "refresh-outline", text: "Load and reload anytime from your wallet" },
              { icon: "phone-portrait-outline", text: "Virtual card for online payments instantly" },
              { icon: "lock-closed-outline", text: "Freeze/unfreeze your card anytime" },
            ].map((b) => (
              <View key={b.text} style={s.benefitRow}>
                <Ionicons name={b.icon as any} size={16} color={C.tint} />
                <Text style={s.benefitText}>{b.text}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {/* Apply Modal */}
      {showApply && selected && (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowApply(false)}>
          <View style={mo.container}>
            <View style={mo.handle} />
            <View style={mo.header}>
              <Text style={mo.title}>Apply for {selected.brand} {selected.card_level}</Text>
              <TouchableOpacity onPress={() => setShowApply(false)}>
                <Ionicons name="close" size={24} color={C.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={mo.body}>
              <CardDisplay tier={selected} mini />
              <View style={mo.summaryBox}>
                <View style={mo.summaryRow}>
                  <Text style={mo.summaryLabel}>Card issuance fee</Text>
                  <Text style={mo.summaryVal}>${selected.selling_price.toFixed(2)}</Text>
                </View>
                <View style={mo.summaryRow}>
                  <Text style={mo.summaryLabel}>Initial funding</Text>
                  <Text style={mo.summaryVal}>${parseFloat(fundAmount || "0").toFixed(2)}</Text>
                </View>
                <View style={[mo.summaryRow, mo.summaryTotal]}>
                  <Text style={mo.totalLabel}>Total deducted</Text>
                  <Text style={mo.totalVal}>${totalCost.toFixed(2)}</Text>
                </View>
              </View>
              <Text style={mo.fieldLabel}>Initial Funding Amount (USD)</Text>
              <Text style={mo.fieldSub}>Minimum: ${selected.min_funding.toFixed(2)}</Text>
              <View style={mo.inputRow}>
                <Text style={mo.inputCurrency}>$</Text>
                <TextInput
                  style={mo.input}
                  value={fundAmount}
                  onChangeText={setFundAmount}
                  keyboardType="decimal-pad"
                  placeholder={selected.min_funding.toFixed(2)}
                  placeholderTextColor={C.textMuted}
                  selectTextOnFocus
                />
              </View>
              <View style={mo.infoBox}>
                <Ionicons name="information-circle-outline" size={14} color={C.tint} />
                <Text style={mo.infoText}>
                  Processing takes 24-48 hours. Your card details will be available in "My Cards" once approved.
                </Text>
              </View>
              <TouchableOpacity
                style={[mo.submitBtn, { opacity: !fundAmount || applying ? 0.5 : 1 }]}
                onPress={handleApply}
                disabled={!fundAmount || applying}
                activeOpacity={0.85}
              >
                <LinearGradient colors={[C.tint, C.tintSecondary]} style={mo.submitGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  {applying ? <ActivityIndicator color="#fff" /> : (
                    <>
                      <Ionicons name="card-outline" size={18} color="#fff" />
                      <Text style={mo.submitText}>Apply for Card</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container:    { flex: 1, backgroundColor: C.background },
  header:       { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:      { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  title:        { flex: 1, color: C.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  center:       { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll:       { padding: 16, gap: 24, paddingBottom: 50 },
  section:      { gap: 12 },
  sectionTitle: { color: C.text, fontSize: 16, fontWeight: "700" },
  sectionSub:   { color: C.textMuted, fontSize: 12, marginTop: -6 },
  myCard:       { borderRadius: 18, overflow: "hidden" },
  myCardGrad:   { padding: 20, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: C.border },
  myCardTop:    { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  myCardBrand:  { color: "#fff", fontSize: 16, fontWeight: "800" },
  statusChip:   { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  statusActive: { backgroundColor: "#22C55E22", borderColor: "#22C55E44" },
  statusPending:{ backgroundColor: "#F59E0B22", borderColor: "#F59E0B44" },
  statusText:   { fontSize: 11, fontWeight: "700" },
  myCardNum:    { color: "rgba(255,255,255,0.7)", fontSize: 14, letterSpacing: 2, fontFamily: Platform.OS === "ios" ? "Courier" : "monospace" },
  myCardBottom: { flexDirection: "row", justifyContent: "space-between" },
  myCardBal:    { color: "#fff", fontSize: 14, fontWeight: "700" },
  myCardDate:   { color: "rgba(255,255,255,0.5)", fontSize: 12 },
  applyBar:     { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.surface, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderTopWidth: 0, borderColor: C.border },
  applyDetails: { gap: 2 },
  applyDetail:  { color: C.textMuted, fontSize: 11 },
  applyBtn:     { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.tint + "22", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.tint + "44" },
  applyBtnText: { color: C.tint, fontSize: 13, fontWeight: "700" },
  benefitRow:   { flexDirection: "row", alignItems: "center", gap: 10 },
  benefitText:  { color: C.textSecondary, fontSize: 13, flex: 1 },
});

const cd = StyleSheet.create({
  card:      { borderRadius: 18, padding: 20, gap: 12, minHeight: 180 },
  cardMini:  { borderRadius: 16, padding: 16, gap: 8 },
  top:       { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand:     { color: "#fff", fontSize: 16, fontWeight: "800" },
  levelBadge:{ backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  levelText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  chip:      { width: 36, height: 26, borderRadius: 6, backgroundColor: "#D4A017", alignItems: "center", justifyContent: "center" },
  chipInner: { width: 22, height: 16, borderRadius: 4, borderWidth: 1, borderColor: "#B8860B" },
  cardNum:   { color: "rgba(255,255,255,0.6)", fontSize: 14, letterSpacing: 3 },
  priceRow:  { flexDirection: "row", justifyContent: "space-between" },
  priceLbl:  { color: "rgba(255,255,255,0.5)", fontSize: 9, fontWeight: "700" },
  price:     { color: "#fff", fontSize: 22, fontWeight: "800", marginTop: 2 },
  minFund:   { color: "rgba(255,255,255,0.8)", fontSize: 16, fontWeight: "700", marginTop: 2 },
});

const mo = StyleSheet.create({
  container:   { flex: 1, backgroundColor: C.background },
  handle:      { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: "center", marginTop: 12 },
  header:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  title:       { color: C.text, fontSize: 16, fontWeight: "800" },
  body:        { padding: 20, gap: 16 },
  summaryBox:  { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: C.border },
  summaryRow:  { flexDirection: "row", justifyContent: "space-between" },
  summaryLabel:{ color: C.textSecondary, fontSize: 13 },
  summaryVal:  { color: C.text, fontSize: 13, fontWeight: "700" },
  summaryTotal:{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8, marginTop: 4 },
  totalLabel:  { color: C.text, fontSize: 14, fontWeight: "700" },
  totalVal:    { color: C.tint, fontSize: 16, fontWeight: "800" },
  fieldLabel:  { color: C.text, fontSize: 14, fontWeight: "700" },
  fieldSub:    { color: C.textMuted, fontSize: 12, marginTop: -8 },
  inputRow:    { flexDirection: "row", alignItems: "center", backgroundColor: C.inputBackground, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16 },
  inputCurrency:{ color: C.textMuted, fontSize: 20, fontWeight: "700", marginRight: 4 },
  input:       { flex: 1, color: C.text, fontSize: 22, fontWeight: "700", paddingVertical: 14 },
  infoBox:     { flexDirection: "row", gap: 8, backgroundColor: C.tint + "18", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.tint + "33" },
  infoText:    { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  submitBtn:   { borderRadius: 14, overflow: "hidden" },
  submitGrad:  { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  submitText:  { color: "#fff", fontSize: 16, fontWeight: "800" },
});
