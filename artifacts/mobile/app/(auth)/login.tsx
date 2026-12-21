import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

const C = Colors.dark;

type Step = "main" | "disambiguate";

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { login } = useAuth();

  // Main step state
  const [mode, setMode] = useState<"email" | "phone">("email");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorKind, setErrorKind] = useState<"no_account" | "wrong_password" | "other" | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  // Disambiguation step state (when same display name matches multiple accounts)
  const [step, setStep] = useState<Step>("main");
  const [maskedEmails, setMaskedEmails] = useState<string[]>([]);
  const [disambigEmail, setDisambigEmail] = useState("");
  const [disambigPassword, setDisambigPassword] = useState("");
  const [showDisambigPass, setShowDisambigPass] = useState(false);
  const [disambigLoading, setDisambigLoading] = useState(false);
  const [disambigError, setDisambigError] = useState("");

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const clearError = () => { setErrorKind(null); setErrorMsg(""); };

  const handleLogin = async () => {
    if (!identifier.trim() || !password.trim()) {
      setErrorKind("other");
      setErrorMsg("Please fill in all fields.");
      return;
    }
    setLoading(true);
    clearError();
    try {
      await login(identifier.trim(), password);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)");
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const msg: string = e.message ?? "Login failed.";
      if (msg.startsWith("AMBIGUOUS:")) {
        const emails = msg.replace("AMBIGUOUS:", "").split("|");
        setMaskedEmails(emails);
        setStep("disambiguate");
      } else if (msg.includes("No account")) {
        setErrorKind("no_account");
        setErrorMsg(msg);
      } else if (msg.includes("Incorrect password")) {
        setErrorKind("wrong_password");
        setErrorMsg(msg);
      } else {
        setErrorKind("other");
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDisambiguate = async () => {
    if (!disambigEmail.trim() || !disambigPassword.trim()) {
      setDisambigError("Please enter your email and password.");
      return;
    }
    setDisambigLoading(true);
    setDisambigError("");
    try {
      await login(disambigEmail.trim(), disambigPassword);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)");
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setDisambigError(e.message ?? "Login failed.");
    } finally {
      setDisambigLoading(false);
    }
  };

  // ── Disambiguation step ──────────────────────────────────────────────────
  if (step === "disambiguate") {
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: C.background }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.container, { paddingTop: topPad + 20 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            style={styles.backRow}
            onPress={() => { setStep("main"); setDisambigError(""); }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Feather name="arrow-left" size={20} color={C.textMuted} />
            <Text style={styles.backRowText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.brand}>
            <View style={styles.logoCircle}>
              <Text style={styles.logoText}>M</Text>
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.disambigHeader}>
              <Feather name="users" size={22} color={C.tint} style={{ marginBottom: 8 }} />
              <Text style={styles.title}>Multiple accounts found</Text>
              <Text style={styles.disambigSub}>
                Several accounts share this name. We found these accounts:
              </Text>
              <View style={styles.maskedList}>
                {maskedEmails.map((m, i) => (
                  <View key={i} style={styles.maskedChip}>
                    <Feather name="mail" size={13} color={C.textMuted} />
                    <Text style={styles.maskedText}>{m}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.disambigHint}>
                Enter your exact email address and password to sign in.
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Your email address</Text>
              <View style={[styles.inputWrapper, disambigError && styles.inputWrapperError]}>
                <Feather name="mail" size={18} color={C.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="you@example.com"
                  placeholderTextColor={C.textMuted}
                  value={disambigEmail}
                  onChangeText={(v) => { setDisambigEmail(v); setDisambigError(""); }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Current password</Text>
              <View style={[styles.inputWrapper, disambigError && styles.inputWrapperError]}>
                <Feather name="lock" size={18} color={C.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="••••••••"
                  placeholderTextColor={C.textMuted}
                  value={disambigPassword}
                  onChangeText={(v) => { setDisambigPassword(v); setDisambigError(""); }}
                  secureTextEntry={!showDisambigPass}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  onPress={() => setShowDisambigPass(!showDisambigPass)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Feather name={showDisambigPass ? "eye-off" : "eye"} size={18} color={C.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            {disambigError ? <ErrorBox text={disambigError} /> : null}

            <TouchableOpacity
              style={styles.loginBtn}
              onPress={handleDisambiguate}
              disabled={disambigLoading}
              activeOpacity={0.85}
            >
              {disambigLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.loginBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotBtn}
              onPress={() => router.push("/(auth)/forgot-password")}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── Main login step ──────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: topPad + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>M</Text>
          </View>
          <Text style={styles.appName}>Mbgramme</Text>
          <Text style={styles.tagline}>Connect. Share. Discover.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Welcome back</Text>

          <View style={styles.modeToggle}>
            <TouchableOpacity
              style={[styles.modeBtn, mode === "email" && styles.modeBtnActive]}
              onPress={() => { setMode("email"); clearError(); setIdentifier(""); }}
            >
              <Feather name="at-sign" size={15} color={mode === "email" ? C.tint : C.textMuted} />
              <Text style={[styles.modeBtnText, mode === "email" && { color: C.tint }]}>
                Email / Username
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, mode === "phone" && styles.modeBtnActive]}
              onPress={() => { setMode("phone"); clearError(); setIdentifier(""); }}
            >
              <Feather name="phone" size={15} color={mode === "phone" ? C.tint : C.textMuted} />
              <Text style={[styles.modeBtnText, mode === "phone" && { color: C.tint }]}>
                Phone
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>
              {mode === "email" ? "Email, @username, or name" : "Phone number"}
            </Text>
            <View style={[
              styles.inputWrapper,
              errorKind === "no_account" && styles.inputWrapperError,
            ]}>
              <Feather
                name={mode === "email" ? "at-sign" : "phone"}
                size={18}
                color={errorKind === "no_account" ? "#ff4d4f" : C.textMuted}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                placeholder={
                  mode === "email"
                    ? "you@example.com or @username"
                    : "+1 (555) 000-0000"
                }
                placeholderTextColor={C.textMuted}
                value={identifier}
                onChangeText={(v) => { setIdentifier(v); clearError(); }}
                keyboardType={mode === "email" ? "email-address" : "phone-pad"}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={[
              styles.inputWrapper,
              errorKind === "wrong_password" && styles.inputWrapperError,
            ]}>
              <Feather
                name="lock"
                size={18}
                color={errorKind === "wrong_password" ? "#ff4d4f" : C.textMuted}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor={C.textMuted}
                value={password}
                onChangeText={(v) => { setPassword(v); clearError(); }}
                secureTextEntry={!showPass}
                autoCapitalize="none"
              />
              <TouchableOpacity
                onPress={() => setShowPass(!showPass)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather
                  name={showPass ? "eye-off" : "eye"}
                  size={18}
                  color={C.textMuted}
                />
              </TouchableOpacity>
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Feather
                name={
                  errorKind === "wrong_password" ? "lock" :
                  errorKind === "no_account" ? "user-x" : "alert-circle"
                }
                size={15}
                color="#ff4d4f"
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.errorText}>{errorMsg}</Text>
                {errorKind === "wrong_password" && (
                  <TouchableOpacity onPress={() => router.push("/(auth)/forgot-password")}>
                    <Text style={styles.errorLink}>Reset password →</Text>
                  </TouchableOpacity>
                )}
                {errorKind === "no_account" && (
                  <TouchableOpacity onPress={() => router.push("/(auth)/signup")}>
                    <Text style={styles.errorLink}>Create an account →</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.loginBtn}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.loginBtnText}>Sign In</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.forgotBtn}
            onPress={() => router.push("/(auth)/forgot-password")}
          >
            <Text style={styles.forgotText}>Forgot password?</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Don't have an account? </Text>
          <TouchableOpacity onPress={() => router.push("/(auth)/signup")}>
            <Text style={styles.footerLink}>Sign up</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <View style={styles.errorBox}>
      <Feather name="alert-circle" size={15} color="#ff4d4f" style={{ marginRight: 8 }} />
      <Text style={[styles.errorText, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: C.background,
    padding: 20,
    alignItems: "center",
    paddingBottom: 40,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginBottom: 20,
  },
  backRowText: {
    color: C.textMuted,
    fontSize: 15,
  },
  brand: {
    alignItems: "center",
    marginBottom: 36,
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.tint,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    shadowColor: C.tint,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
  },
  logoText: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "800",
  },
  appName: {
    color: C.text,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  tagline: {
    color: C.textMuted,
    fontSize: 14,
    marginTop: 4,
  },
  card: {
    width: "100%",
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: C.border,
  },
  disambigHeader: {
    alignItems: "center",
    marginBottom: 20,
  },
  title: {
    color: C.text,
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  disambigSub: {
    color: C.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 12,
  },
  maskedList: {
    gap: 6,
    width: "100%",
    marginBottom: 14,
  },
  maskedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.surfaceElevated,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  maskedText: {
    color: C.textSecondary,
    fontSize: 13,
  },
  disambigHint: {
    color: C.textMuted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
    paddingHorizontal: 8,
  },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: C.surfaceElevated,
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 9,
    gap: 6,
  },
  modeBtnActive: {
    backgroundColor: C.tint + "22",
    borderWidth: 1,
    borderColor: C.tint + "55",
  },
  modeBtnText: {
    color: C.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    color: C.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.inputBackground,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
    height: 52,
  },
  inputWrapperError: {
    borderColor: "#ff4d4f",
    backgroundColor: "#ff4d4f08",
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: C.text,
    fontSize: 15,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#ff4d4f18",
    borderWidth: 1,
    borderColor: "#ff4d4f44",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 14,
  },
  errorText: {
    color: "#ff4d4f",
    fontSize: 13,
    lineHeight: 18,
  },
  errorLink: {
    color: "#ff4d4f",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
    textDecorationLine: "underline",
  },
  loginBtn: {
    backgroundColor: C.tint,
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
    shadowColor: C.tint,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  loginBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  forgotBtn: {
    alignItems: "center",
    marginTop: 14,
  },
  forgotText: {
    color: C.tint,
    fontSize: 14,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 28,
  },
  footerText: {
    color: C.textSecondary,
    fontSize: 15,
  },
  footerLink: {
    color: C.tint,
    fontSize: 15,
    fontWeight: "700",
  },
});
