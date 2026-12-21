import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Colors from "@/constants/colors";
import {
  useCall,
  VIDEO_FILTER_CSS,
  type VideoFilter,
  type VoiceFilter,
} from "@/contexts/CallContext";

const C = Colors.dark;

/* ─── Video filter presets ─────────────────────────────────────────────── */
const VIDEO_FILTER_LABELS: { id: VideoFilter; label: string; emoji: string }[] = [
  { id: "none",   label: "Normal",   emoji: "🎥" },
  { id: "smooth", label: "Smooth",   emoji: "✨" },
  { id: "vivid",  label: "Vivid",    emoji: "🌈" },
  { id: "warm",   label: "Warm",     emoji: "🌅" },
  { id: "cool",   label: "Cool",     emoji: "❄️" },
  { id: "bw",     label: "B&W",      emoji: "⚫" },
];

const VOICE_FILTER_LABELS: { id: VoiceFilter; label: string; emoji: string }[] = [
  { id: "none",   label: "Normal",  emoji: "🎤" },
  { id: "deep",   label: "Deep",    emoji: "🎸" },
  { id: "bright", label: "Bright",  emoji: "🎵" },
  { id: "echo",   label: "Echo",    emoji: "🌊" },
];

const BACKGROUND_LABELS = [
  { id: "none",  label: "None",    emoji: "❌", css: "none" },
  { id: "blur",  label: "Blur BG", emoji: "🌫️", css: "blur(6px) brightness(0.88)" },
  { id: "dark",  label: "Cinematic",emoji:"🎬", css: "brightness(0.55) contrast(1.2)" },
  { id: "soft",  label: "Soft",    emoji: "🌸", css: "brightness(1.08) saturate(0.75) blur(1px)" },
];

/* ─── useMediaElement — reliable stream → DOM element wiring ──────────── */
function useMediaElement(stream: MediaStream | null) {
  const elRef = useRef<HTMLMediaElement | null>(null);

  const assign = useCallback((el: HTMLMediaElement | null) => {
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream ?? null;
    if (stream) el.play().catch(() => {});
  }, [stream]);

  useEffect(() => { assign(elRef.current); }, [assign]);

  const callbackRef = useCallback((el: HTMLMediaElement | null) => {
    elRef.current = el;
    assign(el);
  }, [assign]);

  return callbackRef;
}

/* ─── LocalVideo ────────────────────────────────────────────────────────── */
function LocalVideo({ stream, cssFilter, style }: {
  stream: MediaStream | null;
  cssFilter?: string;
  style?: object;
}) {
  const ref = useMediaElement(stream);
  if (Platform.OS !== "web") return null;
  return React.createElement("video", {
    ref,
    autoPlay: true,
    playsInline: true,
    muted: true,
    style: {
      display: "block", width: "100%", height: "100%",
      objectFit: "cover",
      filter: cssFilter || "none",
      ...style,
    },
  });
}

/* ─── RemoteVideo ───────────────────────────────────────────────────────── */
// Video is MUTED — audio is handled separately by RemoteAudio below.
function RemoteVideo({ stream }: { stream: MediaStream | null }) {
  const ref = useMediaElement(stream);
  if (Platform.OS !== "web") return null;
  return React.createElement("video", {
    ref,
    autoPlay: true,
    playsInline: true,
    muted: true, // audio comes from the dedicated <audio> element
    style: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
  });
}

/* ─── RemoteAudio ────────────────────────────────────────────────────────
   Plays the AUDIO tracks from the remote stream for BOTH audio and video calls.
   Always rendered (outside the conditional blocks) so it is in the DOM before
   the remote stream arrives — which keeps the play() call within the autoplay
   policy grant that the user's "Accept" tap opened.
────────────────────────────────────────────────────────────────────────── */
function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const { attachRemoteElement } = useCall();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Wire the stream to the audio element every time either changes.
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (Platform.OS !== "web") return;
    // Build an audio-only stream so the element only plays audio tracks.
    const audioStream = stream
      ? new MediaStream(stream.getAudioTracks())
      : null;
    if (el.srcObject !== audioStream) {
      el.srcObject = audioStream;
    }
    if (audioStream && audioStream.getAudioTracks().length > 0) {
      // Force muted = false programmatically (React prop alone is unreliable).
      el.muted = false;
      el.play().catch(() => {});
    }
  }, [stream]);

  const callbackRef = useCallback((el: HTMLAudioElement | null) => {
    audioRef.current = el;
    attachRemoteElement(el as HTMLMediaElement | null);
    if (!el || Platform.OS !== "web") return;
    el.muted = false;
    el.volume = 1;
    if (stream) {
      const audioStream = new MediaStream(stream.getAudioTracks());
      el.srcObject = audioStream;
      el.play().catch(() => {});
    }
  }, [attachRemoteElement, stream]);

  if (Platform.OS !== "web") return null;
  return React.createElement("audio", {
    ref: callbackRef,
    autoPlay: true,
    playsInline: true,
    muted: false,
    style: { display: "none", position: "absolute" },
  });
}

/* ─── Call timer ────────────────────────────────────────────────────────── */
function useCallTimer(startedAt: number | null) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!startedAt) { setElapsed(0); return; }
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  const m = Math.floor(elapsed / 60).toString().padStart(2, "0");
  const s = (elapsed % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

/* ─── EffectsPanel ──────────────────────────────────────────────────────── */
type PanelTab = "effects" | "backgrounds" | "colorfilters" | "voice" | null;

function EffectsPanel({
  tab, videoFilter, voiceFilter, bgFilter, onVideoFilter, onVoiceFilter, onBgFilter,
}: {
  tab: PanelTab;
  videoFilter: VideoFilter;
  voiceFilter: VoiceFilter;
  bgFilter: string;
  onVideoFilter: (f: VideoFilter) => void;
  onVoiceFilter: (f: VoiceFilter) => void;
  onBgFilter: (css: string) => void;
}) {
  if (!tab) return null;

  return (
    <View style={panelStyles.panel}>
      {tab === "effects" && (
        <>
          <Text style={panelStyles.panelTitle}>✨ Face Beautifier</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={panelStyles.row}>
            {VIDEO_FILTER_LABELS.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[panelStyles.chip, videoFilter === f.id && panelStyles.chipActive]}
                onPress={() => onVideoFilter(f.id)}
                activeOpacity={0.8}
              >
                <Text style={panelStyles.chipEmoji}>{f.emoji}</Text>
                <Text style={[panelStyles.chipLabel, videoFilter === f.id && panelStyles.chipLabelActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      {tab === "backgrounds" && (
        <>
          <Text style={panelStyles.panelTitle}>🖼️ Background Style</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={panelStyles.row}>
            {BACKGROUND_LABELS.map(b => (
              <TouchableOpacity
                key={b.id}
                style={[panelStyles.chip, bgFilter === b.css && panelStyles.chipActive]}
                onPress={() => onBgFilter(b.css)}
                activeOpacity={0.8}
              >
                <Text style={panelStyles.chipEmoji}>{b.emoji}</Text>
                <Text style={[panelStyles.chipLabel, bgFilter === b.css && panelStyles.chipLabelActive]}>
                  {b.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      {tab === "colorfilters" && (
        <>
          <Text style={panelStyles.panelTitle}>🎨 Color Filter</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={panelStyles.row}>
            {VIDEO_FILTER_LABELS.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[panelStyles.chip, videoFilter === f.id && panelStyles.chipActive]}
                onPress={() => onVideoFilter(f.id)}
                activeOpacity={0.8}
              >
                <Text style={panelStyles.chipEmoji}>{f.emoji}</Text>
                <Text style={[panelStyles.chipLabel, videoFilter === f.id && panelStyles.chipLabelActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      {tab === "voice" && (
        <>
          <Text style={panelStyles.panelTitle}>🎙️ Voice Filter</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={panelStyles.row}>
            {VOICE_FILTER_LABELS.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[panelStyles.chip, voiceFilter === f.id && panelStyles.chipActive]}
                onPress={() => onVoiceFilter(f.id)}
                activeOpacity={0.8}
              >
                <Text style={panelStyles.chipEmoji}>{f.emoji}</Text>
                <Text style={[panelStyles.chipLabel, voiceFilter === f.id && panelStyles.chipLabelActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN OVERLAY
═══════════════════════════════════════════════════════════════════════════ */
export function IncomingCallOverlay() {
  const {
    status, peer, kind, startedAt,
    localStream, remoteStream,
    isCameraOn, isMuted, isMinimized,
    videoFilter, voiceFilter,
    acceptCall, rejectCall, endCall,
    toggleCamera, toggleMute, flipCamera, shareScreen,
    setVideoFilter, setVoiceFilter, setMinimized,
  } = useCall();

  const [activePanel, setActivePanel] = useState<PanelTab>(null);
  const [bgFilter, setBgFilter] = useState("none");
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const timer = useCallTimer(startedAt);

  // Compute combined CSS filter: videoFilter + bgFilter
  const localCssFilter = [
    VIDEO_FILTER_CSS[videoFilter] !== "none" ? VIDEO_FILTER_CSS[videoFilter] : "",
    bgFilter !== "none" ? bgFilter : "",
  ].filter(Boolean).join(" ") || "none";

  useEffect(() => {
    if (status === "incoming" || status === "outgoing") {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true, easing: Easing.out(Easing.quad) }),
          Animated.timing(pulseAnim, { toValue: 0, duration: 900, useNativeDriver: true, easing: Easing.in(Easing.quad) }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(0);
    }
  }, [status, pulseAnim]);

  // Close panel when call ends
  useEffect(() => {
    if (status === "idle") setActivePanel(null);
  }, [status]);

  if (status === "idle") return null;
  if (isMinimized) return null; // Chat screen shows the PIP instead

  const peerName   = peer?.name ?? "Unknown";
  const initial    = peerName.charAt(0).toUpperCase();
  const isVideo    = kind === "video";
  const inCall     = status === "in-call";
  const ringScale  = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] });
  const ringOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  const togglePanel = (tab: PanelTab) =>
    setActivePanel(prev => prev === tab ? null : tab);

  /* ── Messenger-style VIDEO call (outgoing or in-call) ────────────────── */
  if (isVideo && (status === "outgoing" || inCall)) {
    return (
      <Modal transparent={false} animationType="fade" visible statusBarTranslucent>
        {/* Always render RemoteAudio for video calls — video element is muted */}
        <RemoteAudio stream={remoteStream} />
        <View style={s.root}>
          {/* ── Background fill: local cam (outgoing) or remote (in-call) ── */}
          <View style={StyleSheet.absoluteFillObject}>
            {inCall && remoteStream ? (
              <RemoteVideo stream={remoteStream} />
            ) : (
              <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "#000" }]}>
                {localStream ? (
                  <LocalVideo stream={localStream} cssFilter={localCssFilter} />
                ) : (
                  <View style={[StyleSheet.absoluteFillObject, s.camPlaceholder]}>
                    <Ionicons name="videocam-outline" size={48} color="rgba(255,255,255,0.25)" />
                    <Text style={s.camWaitText}>Opening camera…</Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* ── Top nav bar ─────────────────────────────────────────────── */}
          <LinearGradient colors={["rgba(0,0,0,0.72)", "transparent"]} style={s.topBar} pointerEvents="box-none">
            <TouchableOpacity style={s.navBtn} onPress={() => setMinimized(true)} activeOpacity={0.8}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <View style={s.peerInfo}>
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.peerAvatar}>
                <Text style={s.peerAvatarText}>{initial}</Text>
              </LinearGradient>
              <View>
                <Text style={s.peerName} numberOfLines={1}>{peerName}</Text>
                <Text style={s.peerStatus}>
                  {inCall ? timer : "Calling…"}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {/* Voice filter quick-access during call */}
              {inCall && (
                <TouchableOpacity style={s.navBtn} onPress={() => togglePanel("voice")} activeOpacity={0.8}>
                  <Ionicons name="mic" size={20} color={activePanel === "voice" ? C.tint : "#fff"} />
                </TouchableOpacity>
              )}
              <View style={{ width: 36 }} />
            </View>
          </LinearGradient>

          {/* ── Local PIP (top-right, only during in-call) ──────────────── */}
          {inCall && (
            <View style={s.localPip}>
              {localStream ? (
                <LocalVideo stream={localStream} cssFilter={localCssFilter} style={{ borderRadius: 12 }} />
              ) : (
                <View style={[StyleSheet.absoluteFill, s.pipPlaceholder]}>
                  <Ionicons name="videocam-off" size={16} color="rgba(255,255,255,0.3)" />
                </View>
              )}
            </View>
          )}

          {/* ── Outgoing pulsing avatar overlay ─────────────────────────── */}
          {!inCall && (
            <View style={s.outgoingOverlay} pointerEvents="none">
              <Animated.View style={[s.pulseRingLg, { transform: [{ scale: ringScale }], opacity: ringOpacity }]} />
              <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.outgoingAvatar}>
                <Text style={s.outgoingAvatarText}>{initial}</Text>
              </LinearGradient>
            </View>
          )}

          {/* ── Effects Panel (slides up from bottom toolbar) ───────────── */}
          <EffectsPanel
            tab={activePanel}
            videoFilter={videoFilter}
            voiceFilter={voiceFilter}
            bgFilter={bgFilter}
            onVideoFilter={setVideoFilter}
            onVoiceFilter={setVoiceFilter}
            onBgFilter={(css) => { setBgFilter(css); setActivePanel(null); }}
          />

          {/* ── Bottom toolbar ───────────────────────────────────────────── */}
          <LinearGradient colors={["transparent", "rgba(0,0,0,0.85)"]} style={s.bottomBar} pointerEvents="box-none">
            {/* Effects row */}
            <View style={s.effectsRow} pointerEvents="box-none">
              {[
                { id: "effects" as PanelTab,      icon: "😊", label: "Effects"        },
                { id: "backgrounds" as PanelTab,  icon: "🖼️", label: "Backgrounds"    },
                { id: "colorfilters" as PanelTab, icon: "🎨", label: "Color filters"  },
              ].map(item => (
                <TouchableOpacity
                  key={item.id}
                  style={[s.effectsTab, activePanel === item.id && s.effectsTabActive]}
                  onPress={() => togglePanel(item.id)}
                  activeOpacity={0.8}
                >
                  <Text style={s.effectsTabIcon}>{item.icon}</Text>
                  <Text style={[s.effectsTabLabel, activePanel === item.id && { color: "#fff" }]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Main controls row */}
            <View style={s.controlsRow} pointerEvents="box-none">
              <ControlBtn
                icon={isCameraOn ? "videocam" : "videocam-off"}
                label="Camera"
                onPress={toggleCamera}
                active={isCameraOn}
              />
              <ControlBtn
                icon={isMuted ? "mic-off" : "mic"}
                label={isMuted ? "Unmute" : "Mute"}
                onPress={toggleMute}
                active={!isMuted}
              />
              <ControlBtn
                icon="share-social"
                label="Share"
                onPress={shareScreen}
                active
              />
              <ControlBtn
                icon="camera-reverse"
                label="Flip"
                onPress={flipCamera}
                active
              />
              <ControlBtn
                icon="call"
                label="End"
                onPress={endCall}
                isEnd
                iconRotate="135deg"
              />
            </View>
          </LinearGradient>
        </View>
      </Modal>
    );
  }

  /* ── IN-CALL AUDIO ────────────────────────────────────────────────────── */
  if (inCall && !isVideo) {
    return (
      <Modal transparent animationType="fade" visible statusBarTranslucent>
        <View style={s.backdrop}>
          <LinearGradient colors={["#0A0E1A", "#1A1235"]} style={StyleSheet.absoluteFill} />

          <TouchableOpacity style={s.minimizeAudio} onPress={() => setMinimized(true)} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="rgba(255,255,255,0.6)" />
          </TouchableOpacity>

          <View style={s.audioContent}>
            <Text style={s.audioTitle}>Audio Call</Text>
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.audioAvatar}>
              <Text style={s.audioAvatarText}>{initial}</Text>
            </LinearGradient>
            <Text style={s.audioName} numberOfLines={1}>{peerName}</Text>
            <Text style={s.audioTimer}>{timer}</Text>
          </View>

          {/* Voice filter panel for audio calls */}
          <EffectsPanel
            tab={activePanel}
            videoFilter={videoFilter}
            voiceFilter={voiceFilter}
            bgFilter={bgFilter}
            onVideoFilter={setVideoFilter}
            onVoiceFilter={setVoiceFilter}
            onBgFilter={setBgFilter}
          />

          <View style={s.audioControls}>
            <TouchableOpacity
              style={[s.audioTab, activePanel === "voice" && s.audioTabActive]}
              onPress={() => togglePanel("voice")}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 16 }}>🎙️</Text>
              <Text style={s.audioTabLabel}>Voice filter</Text>
            </TouchableOpacity>
          </View>

          <View style={s.controlsRow} pointerEvents="box-none">
            <ControlBtn icon={isMuted ? "mic-off" : "mic"} label={isMuted ? "Unmute" : "Mute"} onPress={toggleMute} active={!isMuted} />
            <ControlBtn icon="call" label="End" onPress={endCall} isEnd iconRotate="135deg" />
          </View>

          <RemoteAudio stream={remoteStream} />
        </View>
      </Modal>
    );
  }

  /* ── INCOMING / OUTGOING AUDIO / ENDED ───────────────────────────────── */
  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent>
      <View style={s.backdrop}>
        <LinearGradient colors={["#0A0E1A", "#1A1235"]} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />

        <View style={s.ringContent}>
          <Text style={s.ringSubtitle}>
            {status === "incoming" ? `Incoming ${kind} call`
             : status === "outgoing" ? "Calling…"
             : "Call ended"}
          </Text>
          <Text style={s.ringName} numberOfLines={1}>{peerName}</Text>

          <View style={s.ringAvatarWrap}>
            {(status === "incoming" || status === "outgoing") && (
              <Animated.View style={[s.pulseRing, { transform: [{ scale: ringScale }], opacity: ringOpacity }]} />
            )}
            <LinearGradient colors={[C.tint, C.tintSecondary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.ringAvatar}>
              <Text style={s.ringAvatarText}>{initial}</Text>
            </LinearGradient>
          </View>

          {status === "ended" && <Text style={s.note}>Call ended</Text>}
          {Platform.OS !== "web" && status !== "ended" && (
            <Text style={s.note}>Calling works in the web browser.</Text>
          )}

          <View style={s.ringActions}>
            {status === "incoming" ? (
              <>
                <View style={s.ringActionCol}>
                  <TouchableOpacity style={[s.bigBtn, s.declineBtn]} onPress={rejectCall} activeOpacity={0.85}>
                    <Ionicons name="close" size={30} color="#fff" />
                  </TouchableOpacity>
                  <Text style={s.bigBtnLabel}>Decline</Text>
                </View>
                <View style={s.ringActionCol}>
                  <TouchableOpacity style={[s.bigBtn, s.acceptBtn]} onPress={acceptCall} activeOpacity={0.85}>
                    <Ionicons name={kind === "video" ? "videocam" : "call"} size={28} color="#fff" />
                  </TouchableOpacity>
                  <Text style={s.bigBtnLabel}>Accept</Text>
                </View>
              </>
            ) : (
              <View style={s.ringActionCol}>
                <TouchableOpacity style={[s.bigBtn, s.declineBtn]} onPress={endCall} activeOpacity={0.85}>
                  <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
                </TouchableOpacity>
                <Text style={s.bigBtnLabel}>Cancel</Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ─── ControlBtn helper ─────────────────────────────────────────────────── */
function ControlBtn({
  icon, label, onPress, active = true, isEnd = false, iconRotate,
}: {
  icon: string; label: string; onPress: () => void;
  active?: boolean; isEnd?: boolean; iconRotate?: string;
}) {
  return (
    <View style={s.ctrlCol}>
      <TouchableOpacity
        style={[s.ctrlBtn, isEnd ? s.ctrlBtnEnd : active ? s.ctrlBtnActive : s.ctrlBtnOff]}
        onPress={onPress}
        activeOpacity={0.82}
      >
        <Ionicons
          name={icon as any}
          size={24}
          color="#fff"
          style={iconRotate ? { transform: [{ rotate: iconRotate }] } : undefined}
        />
      </TouchableOpacity>
      <Text style={s.ctrlLabel}>{label}</Text>
    </View>
  );
}

/* ─── Panel styles ──────────────────────────────────────────────────────── */
const panelStyles = StyleSheet.create({
  panel: {
    backgroundColor: "rgba(10,14,26,0.92)",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  panelTitle: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: "700", letterSpacing: 0.8, marginBottom: 12, textTransform: "uppercase" },
  row: { flexDirection: "row", gap: 10, paddingBottom: 4 },
  chip: {
    alignItems: "center", paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 22, backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", gap: 4,
  },
  chipActive: { backgroundColor: C.tint + "33", borderColor: C.tint },
  chipEmoji:  { fontSize: 22 },
  chipLabel:  { color: "rgba(255,255,255,0.6)", fontSize: 11, fontWeight: "600" },
  chipLabelActive: { color: C.tint },
});

/* ─── Main styles ───────────────────────────────────────────────────────── */
const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: "#000" },
  camPlaceholder: { alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#0a0a14" },
  camWaitText:    { color: "rgba(255,255,255,0.45)", fontSize: 13 },
  /* top bar */
  topBar: {
    position: "absolute", top: 0, left: 0, right: 0,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingTop: 44, paddingHorizontal: 14, paddingBottom: 24, gap: 10,
  },
  navBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  peerInfo: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, justifyContent: "center" },
  peerAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  peerAvatarText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  peerName:   { color: "#fff", fontSize: 15, fontWeight: "700" },
  peerStatus: { color: "rgba(255,255,255,0.65)", fontSize: 12 },
  /* local PIP */
  localPip: {
    position: "absolute", top: 110, right: 14,
    width: 94, height: 130, borderRadius: 14, overflow: "hidden",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "#111",
  },
  pipPlaceholder: { alignItems: "center", justifyContent: "center", backgroundColor: "#1a1a2e", borderRadius: 12 },
  /* outgoing ring overlay */
  outgoingOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 160, alignItems: "center", justifyContent: "center" },
  pulseRingLg: { position: "absolute", width: 156, height: 156, borderRadius: 78, backgroundColor: "rgba(123,97,255,0.4)" },
  outgoingAvatar: { width: 108, height: 108, borderRadius: 54, alignItems: "center", justifyContent: "center" },
  outgoingAvatarText: { color: "#fff", fontSize: 44, fontWeight: "800" },
  /* bottom bar */
  bottomBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    paddingBottom: 30, paddingTop: 8,
  },
  effectsRow: {
    flexDirection: "row", justifyContent: "center", gap: 6,
    paddingHorizontal: 14, paddingBottom: 10,
  },
  effectsTab: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 20, backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  effectsTabActive: { backgroundColor: "rgba(123,97,255,0.3)", borderColor: C.tint },
  effectsTabIcon:  { fontSize: 14 },
  effectsTabLabel: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: "600" },
  controlsRow: { flexDirection: "row", justifyContent: "space-evenly", paddingHorizontal: 10, paddingTop: 6 },
  ctrlCol:    { alignItems: "center", gap: 6 },
  ctrlBtn:    { width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center" },
  ctrlBtnActive: { backgroundColor: "rgba(255,255,255,0.18)" },
  ctrlBtnOff:    { backgroundColor: "rgba(255,255,255,0.1)", opacity: 0.6 },
  ctrlBtnEnd:    { backgroundColor: "#EF4444", shadowColor: "#EF4444", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  ctrlLabel: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "600" },
  /* audio call */
  backdrop:    { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  minimizeAudio: { position: "absolute", top: 50, left: 16, width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  audioContent:  { alignItems: "center", gap: 14, marginBottom: 30 },
  audioTitle:    { color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  audioAvatar:   { width: 120, height: 120, borderRadius: 60, alignItems: "center", justifyContent: "center" },
  audioAvatarText: { color: "#fff", fontSize: 50, fontWeight: "800" },
  audioName:  { color: "#fff", fontSize: 24, fontWeight: "800" },
  audioTimer: { color: "rgba(255,255,255,0.65)", fontSize: 20, fontWeight: "700" },
  audioControls: { flexDirection: "row", justifyContent: "center", gap: 12, marginBottom: 8 },
  audioTab: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  audioTabActive: { backgroundColor: "rgba(123,97,255,0.3)", borderColor: C.tint },
  audioTabLabel: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "600" },
  /* ringing */
  ringContent: { alignItems: "center", gap: 14 },
  ringSubtitle: { color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  ringName: { color: "#fff", fontSize: 28, fontWeight: "800" },
  ringAvatarWrap: { width: 160, height: 160, alignItems: "center", justifyContent: "center", marginVertical: 12 },
  pulseRing: { position: "absolute", width: 160, height: 160, borderRadius: 80, backgroundColor: "rgba(123,97,255,0.5)" },
  ringAvatar: { width: 128, height: 128, borderRadius: 64, alignItems: "center", justifyContent: "center" },
  ringAvatarText: { color: "#fff", fontSize: 54, fontWeight: "800" },
  note: { color: "rgba(255,255,255,0.5)", fontSize: 12, textAlign: "center", paddingHorizontal: 30, lineHeight: 18 },
  ringActions: { flexDirection: "row", gap: 48, marginTop: 32 },
  ringActionCol: { alignItems: "center", gap: 10 },
  bigBtn: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.45, shadowRadius: 14, elevation: 12 },
  acceptBtn: { backgroundColor: "#22C55E", shadowColor: "#22C55E" },
  declineBtn: { backgroundColor: "#EF4444", shadowColor: "#EF4444" },
  bigBtnLabel: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "600" },
});
