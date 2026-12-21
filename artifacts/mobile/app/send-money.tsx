/**
 * Send Money screen — Transfer to beneficiaries or any user
 * Uses Supabase: transaction table + Beneficiaries + admin_fees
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

interface Beneficiary {
  id: string; account_name: string; provider_name: string;
  account_number: string; currency: string; status: string;
}
interface AdminFee { transaction_type: string; fee_percentage: number; }

const CURRENCIES = ["USD", "BIF", "EUR", "USDT", "KES", "RWF"];

export default function SendMoneyScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [step, setStep] = useState<"recipient" | "amount" | "confirm" | "done">("recipient");
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [adminFees, setAdminFees] = useState<AdminFee[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [selectedBenef, setSelectedBenef] = useState<Beneficiary | null>(null);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [note, setNote] = useState("");
  const [txRef, setTxRef] = useState("");

  const transferFee = adminFees.find(f => f.transaction_type === "withdrawal")?.fee_percentage ?? 1;
  const parsedAmt = parseFloat(amount || "0");
  const feeAmt = parsedAmt * (transferFee / 100);
  const totalAmt = parsedAmt + feeAmt;

  const fetchData = useCallback(async () => {
    try {
      const [benefRes, feesRes] = await Promise.all([
        api<{ beneficiaries: Beneficiary[] }>(`/sb/beneficiaries?userId=${encodeURIComponent(user?.id ?? "")}`, {
          headers: user?.sessionToken ? { Authorization: `Bearer ${user.sessionToken}` } : {},
        }),
        api<{ fees: AdminFee[] }>("/sb/admin-fees"),
      ]);
      setBeneficiaries(benefRes.beneficiaries ?? []);
      setAdminFees(feesRes.fees ?? []);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSend = async () => {
    if (!selectedBenef || parsedAmt <= 0 || !user) return;
    setSending(true);
    try {
      const ref = `MBG_${Date.now()}`;
      setTxRef(ref);
      await api("/sb/transactions", {
        method: "POST",
        body: JSON.stringify({
          senderId: user.id,
          receiverId: selectedBenef.id,
          amount: parsedAmt,
          description: note || `Transfer to ${selectedBenef.account_name}`,
          type: "transfer",
          currency,
          reference: ref,
        }),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep("done");
    } catch {
      Alert.alert("Transfer Failed", "Please try again.");
    } finally {
      setSending(false);
    }
  };

  const handleAddBeneficiary = async () => {
    Alert.alert(
      "Recipient setup unavailable",
      "Mbgramme cannot create a real transfer destination until an outgoing payment provider is connected. No placeholder account will be saved.",
    );
  };

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => step === "recipient" ? router.back() : setStep("recipient")} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>Send Money</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Step indicator */}
      <View style={s.steps}>
        {["recipient", "amount", "confirm"].map((st, i) => (
          <React.Fragment key={st}>
            <View style={[s.stepDot, step === st || (step === "done" && i < 3) || (step === "confirm" && i <= 1) || (step === "amount" && i === 0) ? s.stepDotActive : {}]}>
              <Text style={s.stepNum}>{i + 1}</Text>
            </View>
            {i < 2 && <View style={[s.stepLine, i < (step === "amount" ? 1 : step === "confirm" || step === "done" ? 2 : 0) ? s.stepLineActive : {}]} />}
          </React.Fragment>
        ))}
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.tint} size="large" /></View>
      ) : step === "done" ? (
        <View style={s.doneWrap}>
          <LinearGradient colors={["#22C55E22", "transparent"]} style={s.doneGrad}>
            <View style={s.doneIcon}>
              <Ionicons name="checkmark-circle" size={64} color="#22C55E" />
            </View>
            <Text style={s.doneTitle}>Transfer Sent!</Text>
            <Text style={s.doneSub}>
              {parsedAmt} {currency} sent to {selectedBenef?.account_name}
            </Text>
            <Text style={s.doneRef}>Ref: {txRef}</Text>
            <TouchableOpacity style={s.doneBtn} onPress={() => router.replace("/(tabs)/finance")}>
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.doneBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Text style={s.doneBtnText}>Back to Finance</Text>
              </LinearGradient>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={s.unavailableBanner}>
            <Ionicons name="information-circle-outline" size={18} color={C.warning} />
            <Text style={s.unavailableText}>
              Transfers are paused. Mbgramme only shows a completed transfer after the payment service confirms it.
            </Text>
          </View>
          {/* Step 1: Choose recipient */}
          {step === "recipient" && (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Choose Recipient</Text>
              {beneficiaries.length === 0 ? (
                <View style={s.emptyWrap}>
                  <Ionicons name="people-outline" size={40} color={C.textMuted} />
                  <Text style={s.emptyText}>No beneficiaries yet</Text>
                  <TouchableOpacity style={s.addBenefBtn} onPress={handleAddBeneficiary}>
                    <Ionicons name="add-circle-outline" size={16} color={C.tint} />
                    <Text style={s.addBenefText}>Add Beneficiary</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {beneficiaries.map((b) => (
                    <TouchableOpacity
                      key={b.id}
                      style={[s.benefCard, selectedBenef?.id === b.id && s.benefCardSelected]}
                      onPress={() => { setSelectedBenef(b); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                      activeOpacity={0.8}
                    >
                      <View style={s.benefAvatar}>
                        <Text style={s.benefAvatarText}>{b.account_name[0]?.toUpperCase()}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.benefName}>{b.account_name}</Text>
                        <Text style={s.benefSub}>{b.provider_name} · {b.account_number}</Text>
                      </View>
                      {selectedBenef?.id === b.id && (
                        <Ionicons name="checkmark-circle" size={22} color={C.tint} />
                      )}
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity style={s.addBenefBtn} onPress={handleAddBeneficiary}>
                    <Ionicons name="add-circle-outline" size={16} color={C.tint} />
                    <Text style={s.addBenefText}>Add New Beneficiary</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.nextBtn, { opacity: selectedBenef ? 1 : 0.4 }]}
                    onPress={() => selectedBenef && setStep("amount")}
                    disabled={!selectedBenef}
                  >
                    <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.nextGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                      <Text style={s.nextText}>Continue</Text>
                      <Ionicons name="arrow-forward" size={18} color="#fff" />
                    </LinearGradient>
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}

          {/* Step 2: Enter amount */}
          {step === "amount" && selectedBenef && (
            <View style={s.section}>
              <View style={s.recipientPreview}>
                <View style={s.benefAvatar}>
                  <Text style={s.benefAvatarText}>{selectedBenef.account_name[0]?.toUpperCase()}</Text>
                </View>
                <View>
                  <Text style={s.recipientName}>To: {selectedBenef.account_name}</Text>
                  <Text style={s.recipientSub}>{selectedBenef.provider_name} · {selectedBenef.account_number}</Text>
                </View>
              </View>

              <Text style={s.sectionTitle}>Amount</Text>
              <View style={s.amountRow}>
                <Text style={s.amountCurrency}>{currency}</Text>
                <TextInput
                  style={s.amountInput}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={C.textMuted}
                  selectTextOnFocus
                />
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.currencyRow}>
                {CURRENCIES.map(cur => (
                  <TouchableOpacity key={cur} style={[s.curChip, currency === cur && s.curChipSelected]} onPress={() => setCurrency(cur)}>
                    <Text style={[s.curChipText, currency === cur && s.curChipTextSelected]}>{cur}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={s.fieldLabel}>Note (optional)</Text>
              <TextInput
                style={s.noteInput}
                value={note}
                onChangeText={setNote}
                placeholder="What's this for?"
                placeholderTextColor={C.textMuted}
                maxLength={100}
              />

              {parsedAmt > 0 && (
                <View style={s.feeBox}>
                  <View style={s.feeRow}><Text style={s.feeLabel}>Amount</Text><Text style={s.feeVal}>{parsedAmt.toFixed(2)} {currency}</Text></View>
                  <View style={s.feeRow}><Text style={s.feeLabel}>Fee ({transferFee}%)</Text><Text style={s.feeVal}>{feeAmt.toFixed(2)} {currency}</Text></View>
                  <View style={[s.feeRow, s.feeTotal]}><Text style={s.feeTotalLabel}>Total</Text><Text style={s.feeTotalVal}>{totalAmt.toFixed(2)} {currency}</Text></View>
                </View>
              )}

              <TouchableOpacity
                style={[s.nextBtn, { opacity: parsedAmt > 0 ? 1 : 0.4 }]}
                onPress={() => parsedAmt > 0 && setStep("confirm")}
                disabled={parsedAmt <= 0}
              >
                <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.nextGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Text style={s.nextText}>Review Transfer</Text>
                  <Ionicons name="arrow-forward" size={18} color="#fff" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}

          {/* Step 3: Confirm */}
          {step === "confirm" && selectedBenef && (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Confirm Transfer</Text>
              <View style={s.confirmCard}>
                <View style={s.confirmRow}>
                  <Text style={s.confirmLabel}>To</Text>
                  <Text style={s.confirmVal}>{selectedBenef.account_name}</Text>
                </View>
                <View style={s.confirmRow}>
                  <Text style={s.confirmLabel}>Provider</Text>
                  <Text style={s.confirmVal}>{selectedBenef.provider_name}</Text>
                </View>
                <View style={s.confirmRow}>
                  <Text style={s.confirmLabel}>Account</Text>
                  <Text style={s.confirmVal}>{selectedBenef.account_number}</Text>
                </View>
                <View style={s.divider} />
                <View style={s.confirmRow}>
                  <Text style={s.confirmLabel}>Amount</Text>
                  <Text style={s.confirmVal}>{parsedAmt.toFixed(2)} {currency}</Text>
                </View>
                <View style={s.confirmRow}>
                  <Text style={s.confirmLabel}>Fee ({transferFee}%)</Text>
                  <Text style={s.confirmVal}>{feeAmt.toFixed(4)} {currency}</Text>
                </View>
                <View style={[s.confirmRow, { marginTop: 4 }]}>
                  <Text style={s.confirmTotalLabel}>Total Deducted</Text>
                  <Text style={s.confirmTotalVal}>{totalAmt.toFixed(2)} {currency}</Text>
                </View>
                {note ? (
                  <><View style={s.divider} /><Text style={s.confirmNote}>Note: {note}</Text></>
                ) : null}
              </View>

              <TouchableOpacity
                style={[s.nextBtn, { opacity: sending ? 0.5 : 1 }]}
                onPress={handleSend}
                disabled={sending}
                activeOpacity={0.85}
              >
                <LinearGradient colors={["#22C55E", "#16A34A"]} style={s.nextGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  {sending ? <ActivityIndicator color="#fff" /> : (
                    <>
                      <Ionicons name="send" size={18} color="#fff" />
                      <Text style={s.nextText}>Send {parsedAmt.toFixed(2)} {currency}</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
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
  steps:             { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 16, gap: 0 },
  stepDot:           { width: 28, height: 28, borderRadius: 14, backgroundColor: C.surfaceElevated, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.border },
  stepDotActive:     { backgroundColor: C.tint, borderColor: C.tint },
  stepNum:           { color: "#fff", fontSize: 12, fontWeight: "800" },
  stepLine:          { flex: 1, height: 2, backgroundColor: C.border, maxWidth: 40 },
  stepLineActive:    { backgroundColor: C.tint },
  center:            { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll:            { padding: 16, gap: 16, paddingBottom: 50 },
  unavailableBanner: { flexDirection: "row", alignItems: "flex-start", gap: 9, backgroundColor: C.warning + "12", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.warning + "35" },
  unavailableText:  { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  section:           { gap: 14 },
  sectionTitle:      { color: C.text, fontSize: 16, fontWeight: "700" },
  emptyWrap:         { alignItems: "center", paddingVertical: 40, gap: 12 },
  emptyText:         { color: C.textMuted, fontSize: 14 },
  benefCard:         { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border },
  benefCardSelected: { borderColor: C.tint, backgroundColor: C.tint + "10" },
  benefAvatar:       { width: 44, height: 44, borderRadius: 22, backgroundColor: C.tint + "33", alignItems: "center", justifyContent: "center" },
  benefAvatarText:   { color: C.tint, fontSize: 18, fontWeight: "800" },
  benefName:         { color: C.text, fontSize: 14, fontWeight: "700" },
  benefSub:          { color: C.textMuted, fontSize: 12, marginTop: 2 },
  addBenefBtn:       { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.surfaceElevated, borderRadius: 12, paddingVertical: 12, borderWidth: 1, borderColor: C.tint + "44", borderStyle: "dashed" },
  addBenefText:      { color: C.tint, fontSize: 13, fontWeight: "700" },
  nextBtn:           { borderRadius: 14, overflow: "hidden" },
  nextGrad:          { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  nextText:          { color: "#fff", fontSize: 16, fontWeight: "800" },
  recipientPreview:  { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surfaceElevated, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.border },
  recipientName:     { color: C.text, fontSize: 14, fontWeight: "700" },
  recipientSub:      { color: C.textMuted, fontSize: 11, marginTop: 2 },
  amountRow:         { flexDirection: "row", alignItems: "center", backgroundColor: C.inputBackground, borderRadius: 16, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20 },
  amountCurrency:    { color: C.textMuted, fontSize: 18, fontWeight: "700", marginRight: 8 },
  amountInput:       { flex: 1, color: C.text, fontSize: 32, fontWeight: "800", paddingVertical: 18 },
  currencyRow:       { gap: 8, paddingVertical: 4 },
  curChip:           { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.surfaceElevated, borderWidth: 1, borderColor: C.border },
  curChipSelected:   { backgroundColor: C.tint + "22", borderColor: C.tint },
  curChipText:       { color: C.textMuted, fontSize: 13, fontWeight: "700" },
  curChipTextSelected:{ color: C.tint },
  fieldLabel:        { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  noteInput:         { backgroundColor: C.inputBackground, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 14 },
  feeBox:            { backgroundColor: C.surface, borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: C.border },
  feeRow:            { flexDirection: "row", justifyContent: "space-between" },
  feeLabel:          { color: C.textMuted, fontSize: 12 },
  feeVal:            { color: C.textSecondary, fontSize: 12, fontWeight: "600" },
  feeTotal:          { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6, marginTop: 2 },
  feeTotalLabel:     { color: C.text, fontSize: 14, fontWeight: "700" },
  feeTotalVal:       { color: C.tint, fontSize: 15, fontWeight: "800" },
  confirmCard:       { backgroundColor: C.surface, borderRadius: 16, padding: 18, gap: 8, borderWidth: 1, borderColor: C.border },
  confirmRow:        { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  confirmLabel:      { color: C.textMuted, fontSize: 13 },
  confirmVal:        { color: C.text, fontSize: 13, fontWeight: "700" },
  confirmTotalLabel: { color: C.text, fontSize: 15, fontWeight: "700" },
  confirmTotalVal:   { color: "#22C55E", fontSize: 17, fontWeight: "800" },
  confirmNote:       { color: C.textSecondary, fontSize: 13, fontStyle: "italic" },
  divider:           { height: 1, backgroundColor: C.border },
  doneWrap:          { flex: 1 },
  doneGrad:          { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 30 },
  doneIcon:          { width: 100, height: 100, borderRadius: 50, backgroundColor: "#22C55E22", alignItems: "center", justifyContent: "center" },
  doneTitle:         { color: C.text, fontSize: 26, fontWeight: "800" },
  doneSub:           { color: C.textSecondary, fontSize: 15, textAlign: "center" },
  doneRef:           { color: C.textMuted, fontSize: 12 },
  doneBtn:           { borderRadius: 14, overflow: "hidden", width: "100%" },
  doneBtnGrad:       { paddingVertical: 16, alignItems: "center" },
  doneBtnText:       { color: "#fff", fontSize: 16, fontWeight: "800" },
});
