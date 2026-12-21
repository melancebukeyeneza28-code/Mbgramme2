/**
 * Exchange screen — Currency exchange with real-time rates
 * Uses: exchange_rates (Supabase) + admin_fees
 */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { api } from "@/lib/api";

const C = Colors.dark;

interface ExchangeRate { id: string; currency_code: string; rate_to_usd: number; updated_at: string; }
interface AdminFee { transaction_type: string; fee_percentage: number; }

const FLAG: Record<string, string> = {
  USD: "🇺🇸", BIF: "🇧🇮", EUR: "🇪🇺", GBP: "🇬🇧",
  KES: "🇰🇪", RWF: "🇷🇼", UGX: "🇺🇬", TZS: "🇹🇿",
  USDT: "💵", BTC: "₿", ETH: "Ξ",
};

export default function ExchangeScreen() {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [loading, setLoading] = useState(true);
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [adminFees, setAdminFees] = useState<AdminFee[]>([]);

  const [fromCur, setFromCur] = useState("USD");
  const [toCur, setToCur] = useState("BIF");
  const [fromAmount, setFromAmount] = useState("100");
  const [pickingFrom, setPickingFrom] = useState(false);
  const [pickingTo, setPickingTo] = useState(false);

  const configuredFee = adminFees.find(f => f.transaction_type === "exchange")?.fee_percentage;
  const exchangeFee = configuredFee == null ? null : Number(configuredFee);

  const fetchData = useCallback(async () => {
    try {
      const [ratesRes, feesRes] = await Promise.all([
        api<{ rates: ExchangeRate[] }>("/sb/exchange-rates"),
        api<{ fees: AdminFee[] }>("/sb/admin-fees"),
      ]);
      setRates(ratesRes.rates ?? []);
      setAdminFees(feesRes.fees ?? []);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const getRate = (cur: string): number | null => {
    const found = rates.find(r => r.currency_code === cur);
    const updatedAt = found?.updated_at ? new Date(found.updated_at).getTime() : Number.NaN;
    const isFresh = Number.isFinite(updatedAt) && Date.now() - updatedAt <= 24 * 60 * 60 * 1000;
    return found && Number.isFinite(Number(found.rate_to_usd)) && Number(found.rate_to_usd) > 0
      && isFresh
      ? Number(found.rate_to_usd)
      : null;
  };

  const parsedFrom = parseFloat(fromAmount || "0");
  const fromRate = getRate(fromCur);
  const toRate = getRate(toCur);
  const canQuote = fromRate !== null && toRate !== null && fromCur !== toCur;
  const toAmount = canQuote ? (parsedFrom / fromRate!) * toRate! : 0;
  const feeAmt = toAmount * ((exchangeFee ?? 0) / 100);
  const netAmount = toAmount - feeAmt;
  const directRate = canQuote ? toRate / fromRate : null;
  const canConvert = canQuote && exchangeFee !== null && parsedFrom > 0;

  const swap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const tmp = fromCur;
    setFromCur(toCur);
    setToCur(tmp);
  };

  const handleConvert = async () => {
    if (!canConvert) return;
    Alert.alert(
      "Exchange unavailable",
      "Mbgramme does not yet have a verified exchange rate and atomic wallet conversion service for this transaction.",
    );
  };

  const allCurrencies = [...new Set(rates.map((rate) => rate.currency_code))].sort();

  const CurrencyPicker = ({ active, onSelect, onClose }: { active: string; onSelect: (c: string) => void; onClose: () => void }) => (
    <View style={pick.overlay}>
      <View style={pick.sheet}>
        <View style={pick.header}>
          <Text style={pick.title}>Select Currency</Text>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={C.textSecondary} /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={pick.list}>
          {allCurrencies.map(cur => (
            <TouchableOpacity
              key={cur}
              style={[pick.item, active === cur && pick.itemActive]}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onSelect(cur); onClose(); }}
            >
              <Text style={pick.flag}>{FLAG[cur] ?? "💱"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={pick.cur}>{cur}</Text>
                <Text style={pick.rate}>
                  {getRate(cur) == null ? "Rate unavailable" : `1 USD = ${getRate(cur)!.toLocaleString()} ${cur}`}
                </Text>
              </View>
              {active === cur && <Ionicons name="checkmark-circle" size={20} color={C.tint} />}
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    </View>
  );

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>Exchange</Text>
        <TouchableOpacity onPress={fetchData} style={s.backBtn}>
          <Ionicons name="refresh-outline" size={20} color={C.textSecondary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.tint} size="large" /></View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* Rate banner */}
          <View style={s.rateBanner}>
            <Ionicons name="trending-up-outline" size={14} color={C.tint} />
            <Text style={s.rateBannerText}>
              {directRate === null ? "No verified rate for this currency pair" : `1 ${fromCur} = ${directRate.toFixed(4)} ${toCur}`}
            </Text>
            <View style={s.feePill}>
              <Text style={s.feePillText}>{exchangeFee === null ? "Fee unavailable" : `Fee: ${exchangeFee}%`}</Text>
            </View>
          </View>

          {/* From */}
          <View style={s.card}>
            <Text style={s.cardLabel}>From</Text>
            <View style={s.cardRow}>
              <TouchableOpacity style={s.curBtn} disabled={!allCurrencies.length} onPress={() => { setPickingFrom(true); setPickingTo(false); }}>
                <Text style={s.curFlag}>{FLAG[fromCur] ?? "💱"}</Text>
                <Text style={s.curCode}>{fromCur}</Text>
                <Ionicons name="chevron-down" size={14} color={C.textMuted} />
              </TouchableOpacity>
              <TextInput
                style={s.amtInput}
                value={fromAmount}
                onChangeText={setFromAmount}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={C.textMuted}
                selectTextOnFocus
              />
            </View>
          </View>

          {/* Swap button */}
          <TouchableOpacity style={s.swapBtn} onPress={swap} activeOpacity={0.8}>
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.swapGrad}>
              <Ionicons name="swap-vertical" size={20} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>

          {/* To */}
          <View style={[s.card, { marginTop: -8 }]}>
            <Text style={s.cardLabel}>To (estimated)</Text>
            <View style={s.cardRow}>
              <TouchableOpacity style={s.curBtn} disabled={!allCurrencies.length} onPress={() => { setPickingTo(true); setPickingFrom(false); }}>
                <Text style={s.curFlag}>{FLAG[toCur] ?? "💱"}</Text>
                <Text style={s.curCode}>{toCur}</Text>
                <Ionicons name="chevron-down" size={14} color={C.textMuted} />
              </TouchableOpacity>
              <Text style={s.amtOutput}>
                {canQuote && exchangeFee !== null && netAmount > 0 ? netAmount.toFixed(4) : "—"}
              </Text>
            </View>
          </View>

          {/* Fee breakdown */}
          {canQuote && exchangeFee !== null && parsedFrom > 0 && (
            <View style={s.breakdown}>
              <View style={s.breakRow}><Text style={s.breakLabel}>Gross amount</Text><Text style={s.breakVal}>{toAmount.toFixed(4)} {toCur}</Text></View>
              <View style={s.breakRow}><Text style={s.breakLabel}>Exchange fee ({exchangeFee}%)</Text><Text style={s.breakVal}>- {feeAmt.toFixed(4)} {toCur}</Text></View>
              <View style={[s.breakRow, s.breakNet]}><Text style={s.breakNetLabel}>You receive</Text><Text style={s.breakNetVal}>{netAmount.toFixed(4)} {toCur}</Text></View>
            </View>
          )}

          {/* Exchange button */}
          <TouchableOpacity
            style={[s.exchangeBtn, { opacity: canConvert ? 1 : 0.4 }]}
            onPress={handleConvert}
            disabled={!canConvert}
            activeOpacity={0.85}
          >
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.exchangeGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Ionicons name="swap-horizontal" size={20} color="#fff" />
              <Text style={s.exchangeText}>Exchange Now</Text>
            </LinearGradient>
          </TouchableOpacity>

          {/* All Rates */}
          <View style={s.ratesSection}>
            <Text style={s.ratesSectionTitle}>Live Rates (vs USD)</Text>
            <Text style={s.ratesSource}>{rates.length > 0 ? "Mbgramme exchange-rate table" : "No verified exchange rates are available"}</Text>
            <View style={s.ratesGrid}>
              {allCurrencies.filter(c => c !== "USD").map(cur => (
                <View key={cur} style={s.rateItem}>
                  <Text style={s.rateFlag}>{FLAG[cur] ?? "💱"}</Text>
                  <Text style={s.rateCur}>{cur}</Text>
                  <Text style={s.rateAmt}>{getRate(cur)?.toLocaleString() ?? "—"}</Text>
                </View>
              ))}
            </View>
            {!rates.length && (
              <Text style={s.ratesSource}>
                Currency conversion is paused until current rates and safe wallet settlement are configured.
              </Text>
            )}
          </View>
        </ScrollView>
      )}

      {pickingFrom && (
        <CurrencyPicker active={fromCur} onSelect={(c) => { setFromCur(c); }} onClose={() => setPickingFrom(false)} />
      )}
      {pickingTo && (
        <CurrencyPicker active={toCur} onSelect={(c) => { setToCur(c); }} onClose={() => setPickingTo(false)} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: C.background },
  header:         { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:        { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  title:          { flex: 1, color: C.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  center:         { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll:         { padding: 16, gap: 12, paddingBottom: 50 },
  rateBanner:     { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surfaceElevated, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  rateBannerText: { flex: 1, color: C.text, fontSize: 13, fontWeight: "700" },
  feePill:        { backgroundColor: C.tint + "22", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: C.tint + "44" },
  feePillText:    { color: C.tint, fontSize: 11, fontWeight: "700" },
  card:           { backgroundColor: C.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border, gap: 10 },
  cardLabel:      { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  cardRow:        { flexDirection: "row", alignItems: "center", gap: 12 },
  curBtn:         { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.surfaceElevated, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  curFlag:        { fontSize: 18 },
  curCode:        { color: C.text, fontSize: 14, fontWeight: "800" },
  amtInput:       { flex: 1, color: C.text, fontSize: 28, fontWeight: "800", textAlign: "right" },
  amtOutput:      { flex: 1, color: "#22C55E", fontSize: 28, fontWeight: "800", textAlign: "right" },
  swapBtn:        { alignSelf: "center", zIndex: 10, marginVertical: -2 },
  swapGrad:       { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  breakdown:      { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 6, borderWidth: 1, borderColor: C.border },
  breakRow:       { flexDirection: "row", justifyContent: "space-between" },
  breakLabel:     { color: C.textMuted, fontSize: 12 },
  breakVal:       { color: C.textSecondary, fontSize: 12, fontWeight: "600" },
  breakNet:       { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6, marginTop: 4 },
  breakNetLabel:  { color: C.text, fontSize: 14, fontWeight: "700" },
  breakNetVal:    { color: "#22C55E", fontSize: 15, fontWeight: "800" },
  exchangeBtn:    { borderRadius: 14, overflow: "hidden" },
  exchangeGrad:   { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  exchangeText:   { color: "#fff", fontSize: 16, fontWeight: "800" },
  ratesSection:   { gap: 8 },
  ratesSectionTitle:{ color: C.text, fontSize: 14, fontWeight: "700" },
  ratesSource:    { color: C.textMuted, fontSize: 11 },
  ratesGrid:      { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rateItem:       { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: C.border },
  rateFlag:       { fontSize: 14 },
  rateCur:        { color: C.textSecondary, fontSize: 11, fontWeight: "700" },
  rateAmt:        { color: C.text, fontSize: 12, fontWeight: "700" },
});

const pick = StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  sheet:   { backgroundColor: C.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "70%", borderWidth: 1, borderColor: C.border },
  header:  { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1, borderBottomColor: C.border },
  title:   { color: C.text, fontSize: 16, fontWeight: "800" },
  list:    { padding: 12, gap: 4 },
  item:    { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12 },
  itemActive: { backgroundColor: C.tint + "18" },
  flag:    { fontSize: 22 },
  cur:     { color: C.text, fontSize: 14, fontWeight: "700" },
  rate:    { color: C.textMuted, fontSize: 11 },
});
