import { Room, RoomEvent, Track } from "livekit-client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { useAuth } from "@/contexts/AuthContext";

const C = Colors.dark;

type LiveStream = {
  id: string;
  title: string;
  stream_category: string | null;
  created_at: string;
};

type LiveTokenResponse = {
  serverUrl: string;
  token: string;
  roomName: string;
};

function authorization(sessionToken?: string): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}

function explainError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("503")) {
    return "Live service is not connected yet. The LiveKit server settings must be added first.";
  }
  if (message.includes("401")) {
    return "Sign out and sign in again to refresh your secure session.";
  }
  return message || "The live action failed. Please try again.";
}

export default function LiveStreamsScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [selected, setSelected] = useState<LiveStream | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("General");
  const [room, setRoom] = useState<Room | null>(null);
  const [busy, setBusy] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [viewerCount, setViewerCount] = useState(0);
  const [error, setError] = useState("");
  const mediaContainer = useRef<HTMLElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const selectedRef = useRef<LiveStream | null>(null);
  const hostRef = useRef(false);

  const clearMedia = useCallback(() => {
    if (mediaContainer.current) mediaContainer.current.replaceChildren();
  }, []);

  const attachTrack = useCallback((track: Track, local = false) => {
    const container = mediaContainer.current;
    if (!container) return;
    const element = track.attach();
    element.autoplay = true;
    if (element instanceof HTMLVideoElement) {
      element.playsInline = true;
      element.style.width = "100%";
      element.style.height = "100%";
      element.style.objectFit = "cover";
      element.style.borderRadius = "18px";
    } else {
      element.style.display = "none";
    }
    if (local) element.muted = true;
    container.appendChild(element);
  }, []);

  const refreshStreams = useCallback(async () => {
    if (!user?.sessionToken) return;
    try {
      const result = await api<{ streams: LiveStream[] }>("/live/streams", {
        headers: authorization(user.sessionToken),
      });
      setStreams(result.streams ?? []);
      setError("");
    } catch (requestError) {
      setError(explainError(requestError));
    }
  }, [user?.sessionToken]);

  useEffect(() => {
    void refreshStreams();
    const timer = setInterval(() => void refreshStreams(), 15_000);
    return () => clearInterval(timer);
  }, [refreshStreams]);

  const connectToStream = useCallback(async (stream: LiveStream, role: "host" | "viewer") => {
    if (!user?.sessionToken) throw new Error("Sign out and sign in again to use live streaming.");
    clearMedia();
    const tokenData = await api<LiveTokenResponse>(`/live/streams/${stream.id}/token`, {
      method: "POST",
      headers: authorization(user.sessionToken),
      body: JSON.stringify({ role }),
    });
    selectedRef.current = stream;
    hostRef.current = role === "host";
    setSelected(stream);
    setIsHost(role === "host");
    setViewerCount(0);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const nextRoom = new Room({ adaptiveStream: true, dynacast: true });
    nextRoom.on(RoomEvent.TrackSubscribed, (track) => attachTrack(track));
    nextRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((element) => element.remove());
    });
    const updateViewerCount = () => setViewerCount(nextRoom.remoteParticipants.size);
    nextRoom.on(RoomEvent.ParticipantConnected, updateViewerCount);
    nextRoom.on(RoomEvent.ParticipantDisconnected, updateViewerCount);
    nextRoom.on(RoomEvent.Disconnected, () => {
      if (roomRef.current === nextRoom) {
        const disconnectedStream = selectedRef.current;
        const wasHost = hostRef.current;
        roomRef.current = null;
        selectedRef.current = null;
        hostRef.current = false;
        setRoom(null);
        setSelected(null);
        setIsHost(false);
        setViewerCount(0);
        clearMedia();
        if (wasHost && disconnectedStream && user?.sessionToken) {
          void api(`/live/streams/${disconnectedStream.id}/end`, {
            method: "POST",
            headers: authorization(user.sessionToken),
            body: JSON.stringify({}),
          }).catch(() => {});
        }
        void refreshStreams();
      }
    });

    try {
      await nextRoom.connect(tokenData.serverUrl, tokenData.token);
      if (role === "host") {
        await nextRoom.localParticipant.setCameraEnabled(true);
        await nextRoom.localParticipant.setMicrophoneEnabled(true);
        const publication = Array.from(nextRoom.localParticipant.videoTrackPublications.values())
          .find((item) => item.track);
        if (publication?.track) attachTrack(publication.track, true);
        await api(`/live/streams/${stream.id}/activate`, {
          method: "POST",
          headers: authorization(user.sessionToken),
          body: JSON.stringify({}),
        });
      }
      roomRef.current = nextRoom;
      selectedRef.current = stream;
      hostRef.current = role === "host";
      setRoom(nextRoom);
      setSelected(stream);
      setIsHost(role === "host");
      setCameraOn(role === "host");
      setMicOn(role === "host");
      setViewerCount(nextRoom.remoteParticipants.size);
      setError("");
    } catch (connectError) {
      await nextRoom.disconnect();
      roomRef.current = null;
      selectedRef.current = null;
      hostRef.current = false;
      setRoom(null);
      setSelected(null);
      setIsHost(false);
      clearMedia();
      throw connectError;
    }
  }, [attachTrack, clearMedia, refreshStreams, user?.sessionToken]);

  const startLive = async () => {
    if (!user?.sessionToken) {
      setError("Sign out and sign in again to use live streaming.");
      return;
    }
    if (!title.trim()) {
      setError("Add a title before starting the live.");
      return;
    }
    setBusy(true);
    setError("");
    let created: LiveStream | null = null;
    try {
      const result = await api<{ stream: LiveStream }>("/live/streams/start", {
        method: "POST",
        headers: authorization(user.sessionToken),
        body: JSON.stringify({ title: title.trim(), category: category.trim() || "General" }),
      });
      created = result.stream;
      await connectToStream(created, "host");
      setTitle("");
      await refreshStreams();
    } catch (startError) {
      if (created) {
        await api(`/live/streams/${created.id}/end`, {
          method: "POST",
          headers: authorization(user.sessionToken),
          body: JSON.stringify({}),
        }).catch(() => {});
      }
      setError(explainError(startError));
    } finally {
      setBusy(false);
    }
  };

  const watchLive = async (stream: LiveStream) => {
    setBusy(true);
    setError("");
    try {
      await connectToStream(stream, "viewer");
    } catch (joinError) {
      setError(explainError(joinError));
      await refreshStreams();
    } finally {
      setBusy(false);
    }
  };

  const leaveLive = async () => {
    const activeRoom = roomRef.current;
    const activeStream = selectedRef.current;
    const wasHost = hostRef.current;
    roomRef.current = null;
    selectedRef.current = null;
    hostRef.current = false;
    setRoom(null);
    setSelected(null);
    setIsHost(false);
    setViewerCount(0);
    clearMedia();
    await activeRoom?.disconnect();
    if (wasHost && activeStream && user?.sessionToken) {
      try {
        await api(`/live/streams/${activeStream.id}/end`, {
          method: "POST",
          headers: authorization(user.sessionToken),
          body: JSON.stringify({}),
        });
      } catch (endError) {
        setError(explainError(endError));
      }
    }
    await refreshStreams();
  };

  const toggleCamera = async () => {
    if (!room || !isHost) return;
    const enabled = !cameraOn;
    try {
      await room.localParticipant.setCameraEnabled(enabled);
      setCameraOn(enabled);
      setError("");
    } catch (cameraError) {
      setError(explainError(cameraError));
    }
  };

  const toggleMicrophone = async () => {
    if (!room || !isHost) return;
    const enabled = !micOn;
    try {
      await room.localParticipant.setMicrophoneEnabled(enabled);
      setMicOn(enabled);
      setError("");
    } catch (microphoneError) {
      setError(explainError(microphoneError));
    }
  };

  useEffect(() => () => {
    const activeRoom = roomRef.current;
    const activeStream = selectedRef.current;
    const shouldEnd = hostRef.current;
    roomRef.current = null;
    selectedRef.current = null;
    hostRef.current = false;
    if (activeRoom) void activeRoom.disconnect();
    if (shouldEnd && activeStream && user?.sessionToken) {
      void api(`/live/streams/${activeStream.id}/end`, {
        method: "POST",
        headers: authorization(user.sessionToken),
        body: JSON.stringify({}),
      }).catch(() => {});
    }
  }, [user?.sessionToken]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, 16) + 12 }]}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>MBGRAMME LIVE</Text>
          <Text style={styles.heading}>Go live. Stay connected.</Text>
          <Text style={styles.subheading}>Broadcast and watch inside Mbgramme.</Text>
        </View>
        <View style={styles.liveDot} />
      </View>

      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {!user?.sessionToken ? (
        <Text style={styles.notice}>Sign out and sign in again to activate secure live access.</Text>
      ) : null}

      {selected ? (
        <View style={styles.activeCard}>
          <View style={styles.activeHeader}>
            <View style={styles.activeTitleWrap}>
              <View style={styles.onAir}><View style={styles.onAirDot} /><Text style={styles.onAirText}>{isHost ? "YOU ARE LIVE" : "LIVE NOW"}</Text></View>
              <Text style={styles.activeTitle}>{selected.title}</Text>
              <Text style={styles.activeMeta}>{viewerCount} other participant{viewerCount === 1 ? "" : "s"}</Text>
            </View>
            <TouchableOpacity style={styles.endButton} onPress={() => void leaveLive()}>
              <Text style={styles.endButtonText}>{isHost ? "End live" : "Leave"}</Text>
            </TouchableOpacity>
          </View>
          <View
            ref={(node) => { mediaContainer.current = node as unknown as HTMLElement | null; }}
            style={styles.video}
          />
          {isHost ? (
            <View style={styles.controls}>
              <TouchableOpacity style={[styles.controlButton, !micOn && styles.controlOff]} onPress={() => void toggleMicrophone()}>
                <Text style={styles.controlText}>{micOn ? "Mute mic" : "Turn mic on"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.controlButton, !cameraOn && styles.controlOff]} onPress={() => void toggleCamera()}>
                <Text style={styles.controlText}>{cameraOn ? "Turn camera off" : "Turn camera on"}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.startCard}>
          <Text style={styles.cardTitle}>Start your broadcast</Text>
          <Text style={styles.cardBody}>Allow camera and microphone access when your browser asks.</Text>
          <View style={styles.privacyNotice}>
            <Text style={styles.privacyTitle}>Audience and privacy</Text>
            <Text style={styles.privacyBody}>
              Live streams are public to signed-in Mbgramme viewers. Camera and microphone can be turned off while you are live; end the broadcast to disconnect everyone.
            </Text>
          </View>
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            placeholder="What is your live about?"
            placeholderTextColor={C.textMuted}
            style={styles.input}
          />
          <TextInput
            value={category}
            onChangeText={setCategory}
            maxLength={40}
            placeholder="Category"
            placeholderTextColor={C.textMuted}
            style={styles.input}
          />
          <TouchableOpacity
            style={[styles.primaryButton, (busy || !user?.sessionToken) && styles.disabled]}
            onPress={() => void startLive()}
            disabled={busy || !user?.sessionToken}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Start live</Text>}
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>Live in Mbgramme</Text>
        <TouchableOpacity onPress={() => void refreshStreams()} disabled={busy}>
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>
      {streams.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No one is live right now</Text>
          <Text style={styles.emptyBody}>When a user starts a real broadcast, it will appear here.</Text>
        </View>
      ) : streams.map((stream) => (
        <View key={stream.id} style={styles.streamCard}>
          <View style={styles.streamInfo}>
            <View style={styles.onAir}><View style={styles.onAirDot} /><Text style={styles.onAirText}>LIVE</Text></View>
            <Text style={styles.streamTitle}>{stream.title}</Text>
            <Text style={styles.streamCategory}>{stream.stream_category || "General"}</Text>
          </View>
          <TouchableOpacity
            style={[styles.watchButton, (busy || Boolean(selected)) && styles.disabled]}
            onPress={() => void watchLive(stream)}
            disabled={busy || Boolean(selected)}
          >
            <Text style={styles.watchText}>Watch</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.background },
  content: { paddingHorizontal: 18, paddingBottom: 40, gap: 16, maxWidth: 860, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  eyebrow: { color: "#F87171", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  heading: { color: C.text, fontSize: 26, lineHeight: 32, fontWeight: "800", marginTop: 6 },
  subheading: { color: C.textSecondary, fontSize: 14, marginTop: 5 },
  liveDot: { width: 13, height: 13, borderRadius: 7, backgroundColor: "#EF4444" },
  error: { color: "#FCA5A5", backgroundColor: "#351B22", borderRadius: 12, padding: 12, overflow: "hidden" },
  notice: { color: C.textSecondary, backgroundColor: C.surface, borderRadius: 12, padding: 12, overflow: "hidden" },
  startCard: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  cardTitle: { color: C.text, fontSize: 18, fontWeight: "800" },
  cardBody: { color: C.textSecondary, fontSize: 13, lineHeight: 19 },
  privacyNotice: { backgroundColor: "#191A21", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border, gap: 5 },
  privacyTitle: { color: C.text, fontSize: 13, fontWeight: "800" },
  privacyBody: { color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  input: { backgroundColor: C.background, color: C.text, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  primaryButton: { minHeight: 48, backgroundColor: "#E53945", borderRadius: 13, alignItems: "center", justifyContent: "center", marginTop: 2 },
  primaryButtonText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  disabled: { opacity: 0.45 },
  listHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  sectionTitle: { color: C.text, fontSize: 18, fontWeight: "800" },
  refreshText: { color: C.tint, fontWeight: "700", padding: 8 },
  emptyCard: { borderRadius: 16, padding: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  emptyTitle: { color: C.text, fontWeight: "700", fontSize: 15 },
  emptyBody: { color: C.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 6 },
  streamCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14, padding: 16, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border },
  streamInfo: { flex: 1, gap: 5 },
  streamTitle: { color: C.text, fontWeight: "700", fontSize: 16 },
  streamCategory: { color: C.textSecondary, fontSize: 13 },
  onAir: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "#451D25", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  onAirDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#EF4444" },
  onAirText: { color: "#FCA5A5", fontSize: 10, fontWeight: "900", letterSpacing: 0.5 },
  watchButton: { paddingHorizontal: 17, paddingVertical: 10, borderRadius: 11, backgroundColor: C.tint },
  watchText: { color: "#fff", fontWeight: "800" },
  activeCard: { padding: 14, backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, gap: 12 },
  activeHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  activeTitleWrap: { flex: 1, gap: 5 },
  activeTitle: { color: C.text, fontSize: 18, fontWeight: "800", marginTop: 4 },
  activeMeta: { color: C.textSecondary, fontSize: 12 },
  endButton: { backgroundColor: "#57232A", borderRadius: 11, paddingHorizontal: 14, paddingVertical: 10 },
  endButtonText: { color: "#FCA5A5", fontWeight: "800" },
  video: { minHeight: 260, width: "100%", aspectRatio: 16 / 9, backgroundColor: "#050506", borderRadius: 18, overflow: "hidden" },
  controls: { flexDirection: "row", justifyContent: "center", gap: 10, flexWrap: "wrap" },
  controlButton: { backgroundColor: C.background, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 11, borderWidth: 1, borderColor: C.border },
  controlOff: { borderColor: "#A83240" },
  controlText: { color: C.text, fontWeight: "700" },
});
