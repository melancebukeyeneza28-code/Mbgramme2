import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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

const C = Colors.dark;

function friendlyError(raw: string): { message: string; field?: "email" | "username" } {
  if (raw === "EMAIL_TAKEN")
    return { message: "This email address is already registered. Try signing in instead.", field: "email" };
  if (raw === "USERNAME_TAKEN")
    return { message: "This username is already taken. Please choose a different one.", field: "username" };
  return { message: raw };
}

export default function SignupScreen() {
  const insets = useSafeAreaInsets();
  const { signup } = useAuth();
  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
  });
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [errorField, setErrorField] = useState<"email" | "username" | null>(null);

  const update = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field === errorField as string) {
      setErrorMsg("");
      setErrorField(null);
    }
  };

  const handleSignup = async () => {
    if (!form.name.trim() || !form.username.trim() || !form.email.trim() || !form.password.trim()) {
      setErrorMsg("Please fill in all required fields.");
      setErrorField(null);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setErrorMsg("Please enter a valid email address.");
      setErrorField("email");
      return;
    }
    if (form.password.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      setErrorField(null);
      return;
    }
    setLoading(true);
    setErrorMsg("");
    setErrorField(null);
    try {
      await signup({
        name: form.name.trim(),
        username: form.username.trim().toLowerCase().replace(/\s/g, ""),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || undefined,
        password: form.password,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)");
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const parsed = friendlyError(e.message ?? "Signup failed.");
      setErrorMsg(parsed.message);
      setErrorField(parsed.field ?? null);
    } finally {
      setLoading(false);
    }
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: topPad + 10 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={22} color={C.text} />
        </TouchableOpacity>

        <View style={styles.brand}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>M</Text>
          </View>
          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>Join millions on Mbgramme</Text>
        </View>

        <View style={styles.card}>
          <Field
            label="Full Name *"
            icon="user"
            placeholder="Your full name"
            value={form.name}
            onChangeText={(v) => update("name", v)}
            autoCapitalize="words"
          />
          <Field
            label="Username *"
            icon="at-sign"
            placeholder="yourhandle"
            value={form.username}
            onChangeText={(v) => update("username", v)}
            autoCapitalize="none"
            autoCorrect={false}
            hasError={errorField === "username"}
          />
          <Field
            label="Email address *"
            icon="mail"
            placeholder="you@example.com"
            value={form.email}
            onChangeText={(v) => update("email", v)}
            keyboardType="email-address"
            autoCapitalize="none"
            hasError={errorField === "email"}
          />
          <Field
            label="Phone number (optional)"
            icon="phone"
            placeholder="+1 (555) 000-0000"
            value={form.phone}
            onChangeText={(v) => update("phone", v)}
            keyboardType="phone-pad"
          />

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password *</Text>
            <View style={styles.inputWrapper}>
              <Feather name="lock" size={18} color={C.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Min. 6 characters"
                placeholderTextColor={C.textMuted}
                value={form.password}
                onChangeText={(v) => update("password", v)}
                secureTextEntry={!showPass}
                autoCapitalize="none"
              />
              <TouchableOpacity
                onPress={() => setShowPass(!showPass)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather name={showPass ? "eye-off" : "eye"} size={18} color={C.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Feather
                name={errorField === "email" ? "mail" : errorField === "username" ? "at-sign" : "alert-circle"}
                size={15}
                color="#ff4d4f"
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.errorText}>{errorMsg}</Text>
                {errorField === "email" && (
                  <TouchableOpacity onPress={() => router.replace("/(auth)/login")}>
                    <Text style={styles.errorLink}>Sign in instead →</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.signupBtn}
            onPress={handleSignup}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.signupBtnText}>Create Account</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.terms}>
            By signing up, you agree to our{" "}
            <Text style={{ color: C.tint }}>Terms of Service</Text> and{" "}
            <Text style={{ color: C.tint }}>Privacy Policy</Text>.
          </Text>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.footerLink}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  icon,
  placeholder,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  autoCorrect,
  hasError,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  placeholder: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: any;
  autoCapitalize?: any;
  autoCorrect?: boolean;
  hasError?: boolean;
}) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputWrapper, hasError && styles.inputWrapperError]}>
        <Feather
          name={icon}
          size={18}
          color={hasError ? "#ff4d4f" : C.textMuted}
          style={styles.inputIcon}
        />
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={C.textMuted}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: C.background,
    padding: 20,
    paddingBottom: 40,
  },
  backBtn: {
    marginBottom: 16,
    width: 40,
  },
  brand: {
    alignItems: "center",
    marginBottom: 28,
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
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
    fontSize: 28,
    fontWeight: "800",
  },
  title: {
    color: C.text,
    fontSize: 24,
    fontWeight: "800",
  },
  subtitle: {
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
  inputGroup: {
    marginBottom: 14,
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
  signupBtn: {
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
  signupBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  terms: {
    color: C.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 14,
    lineHeight: 18,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 24,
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
