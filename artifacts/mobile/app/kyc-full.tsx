/**
 * Full KYC Verification flow — 3-step process
 * Unlocks: Crypto, Partner Program, Campaigns, full Fintech access
 */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState } from "react";
import {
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

const STEPS = [
  { key: "personal",  icon: "person-outline",          title: "Personal Info",    desc: "Full name, date of birth, nationality" },
  { key: "document",  icon: "document-text-outline",   title: "ID Document",      desc: "National ID, passport, or driver's license" },
  { key: "selfie",    icon: "camera-outline",          title: "Selfie Verification", desc: "Take a selfie holding your ID" },
];

export default function KycFullScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Form data
  const [fullName, setFullName]         = useState(user?.name ?? "");
  const [dob, setDob]                   = useState("");
  const [nationality, setNationality]   = useState("");
  const [idType, setIdType]             = useState("national_id");
  const [idNumber, setIdNumber]         = useState("");
  const [address, setAddress]           = useState("");
  const [selfieNote, setSelfieNote]     = useState("");

  const ID_TYPES = [
    { id: "national_id", label: "National ID" },
    { id: "passport",    label: "Passport" },
    { id: "driver",      label: "Driver's License" },
  ];

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      await api("/api/marketplace/kyc", {
        method: "POST",
        body: JSON.stringify({ userId: user.id }),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        "KYC Submitted! ✅",
        "Your identity verification is under review. You will be notified within 24-48 hours.",
        [{ text: "OK", onPress: () => router.replace("/(tabs)/finance") }]
      );
    } catch {
      Alert.alert("Submission Failed", "Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const canProceed = () => {
    if (step === 0) return fullName.length > 2 && dob.length > 4 && nationality.length > 1;
    if (step === 1) return idNumber.length > 3 && address.length > 5;
    return true;
  };

  return (
    <View style={s.container}>
      <View style={[s.header, { paddingTop: topPad }]}>
        <TouchableOpacity onPress={() => step === 0 ? router.back() : setStep(s2 => s2 - 1)} style={s.backBtn}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>KYC Verification</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Progress */}
      <View style={s.progress}>
        {STEPS.map((st, i) => (
          <React.Fragment key={st.key}>
            <View style={[s.progressDot, i <= step && s.progressDotActive, i < step && s.progressDotDone]}>
              {i < step ? (
                <Ionicons name="checkmark" size={14} color="#fff" />
              ) : (
                <Text style={s.progressNum}>{i + 1}</Text>
              )}
            </View>
            {i < 2 && <View style={[s.progressLine, i < step && s.progressLineActive]} />}
          </React.Fragment>
        ))}
      </View>
      <Text style={s.stepTitle}>{STEPS[step].title}</Text>
      <Text style={s.stepDesc}>{STEPS[step].desc}</Text>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Step 0: Personal Info */}
        {step === 0 && (
          <View style={s.form}>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Full Name (as on ID)</Text>
              <TextInput style={s.input} value={fullName} onChangeText={setFullName} placeholder="Melance Bukeyeneza" placeholderTextColor={C.textMuted} />
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Date of Birth</Text>
              <TextInput style={s.input} value={dob} onChangeText={setDob} placeholder="YYYY-MM-DD" placeholderTextColor={C.textMuted} keyboardType="numbers-and-punctuation" />
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Nationality</Text>
              <TextInput style={s.input} value={nationality} onChangeText={setNationality} placeholder="e.g. Burundian" placeholderTextColor={C.textMuted} />
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Physical Address</Text>
              <TextInput style={[s.input, { height: 80, textAlignVertical: "top", paddingTop: 12 }]} value={address} onChangeText={setAddress} placeholder="Street, City, Country" placeholderTextColor={C.textMuted} multiline />
            </View>
          </View>
        )}

        {/* Step 1: Document */}
        {step === 1 && (
          <View style={s.form}>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Document Type</Text>
              <View style={s.idTypeRow}>
                {ID_TYPES.map(t => (
                  <TouchableOpacity key={t.id} style={[s.idTypeBtn, idType === t.id && s.idTypeBtnActive]} onPress={() => setIdType(t.id)}>
                    <Text style={[s.idTypeBtnText, idType === t.id && { color: C.tint }]}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Document Number</Text>
              <TextInput style={s.input} value={idNumber} onChangeText={setIdNumber} placeholder="e.g. BI123456789" placeholderTextColor={C.textMuted} autoCapitalize="characters" />
            </View>
            <TouchableOpacity style={s.uploadBox}>
              <Ionicons name="cloud-upload-outline" size={32} color={C.tint} />
              <Text style={s.uploadTitle}>Upload Front Side</Text>
              <Text style={s.uploadSub}>Tap to select from gallery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.uploadBox, { borderColor: C.border }]}>
              <Ionicons name="cloud-upload-outline" size={32} color={C.textMuted} />
              <Text style={[s.uploadTitle, { color: C.textMuted }]}>Upload Back Side (optional)</Text>
              <Text style={s.uploadSub}>Some documents require both sides</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Step 2: Selfie */}
        {step === 2 && (
          <View style={s.form}>
            <View style={s.selfieBox}>
              <View style={s.selfieCircle}>
                <Ionicons name="camera-outline" size={48} color={C.tint} />
              </View>
              <Text style={s.selfieTitle}>Take a Selfie</Text>
              <Text style={s.selfieSub}>Hold your ID next to your face and take a clear photo in good lighting.</Text>
            </View>
            <TouchableOpacity style={s.uploadBox}>
              <Ionicons name="camera" size={32} color={C.tint} />
              <Text style={s.uploadTitle}>Take Selfie with ID</Text>
              <Text style={s.uploadSub}>Camera permission will be requested</Text>
            </TouchableOpacity>

            {/* Tips */}
            <View style={s.tipsBox}>
              <Text style={s.tipsTitle}>Tips for a good selfie:</Text>
              {[
                "Good lighting — avoid backlight",
                "Face visible and not covered",
                "ID clearly readable",
                "No sunglasses or hat",
              ].map((tip) => (
                <View key={tip} style={s.tipRow}>
                  <Ionicons name="checkmark-circle-outline" size={14} color="#22C55E" />
                  <Text style={s.tipText}>{tip}</Text>
                </View>
              ))}
            </View>

            {/* Summary */}
            <View style={s.summaryBox}>
              <Text style={s.summaryTitle}>Submitted Info:</Text>
              <Text style={s.summaryItem}>👤 {fullName}</Text>
              <Text style={s.summaryItem}>🎂 {dob}</Text>
              <Text style={s.summaryItem}>🌍 {nationality}</Text>
              <Text style={s.summaryItem}>🪪 {ID_TYPES.find(t => t.id === idType)?.label}: {idNumber}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom action */}
      <View style={s.bottom}>
        <TouchableOpacity
          style={[s.actionBtn, { opacity: canProceed() ? 1 : 0.4 }]}
          onPress={() => {
            if (!canProceed()) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (step < 2) { setStep(s2 => s2 + 1); }
            else { handleSubmit(); }
          }}
          disabled={!canProceed() || submitting}
          activeOpacity={0.85}
        >
          <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.actionGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            {submitting ? (
              <Text style={s.actionText}>Submitting...</Text>
            ) : step < 2 ? (
              <>
                <Text style={s.actionText}>Continue</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </>
            ) : (
              <>
                <Ionicons name="shield-checkmark-outline" size={18} color="#fff" />
                <Text style={s.actionText}>Submit Verification</Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container:       { flex: 1, backgroundColor: C.background },
  header:          { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:         { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  title:           { flex: 1, color: C.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  progress:        { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 20, paddingHorizontal: 40 },
  progressDot:     { width: 32, height: 32, borderRadius: 16, backgroundColor: C.surfaceElevated, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.border },
  progressDotActive: { borderColor: C.tint },
  progressDotDone: { backgroundColor: C.tint, borderColor: C.tint },
  progressNum:     { color: C.textMuted, fontSize: 12, fontWeight: "800" },
  progressLine:    { flex: 1, height: 2, backgroundColor: C.border, maxWidth: 60 },
  progressLineActive: { backgroundColor: C.tint },
  stepTitle:       { color: C.text, fontSize: 20, fontWeight: "800", textAlign: "center", paddingHorizontal: 20 },
  stepDesc:        { color: C.textMuted, fontSize: 13, textAlign: "center", paddingHorizontal: 30, marginTop: 4, marginBottom: 8 },
  scroll:          { padding: 16, paddingBottom: 20 },
  form:            { gap: 16 },
  field:           { gap: 6 },
  fieldLabel:      { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  input:           { backgroundColor: C.inputBackground, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16, paddingVertical: 14, color: C.text, fontSize: 15 },
  idTypeRow:       { flexDirection: "row", gap: 8 },
  idTypeBtn:       { flex: 1, alignItems: "center", backgroundColor: C.surfaceElevated, borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  idTypeBtnActive: { backgroundColor: C.tint + "22", borderColor: C.tint },
  idTypeBtnText:   { color: C.textSecondary, fontSize: 12, fontWeight: "700" },
  uploadBox:       { alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.surface, borderRadius: 16, borderWidth: 2, borderColor: C.tint + "44", borderStyle: "dashed", padding: 30 },
  uploadTitle:     { color: C.text, fontSize: 15, fontWeight: "700" },
  uploadSub:       { color: C.textMuted, fontSize: 12 },
  selfieBox:       { alignItems: "center", gap: 10, paddingVertical: 8 },
  selfieCircle:    { width: 100, height: 100, borderRadius: 50, backgroundColor: C.tint + "22", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.tint + "44" },
  selfieTitle:     { color: C.text, fontSize: 18, fontWeight: "800" },
  selfieSub:       { color: C.textSecondary, fontSize: 13, textAlign: "center" },
  tipsBox:         { backgroundColor: C.surface, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: C.border },
  tipsTitle:       { color: C.text, fontSize: 13, fontWeight: "700", marginBottom: 2 },
  tipRow:          { flexDirection: "row", alignItems: "center", gap: 8 },
  tipText:         { color: C.textSecondary, fontSize: 12 },
  summaryBox:      { backgroundColor: C.tint + "10", borderRadius: 14, padding: 14, gap: 6, borderWidth: 1, borderColor: C.tint + "33" },
  summaryTitle:    { color: C.tint, fontSize: 13, fontWeight: "700" },
  summaryItem:     { color: C.text, fontSize: 13 },
  bottom:          { padding: 16, borderTopWidth: 1, borderTopColor: C.border },
  actionBtn:       { borderRadius: 14, overflow: "hidden" },
  actionGrad:      { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  actionText:      { color: "#fff", fontSize: 16, fontWeight: "800" },
});
