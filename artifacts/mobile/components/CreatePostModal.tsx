import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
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
import type { User } from "@/contexts/AuthContext";

const C = Colors.dark;

interface CreatePostModalProps {
  visible: boolean;
  onClose: () => void;
  user: User;
  onPost: (text: string, imageUri?: string, mediaType?: "image" | "video") => Promise<void>;
}

function Avatar({ name, uri, size = 44 }: { name: string; uri?: string; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  const initials = name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.35 }]}>{initials}</Text>
    </View>
  );
}

function VideoPreviewPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={{ width: "100%", height: 240, borderRadius: 16 }}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export default function CreatePostModal({ visible, onClose, user, onPost }: CreatePostModalProps) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [mediaUri, setMediaUri] = useState<string | undefined>();
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [processing, setProcessing] = useState(false);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      setMediaUri(result.assets[0].uri);
      setMediaType("image");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const pickVideo = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      allowsEditing: true,
    });
    if (!result.canceled && result.assets[0]) {
      setMediaUri(result.assets[0].uri);
      setMediaType("video");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") return;
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.85 });
    if (!result.canceled && result.assets[0]) {
      setMediaUri(result.assets[0].uri);
      setMediaType("image");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const reset = () => {
    setText("");
    setMediaUri(undefined);
    setProcessing(false);
  };

  const submit = async () => {
    if (!text.trim() && !mediaUri) return;
    setProcessing(true);
    try {
      await onPost(text.trim(), mediaUri, mediaUri ? mediaType : undefined);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      reset();
      onClose();
    } catch {
      Alert.alert("Post not saved", "The post could not be saved. Check your connection and try again.");
    } finally {
      setProcessing(false);
    }
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const canPost = (text.trim().length > 0 || !!mediaUri) && !processing;
  const hashtags = text.match(/#\w+/g) ?? [];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.container, { paddingTop: Platform.OS === "web" ? 60 : 0 }]}>

          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={handleClose} style={styles.cancelWrap}>
              <Text style={styles.cancelBtn}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.title}>New Post</Text>
            <TouchableOpacity onPress={submit} disabled={!canPost} style={{ opacity: canPost ? 1 : 0.4 }}>
              <LinearGradient
                colors={["#4F8EF7", "#2563EB"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.postBtn}
              >
                <Text style={styles.postBtnText}>Share</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            <View style={styles.composerRow}>
              <Avatar name={user.name} uri={user.avatar} size={44} />
              <View style={styles.inputArea}>
                <Text style={styles.userName}>{user.name}</Text>
                {hashtags.length > 0 && (
                  <View style={styles.hashtagRow}>
                    {hashtags.slice(0, 5).map((tag) => (
                      <View key={tag} style={styles.hashtagChip}>
                        <Text style={styles.hashtagChipText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <TextInput
                  style={styles.input}
                  placeholder="What's on your mind?"
                  placeholderTextColor={C.textMuted}
                  value={text}
                  onChangeText={setText}
                  multiline
                  autoFocus
                  maxLength={2000}
                />
              </View>
            </View>

            {/* Media preview */}
            {mediaUri && mediaType === "image" && (
              <View style={styles.mediaPreviewWrap}>
                <Image source={{ uri: mediaUri }} style={styles.mediaPreview} resizeMode="cover" />
                <TouchableOpacity style={styles.removeMedia} onPress={() => setMediaUri(undefined)}>
                  <Ionicons name="close-circle" size={24} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
            {mediaUri && mediaType === "video" && (
              <View style={styles.mediaPreviewWrap}>
                <VideoPreviewPlayer uri={mediaUri} />
                <View style={styles.videoChip}>
                  <Ionicons name="videocam" size={12} color="#fff" />
                  <Text style={styles.videoChipText}>Video</Text>
                </View>
                <TouchableOpacity style={styles.removeMedia} onPress={() => setMediaUri(undefined)}>
                  <Ionicons name="close-circle" size={24} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>

          {/* Toolbar */}
          <View style={[styles.toolbar, { paddingBottom: insets.bottom + 8 }]}>
            <TouchableOpacity style={styles.toolBtn} onPress={pickImage}>
              <Ionicons name="image-outline" size={24} color={C.tint} />
              <Text style={styles.toolLabel}>Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={pickVideo}>
              <Ionicons name="videocam-outline" size={24} color="#A78BFA" />
              <Text style={[styles.toolLabel, { color: "#A78BFA" }]}>Video</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={takePhoto}>
              <Ionicons name="camera-outline" size={24} color={C.success} />
              <Text style={[styles.toolLabel, { color: C.success }]}>Camera</Text>
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
            <View style={[styles.charRing, text.length > 1800 ? styles.charRingWarn : {}]}>
              <Text style={[styles.charCount, text.length > 1900 ? { color: "#FF4444" } : {}]}>
                {2000 - text.length}
              </Text>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  cancelWrap: { width: 64 },
  cancelBtn: { color: C.textSecondary, fontSize: 16 },
  title: { flex: 1, color: C.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  postBtn: {
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#4F8EF7",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  postBtnText: { color: "#fff", fontSize: 15, fontWeight: "700", letterSpacing: 0.2 },
  progressContainer: {
    height: 34,
    backgroundColor: C.surface,
    overflow: "hidden",
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    justifyContent: "center",
  },
  progressFill: {
    position: "absolute",
    left: 0, top: 0, bottom: 0,
    backgroundColor: C.tint + "3A",
  },
  progressInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  progressLabel: { color: C.tint, fontSize: 12, fontWeight: "600" },
  body: { flex: 1 },
  bodyContent: { padding: 16, gap: 16 },
  composerRow: { flexDirection: "row", gap: 12 },
  avatarFallback: {
    backgroundColor: C.tint + "33",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: C.tint, fontWeight: "700" },
  inputArea: { flex: 1 },
  userName: { color: C.text, fontSize: 15, fontWeight: "700", marginBottom: 6 },
  hashtagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  hashtagChip: {
    backgroundColor: C.tint + "22",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: C.tint + "44",
  },
  hashtagChipText: { color: C.tint, fontSize: 12, fontWeight: "600" },
  input: { color: C.text, fontSize: 16, lineHeight: 24, minHeight: 80 },
  mediaPreviewWrap: {
    borderRadius: 16,
    overflow: "hidden",
    position: "relative",
  },
  mediaPreview: { width: "100%", height: 240, borderRadius: 16 },
  removeMedia: {
    position: "absolute",
    top: 10, right: 10,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 14,
  },
  videoChip: {
    position: "absolute",
    bottom: 10, left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  videoChipText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
    gap: 20,
    backgroundColor: C.surface,
  },
  toolBtn: { alignItems: "center", gap: 3 },
  toolLabel: { color: C.tint, fontSize: 10, fontWeight: "600" },
  charRing: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 2, borderColor: C.border,
    alignItems: "center", justifyContent: "center",
  },
  charRingWarn: { borderColor: "#F59E0B" },
  charCount: { color: C.textMuted, fontSize: 10, fontWeight: "700" },
});
