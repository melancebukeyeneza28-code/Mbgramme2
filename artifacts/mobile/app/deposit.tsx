/**
 * Mobile Money Deposit screen
 * MTN MoMo · Airtel Money · LUMICASH (Burundi) · Ecocash
 * Data: payram_deposits (Supabase)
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
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

const C = Colors.dark;
interface AdminFee { transaction_type: string; fee_percentage: number; }

const PROVIDERS = [
  { id: "payram",   name: "PayRam Crypto", color: "#F59E0B", bg: "#78350F", icon: "₿", countries: "Crypto" },
  { id: "mtn",      name: "MTN MoMo",     color: "#F59E0B", bg: "#78350F", icon: "📱", countries: "🇧🇮🇷🇼🇺🇬🇬🇭" },
  { id: "airtel",   name: "Airtel Money",  color: "#EF4444", bg: "#7F1D1D", icon: "📲", countries: "🇧🇮🇰🇪🇹🇿🇺🇬" },
  { id: "lumicash", name: "LUMICASH",      color: "#3B82F6", bg: "#1E3A5F", icon: "💙", countries: "🇧🇮" },
  { id: "ecocash",  name: "EcoCash",       color: "#22C55E", bg: "#14532D", icon: "💚", countries: "🇿🇼🇿🇲" },
  { id: "paypal",   name: "PayPal",        color: "#60A5FA", bg: "#1E3A5F", icon: "🅿️", countries: "🌍" },
  { id: "bank",     name: "Bank Transfer", color: "#8B5CF6", bg: "#3B0764", icon: "🏦", countries: "🌍" },
];

export default function DepositScreen() {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [adminFees, setAdminFees] = useState<AdminFee[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(PROVIDERS[0]);
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"select" | "enter" | "processing" | "done">("select");
  const [txRef, setTxRef] = useState("");

  const depositFee = adminFees.find(f => f.transaction_type === "deposit")?.fee_percentage ?? 1;
  const parsedAmt = parseFloat(amount || "0");
  const feeAmt = parsedAmt * (depositFee / 100);
  const creditAmt = parsedAmt - feeAmt;

  const fetchFees = useCallback(async () => {
    try {
      const res = await api<{ fees: AdminFee[] }>("/sb/admin-fees");
      setAdminFees(res.fees ?? []);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchFees(); }, [fetchFees]);

  const handleDeposit = async () => {
    Alert.alert(
      "PayRam is not configured",
      "PayRam was selected, but its hosted payment server and secure API credentials are not connected. No money was sent or credited."
    );
  };

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => step === "select" || step === "done" ? router.back() : setStep("select")} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>Deposit Funds</Text>
        <View style={{ width: 40 }} />
      </View>

      {step === "done" ? (
        <View style={s.doneWrap}>
          <View style={s.doneIcon}><Ionicons name="checkmark-circle" size={72} color="#22C55E" /></View>
          <Text style={s.doneTitle}>Deposit Received!</Text>
          <Text style={s.doneSub}>{creditAmt.toFixed(2)} USD credited to your wallet</Text>
          <Text style={s.doneRef}>Ref: {txRef}</Text>
          <TouchableOpacity style={s.doneBtn} onPress={() => router.replace("/(tabs)/finance")}>
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.doneBtnGrad}>
              <Text style={s.doneBtnText}>Back to Finance</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      ) : step === "processing" ? (
        <View style={s.processingWrap}>
          <ActivityIndicator color={C.tint} size="large" />
          <Text style={s.processingTitle}>Processing Deposit...</Text>
          <Text style={s.processingSub}>Contacting {selected.name}</Text>
          <Text style={s.processingPhone}>{phone}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {step === "select" ? (
            <>
              <Text style={s.sectionTitle}>Choose Payment Method</Text>
              <Text style={s.sectionSub}>PayRam Crypto is selected, but its payment server is not connected yet.</Text>
              <View style={s.infoBox}>
                <Ionicons name="warning-outline" size={14} color={C.warning} />
                <Text style={s.infoText}>
                  Do not send money or share payment details here. PayRam deposits stay paused until a hosted server and verified payment callbacks are configured.
                </Text>
              </View>
              <View style={s.providersGrid}>
                {PROVIDERS.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[s.providerCard, selected.id === p.id && s.providerCardSelected, { opacity: 0.5 }]}
                    disabled
                    activeOpacity={0.8}
                  >
                    <Text style={s.providerIcon}>{p.icon}</Text>
                    <Text style={[s.providerName, { color: p.color }]}>{p.name}</Text>
                    <Text style={s.providerCountries}>{p.countries}</Text>
                    <Text style={s.providerCountries}>Not connected</Text>
                    {selected.id === p.id && (
                      <Ionicons name="checkmark-circle" size={16} color={p.color} style={s.providerCheck} />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[s.nextBtn, { opacity: 0.45 }]} disabled>
                <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.nextGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Text style={s.nextText}>Continue with {selected.name}</Text>
                  <Ionicons name="arrow-forward" size={18} color="#fff" />
                </LinearGradient>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {/* Provider header */}
              <View style={[s.providerHeader, { borderColor: selected.color + "44" }]}>
                <Text style={s.provHeaderIcon}>{selected.icon}</Text>
                <View>
                  <Text style={[s.provHeaderName, { color: selected.color }]}>{selected.name}</Text>
                  <Text style={s.provHeaderSub}>{selected.countries}</Text>
                </View>
                <TouchableOpacity onPress={() => setStep("select")}>
                  <Text style={s.changeText}>Change</Text>
                </TouchableOpacity>
              </View>

              <Text style={s.fieldLabel}>Phone Number / Account</Text>
              <View style={s.inputRow}>
                <Text style={s.inputPrefix}>+</Text>
                <TextInput
                  style={s.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="257 69 127 774"
                  placeholderTextColor={C.textMuted}
                  keyboardType="phone-pad"
                />
              </View>

              <Text style={s.fieldLabel}>Amount (USD)</Text>
              <View style={s.inputRow}>
                <Text style={s.inputPrefix}>$</Text>
                <TextInput
                  style={s.input}
                  value={amount}
                  onChangeText={setAmount}
                  placeholder="0.00"
                  placeholderTextColor={C.textMuted}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                />
              </View>

              {/* Quick amounts */}
              <View style={s.quickAmts}>
                {["10", "25", "50", "100", "250", "500"].map(a => (
                  <TouchableOpacity key={a} style={[s.quickAmt, amount === a && s.quickAmtActive]} onPress={() => setAmount(a)}>
                    <Text style={[s.quickAmtText, amount === a && { color: C.tint }]}>${a}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {parsedAmt > 0 && (
                <View style={s.feeBox}>
                  <View style={s.feeRow}><Text style={s.feeLabel}>Deposit amount</Text><Text style={s.feeVal}>${parsedAmt.toFixed(2)}</Text></View>
                  <View style={s.feeRow}><Text style={s.feeLabel}>Fee ({depositFee}%)</Text><Text style={s.feeVal}>-${feeAmt.toFixed(2)}</Text></View>
                  <View style={[s.feeRow, s.feeNet]}><Text style={s.feeNetLabel}>You receive</Text><Text style={s.feeNetVal}>${creditAmt.toFixed(2)}</Text></View>
                </View>
              )}

              <View style={s.infoBox}>
                <Ionicons name="phone-portrait-outline" size={14} color={C.tint} />
                <Text style={s.infoText}>
                  Payment processing is not connected. No payment will be started or credited from this screen.
                </Text>
              </View>

              <TouchableOpacity
                style={[s.nextBtn, { opacity: parsedAmt > 0 && phone.length > 5 ? 1 : 0.4 }]}
                onPress={handleDeposit}
                disabled
              >
                <LinearGradient colors={["#22C55E", "#16A34A"]} style={s.nextGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Ionicons name="arrow-down-circle-outline" size={20} color="#fff" />
                  <Text style={s.nextText}>Deposit ${parsedAmt.toFixed(2)}</Text>
                </LinearGradient>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container:         { flex: 1, backgroundColor: C.background },
  header:            { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:           { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  title:             { flex: 1, color: C.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  scroll:            { padding: 16, gap: 16, paddingBottom: 50 },
  sectionTitle:      { color: C.text, fontSize: 16, fontWeight: "700" },
  sectionSub:        { color: C.textMuted, fontSize: 12, marginTop: -8 },
  providersGrid:     { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  providerCard:      { width: "48%", backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: C.border, position: "relative" },
  providerCardSelected: { borderColor: C.tint, backgroundColor: C.tint + "08" },
  providerIcon:      { fontSize: 28 },
  providerName:      { fontSize: 13, fontWeight: "700" },
  providerCountries: { fontSize: 14 },
  providerCheck:     { position: "absolute", top: 8, right: 8 },
  nextBtn:           { borderRadius: 14, overflow: "hidden" },
  nextGrad:          { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  nextText:          { color: "#fff", fontSize: 16, fontWeight: "800" },
  providerHeader:    { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1 },
  provHeaderIcon:    { fontSize: 28 },
  provHeaderName:    { fontSize: 15, fontWeight: "800" },
  provHeaderSub:     { fontSize: 14, color: C.textMuted },
  changeText:        { color: C.tint, fontSize: 13, fontWeight: "700", marginLeft: "auto" },
  fieldLabel:        { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  inputRow:          { flexDirection: "row", alignItems: "center", backgroundColor: C.inputBackground, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16 },
  inputPrefix:       { color: C.textMuted, fontSize: 18, fontWeight: "700", marginRight: 4 },
  input:             { flex: 1, color: C.text, fontSize: 20, fontWeight: "700", paddingVertical: 14 },
  quickAmts:         { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickAmt:          { flex: 1, minWidth: "28%", alignItems: "center", backgroundColor: C.surfaceElevated, borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  quickAmtActive:    { backgroundColor: C.tint + "22", borderColor: C.tint },
  quickAmtText:      { color: C.textSecondary, fontSize: 13, fontWeight: "700" },
  feeBox:            { backgroundColor: C.surface, borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: C.border },
  feeRow:            { flexDirection: "row", justifyContent: "space-between" },
  feeLabel:          { color: C.textMuted, fontSize: 12 },
  feeVal:            { color: C.textSecondary, fontSize: 12, fontWeight: "600" },
  feeNet:            { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6, marginTop: 4 },
  feeNetLabel:       { color: C.text, fontSize: 14, fontWeight: "700" },
  feeNetVal:         { color: "#22C55E", fontSize: 15, fontWeight: "800" },
  infoBox:           { flexDirection: "row", gap: 8, backgroundColor: C.tint + "18", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.tint + "33" },
  infoText:          { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  doneWrap:          { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 16 },
  doneIcon:          { width: 120, height: 120, borderRadius: 60, backgroundColor: "#22C55E22", alignItems: "center", justifyContent: "center" },
  doneTitle:         { color: C.text, fontSize: 26, fontWeight: "800" },
  doneSub:           { color: C.textSecondary, fontSize: 15, textAlign: "center" },
  doneRef:           { color: C.textMuted, fontSize: 12 },
  doneBtn:           { borderRadius: 14, overflow: "hidden", width: "100%" },
  doneBtnGrad:       { paddingVertical: 16, alignItems: "center" },
  doneBtnText:       { color: "#fff", fontSize: 16, fontWeight: "800" },
  processingWrap:    { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  processingTitle:   { color: C.text, fontSize: 20, fontWeight: "800" },
  processingSub:     { color: C.textSecondary, fontSize: 14 },
  processingPhone:   { color: C.tint, fontSize: 16, fontWeight: "700" },
});
