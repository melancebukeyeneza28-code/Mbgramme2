import { Feather } from "@expo/vector-icons";
import { useConfirmPasswordReset } from "@workspace/api-client-react/generated/api";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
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

const C = Colors.dark;

export default function ResetPasswordScreen() {
  const insets = useSafeAreaInsets();
  const resetConfirmation = useConfirmPasswordReset();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token : "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!token) {
      setError("This reset link is missing its token.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await resetConfirmation.mutateAsync({ data: { token, newPassword: password } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDone(true);
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(e.message ?? "This reset link is invalid or has expired.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: (Platform.OS === "web" ? 67 : insets.top) + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.iconCircle}>
          <Feather name={done ? "check" : "lock"} size={32} color={C.tint} />
        </View>
        <Text style={styles.heading}>{done ? "Password updated" : "Set a new password"}</Text>
        <Text style={styles.sub}>
          {done ? "Your password has been changed. You can now sign in." : "Choose a new password for your Mbgramme account."}
        </Text>

        {!done && (
          <View style={styles.card}>
            <Text style={styles.label}>New password</Text>
            <View style={styles.inputWrapper}>
              <Feather name="lock" size={18} color={C.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={(value) => { setPassword(value); setError(""); }}
                placeholder="At least 6 characters"
                placeholderTextColor={C.textMuted}
                secureTextEntry
                autoCapitalize="none"
              />
            </View>
            <Text style={[styles.label, { marginTop: 16 }]}>Confirm new password</Text>
            <View style={styles.inputWrapper}>
              <Feather name="check-circle" size={18} color={C.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={confirmation}
                onChangeText={(value) => { setConfirmation(value); setError(""); }}
                placeholder="Repeat your password"
                placeholderTextColor={C.textMuted}
                secureTextEntry
                autoCapitalize="none"
              />
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TouchableOpacity style={styles.btn} onPress={submit} disabled={loading} activeOpacity={0.85}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Save new password</Text>}
            </TouchableOpacity>
          </View>
        )}

        {done && (
          <TouchableOpacity style={styles.btn} onPress={() => router.replace("/(auth)/login")} activeOpacity={0.85}>
            <Text style={styles.btnText}>Back to Sign In</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: C.background,
    padding: 20,
    paddingBottom: 60,
    alignItems: "center",
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: C.tint + "18",
    borderWidth: 1,
    borderColor: C.tint + "40",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  heading: {
    color: C.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 8,
  },
  sub: {
    color: C.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginBottom: 28,
    maxWidth: 420,
  },
  card: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: C.border,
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
  inputIcon: { marginRight: 10 },
  input: { flex: 1, color: C.text, fontSize: 15 },
  error: { color: "#ff4d4f", fontSize: 13, lineHeight: 18, marginTop: 14 },
  btn: {
    width: "100%",
    backgroundColor: C.tint,
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
  },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});