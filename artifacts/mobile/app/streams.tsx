import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";

const C = Colors.dark;

export default function NativeLiveNotice() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { paddingTop: insets.top + 24 }]}>
      <Text style={styles.eyebrow}>MBGRAMME LIVE</Text>
      <Text style={styles.title}>Live video needs a native build</Text>
      <Text style={styles.body}>
        This Expo Go version cannot publish or watch LiveKit video in the native app. The in-app live experience is available in the mobile browser; native support needs a custom development build.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.background, paddingHorizontal: 24, justifyContent: "center" },
  eyebrow: { color: "#F87171", fontSize: 11, fontWeight: "800", letterSpacing: 2, marginBottom: 12 },
  title: { color: C.text, fontSize: 24, lineHeight: 31, fontWeight: "800" },
  body: { color: C.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 12 },
});
