import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import { useAuth } from "./AuthContext";
import { useChat } from "./ChatContext";
import { startRing, stopRing, playNotification } from "@/lib/sound";

type CallStatus = "idle" | "outgoing" | "incoming" | "in-call" | "ended";

export type VideoFilter = "none" | "smooth" | "vivid" | "warm" | "cool" | "bw";
export type VoiceFilter = "none" | "deep" | "bright" | "echo";

export const VIDEO_FILTER_CSS: Record<VideoFilter, string> = {
  none: "none",
  smooth: "brightness(1.07) contrast(0.92) saturate(1.12)",
  vivid:  "brightness(1.1)  contrast(1.15) saturate(1.4)",
  warm:   "sepia(0.22) saturate(1.3) hue-rotate(-8deg) brightness(1.05)",
  cool:   "hue-rotate(20deg) saturate(0.85) brightness(1.06)",
  bw:     "grayscale(1) contrast(1.12)",
};

interface CallPeer { id: string; name: string; }

interface CallState {
  status: CallStatus;
  peer: CallPeer | null;
  conversationId: string | null;
  kind: "audio" | "video";
  startedAt: number | null;
}

interface CallContextType extends CallState {
  startCall:    (peer: CallPeer, conversationId: string, kind?: "audio" | "video") => void;
  acceptCall:   () => void;
  rejectCall:   () => void;
  endCall:      () => void;
  toggleCamera: () => void;
  toggleMute:   () => void;
  flipCamera:   () => Promise<void>;
  shareScreen:  () => Promise<void>;
  setVideoFilter: (f: VideoFilter) => void;
  setVoiceFilter: (f: VoiceFilter) => void;
  setMinimized:   (v: boolean) => void;
  attachRemoteElement: (el: HTMLMediaElement | null) => void;
  localStream:  MediaStream | null;
  remoteStream: MediaStream | null;
  isCameraOn:   boolean;
  isMuted:      boolean;
  isMinimized:  boolean;
  videoFilter:  VideoFilter;
  voiceFilter:  VoiceFilter;
}

const CallContext = createContext<CallContextType | null>(null);

const initial: CallState = {
  status: "idle", peer: null, conversationId: null, kind: "audio", startedAt: null,
};

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { socket } = useChat();

  const [state,        setState]        = useState<CallState>(initial);
  const [localStream,  setLocalStream]  = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isCameraOn,   setIsCameraOn]   = useState(true);
  const [isMuted,      setIsMuted]      = useState(false);
  const [isMinimized,  setMinimized]    = useState(false);
  const [videoFilter,  setVideoFilter]  = useState<VideoFilter>("none");
  const [voiceFilter,  setVoiceFilter_] = useState<VoiceFilter>("none");

  const peerConnRef         = useRef<RTCPeerConnection | null>(null);
  const localStreamRef      = useRef<MediaStream | null>(null);
  const pendingIceRef       = useRef<RTCIceCandidateInit[]>([]);
  const remoteElRef         = useRef<HTMLMediaElement | null>(null);
  const remoteStreamRef     = useRef<MediaStream | null>(null);
  const audioCtxRef         = useRef<AudioContext | null>(null);
  const origAudioTrackRef   = useRef<MediaStreamTrack | null>(null);
  const isScreenShareRef    = useRef(false);

  /* ── remote element registration ─────────────────────────────────────── */
  const attachRemoteElement = useCallback((el: HTMLMediaElement | null) => {
    remoteElRef.current = el;
    if (el && remoteStream) {
      el.srcObject = remoteStream;
      el.play().catch(() => {});
    }
  }, [remoteStream]);

  /* ── audio context cleanup ────────────────────────────────────────────── */
  const closeAudioCtx = useCallback(() => {
    if (audioCtxRef.current) {
      try { audioCtxRef.current.close(); } catch { /* ignore */ }
      audioCtxRef.current = null;
    }
  }, []);

  /* ── build an audio processing chain and replace the peer sender track ─ */
  const applyVoiceFilter = useCallback(async (
    stream: MediaStream,
    filter: VoiceFilter,
    pc: RTCPeerConnection | null,
  ) => {
    if (Platform.OS !== "web") return;
    closeAudioCtx();

    const origTrack = origAudioTrackRef.current ?? stream.getAudioTracks()[0];
    if (!origTrack) return;

    if (filter === "none") {
      const sender = pc?.getSenders().find(s => s.track?.kind === "audio");
      if (sender) await sender.replaceTrack(origTrack).catch(() => {});
      return;
    }

    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;

      // Source from the raw microphone track
      const src = ctx.createMediaStreamSource(new MediaStream([origTrack]));
      const dst = ctx.createMediaStreamDestination();

      if (filter === "deep") {
        const lo = ctx.createBiquadFilter();
        lo.type = "lowshelf"; lo.frequency.value = 180; lo.gain.value = 12;
        const hi = ctx.createBiquadFilter();
        hi.type = "highshelf"; hi.frequency.value = 3500; hi.gain.value = -9;
        src.connect(lo); lo.connect(hi); hi.connect(dst);

      } else if (filter === "bright") {
        const hi = ctx.createBiquadFilter();
        hi.type = "highshelf"; hi.frequency.value = 3000; hi.gain.value = 9;
        const lo = ctx.createBiquadFilter();
        lo.type = "lowshelf"; lo.frequency.value = 350; lo.gain.value = -7;
        src.connect(hi); hi.connect(lo); lo.connect(dst);

      } else if (filter === "echo") {
        const delay = ctx.createDelay(0.6);
        delay.delayTime.value = 0.28;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.38;
        const dryGain = ctx.createGain();
        dryGain.gain.value = 0.8;
        src.connect(dryGain); dryGain.connect(dst);
        src.connect(delay); delay.connect(feedback);
        feedback.connect(delay); feedback.connect(dst);
      }

      const processedTrack = dst.stream.getAudioTracks()[0];
      if (processedTrack && pc) {
        const sender = pc.getSenders().find(s => s.track?.kind === "audio");
        if (sender) await sender.replaceTrack(processedTrack).catch(() => {});
      }
    } catch { /* AudioContext blocked or unsupported */ }
  }, [closeAudioCtx]);

  const setVoiceFilter = useCallback(async (f: VoiceFilter) => {
    setVoiceFilter_(f);
    if (localStreamRef.current) {
      await applyVoiceFilter(localStreamRef.current, f, peerConnRef.current);
    }
  }, [applyVoiceFilter]);

  /* ── cleanup ──────────────────────────────────────────────────────────── */
  const cleanup = useCallback(() => {
    stopRing();
    closeAudioCtx();
    if (peerConnRef.current) {
      try { peerConnRef.current.close(); } catch { /* ignore */ }
      peerConnRef.current = null;
    }
    if (localStreamRef.current) {
      try { localStreamRef.current.getTracks().forEach(t => t.stop()); } catch { /* ignore */ }
      localStreamRef.current = null;
    }
    origAudioTrackRef.current = null;
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    remoteElRef.current = null;
    isScreenShareRef.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setIsCameraOn(true);
    setIsMuted(false);
    setMinimized(false);
    setVideoFilter("none");
    setVoiceFilter_("none");
  }, [closeAudioCtx]);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.splice(0);
    for (const c of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* ignore */ }
    }
  }, []);

  const createPeerConnection = useCallback((toUserId: string, conversationId: string) => {
    if (Platform.OS !== "web" || typeof RTCPeerConnection === "undefined") return null;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });
    pc.onicecandidate = e => {
      if (e.candidate && socket)
        socket.emit("call_ice", { toUserId, conversationId, candidate: e.candidate });
    };
    // ontrack: merge every incoming track into a single persistent MediaStream
    pc.ontrack = e => {
      // Prefer the stream the browser provides; fall back to creating one.
      let merged = remoteStreamRef.current;
      if (!merged) {
        merged = e.streams[0] ? new MediaStream(e.streams[0].getTracks()) : new MediaStream();
        remoteStreamRef.current = merged;
      } else {
        // Add the new track if it is not already in the merged stream.
        if (!merged.getTracks().find(t => t.id === e.track.id)) {
          merged.addTrack(e.track);
        }
      }
      setRemoteStream(new MediaStream(merged.getTracks())); // new ref → triggers re-render

      // Wire to the registered remote element (audio/video) immediately.
      const wire = (el: HTMLMediaElement | null) => {
        if (!el) return;
        // Audio elements get an audio-only stream; video elements get everything.
        const isAudioEl = el.tagName.toLowerCase() === "audio";
        const tracks = isAudioEl
          ? merged!.getAudioTracks()
          : merged!.getTracks();
        const s = new MediaStream(tracks);
        if (el.srcObject !== s) el.srcObject = s;
        (el as HTMLAudioElement).muted = false;
        el.play().catch(() => {});
      };

      const el = remoteElRef.current;
      if (el) {
        wire(el);
      } else {
        // Retry until the audio/video element is mounted (up to ~1.3 s).
        const tryWire = (n: number) => setTimeout(() => {
          if (remoteElRef.current) wire(remoteElRef.current);
          else if (n > 0) tryWire(n - 1);
        }, 160);
        tryWire(8);
      }
    };
    peerConnRef.current = pc;
    return pc;
  }, [socket]);

  const getLocalMedia = useCallback(async (pc: RTCPeerConnection, kind: "audio" | "video") => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices) return null;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      video: kind === "video"
        ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }
        : false,
    });
    localStreamRef.current = stream;
    origAudioTrackRef.current = stream.getAudioTracks()[0] ?? null;
    setLocalStream(stream);
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    return stream;
  }, []);

  /* ── public controls ──────────────────────────────────────────────────── */
  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    const next = !isCameraOn;
    tracks.forEach(t => { t.enabled = next; });
    setIsCameraOn(next);
  }, [isCameraOn]);

  const toggleMute = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    const next = !isMuted;
    tracks.forEach(t => { t.enabled = !next });
    setIsMuted(next);
  }, [isMuted]);

  const flipCamera = useCallback(async () => {
    if (Platform.OS !== "web" || !localStreamRef.current || !peerConnRef.current) return;
    const videoTrack = localStreamRef.current.getVideoTracks()[0];
    if (!videoTrack) return;
    const settings = videoTrack.getSettings();
    const nextFacing = settings.facingMode === "user" ? "environment" : "user";
    try {
      const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing }, audio: false });
      const newTrack = ns.getVideoTracks()[0];
      const sender = peerConnRef.current.getSenders().find(s => s.track?.kind === "video");
      if (sender) await sender.replaceTrack(newTrack).catch(() => {});
      videoTrack.stop();
      localStreamRef.current.removeTrack(videoTrack);
      localStreamRef.current.addTrack(newTrack);
      // Re-expose updated stream
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    } catch { /* permission denied for back camera on desktop */ }
  }, []);

  const shareScreen = useCallback(async () => {
    if (Platform.OS !== "web" || !peerConnRef.current) return;
    if (isScreenShareRef.current) {
      // Stop screen share → switch back to camera
      const videoTrack = localStreamRef.current?.getVideoTracks()[0];
      const sender = peerConnRef.current.getSenders().find(s => s.track?.kind === "video");
      if (sender && videoTrack) await sender.replaceTrack(videoTrack).catch(() => {});
      isScreenShareRef.current = false;
      return;
    }
    try {
      const screen = await (navigator.mediaDevices as any).getDisplayMedia({ video: true, audio: false });
      const screenTrack: MediaStreamTrack = screen.getVideoTracks()[0];
      const sender = peerConnRef.current.getSenders().find(s => s.track?.kind === "video");
      if (sender) await sender.replaceTrack(screenTrack).catch(() => {});
      isScreenShareRef.current = true;
      screenTrack.onended = () => {
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        if (camTrack && peerConnRef.current) {
          const s2 = peerConnRef.current.getSenders().find(s => s.track?.kind === "video");
          if (s2) s2.replaceTrack(camTrack).catch(() => {});
        }
        isScreenShareRef.current = false;
      };
    } catch { /* user cancelled */ }
  }, []);

  /* ── call flow ────────────────────────────────────────────────────────── */
  const startCall = useCallback(async (
    peer: CallPeer, conversationId: string, kind: "audio" | "video" = "audio"
  ) => {
    if (!socket || !user) return;
    setState({ status: "outgoing", peer, conversationId, kind, startedAt: null });
    setMinimized(false);
    startRing();
    if (Platform.OS === "web") {
      try {
        const pc = createPeerConnection(peer.id, conversationId);
        if (!pc) throw new Error("no pc");
        await getLocalMedia(pc, kind);
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: kind === "video" });
        await pc.setLocalDescription(offer);
        socket.emit("call_offer", { toUserId: peer.id, conversationId, fromName: user.name, kind, sdp: offer });
        return;
      } catch (e) { console.warn("[Call] startCall:", e); }
    }
    socket.emit("call_offer", { toUserId: peer.id, conversationId, fromName: user.name, kind, sdp: null });
  }, [socket, user, createPeerConnection, getLocalMedia]);

  const acceptCall = useCallback(async () => {
    if (!socket || !state.peer || !state.conversationId) return;
    stopRing();
    setState(s => ({ ...s, status: "in-call", startedAt: Date.now() }));
    setMinimized(false);
    if (Platform.OS === "web" && peerConnRef.current) {
      const pc = peerConnRef.current;
      try {
        await getLocalMedia(pc, state.kind);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await flushPendingIce(pc);
        socket.emit("call_answer", { toUserId: state.peer.id, conversationId: state.conversationId, sdp: answer });
        return;
      } catch (e) { console.warn("[Call] acceptCall:", e); }
    }
    socket.emit("call_answer", { toUserId: state.peer.id, conversationId: state.conversationId, sdp: null });
  }, [socket, state, getLocalMedia, flushPendingIce]);

  const rejectCall = useCallback(() => {
    if (socket && state.peer && state.conversationId)
      socket.emit("call_end", { toUserId: state.peer.id, conversationId: state.conversationId, reason: "rejected" });
    cleanup(); setState(initial);
  }, [socket, state, cleanup]);

  const endCall = useCallback(() => {
    if (socket && state.peer && state.conversationId)
      socket.emit("call_end", { toUserId: state.peer.id, conversationId: state.conversationId, reason: "ended" });
    cleanup();
    setState({ ...initial, status: "ended" });
    setTimeout(() => setState(initial), 1500);
  }, [socket, state, cleanup]);

  /* ── socket listeners ─────────────────────────────────────────────────── */
  useEffect(() => {
    if (!socket || !user) return;

    const handleOffer = async (data: {
      fromUserId: string; fromName: string; conversationId: string;
      kind: "audio" | "video"; sdp: RTCSessionDescriptionInit | null;
    }) => {
      if (state.status === "in-call" || state.status === "outgoing") {
        socket.emit("call_end", { toUserId: data.fromUserId, conversationId: data.conversationId, reason: "busy" });
        return;
      }
      setState({ status: "incoming", peer: { id: data.fromUserId, name: data.fromName },
        conversationId: data.conversationId, kind: data.kind, startedAt: null });
      setMinimized(false);
      startRing(); playNotification();
      if (Platform.OS === "web" && data.sdp) {
        const pc = createPeerConnection(data.fromUserId, data.conversationId);
        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushPendingIce(pc);
          } catch { /* ignore */ }
        }
      }
    };

    const handleAnswer = async (data: { fromUserId: string; conversationId: string; sdp: RTCSessionDescriptionInit | null }) => {
      stopRing();
      setState(s => ({ ...s, status: "in-call", startedAt: Date.now() }));
      if (Platform.OS === "web" && data.sdp && peerConnRef.current) {
        try {
          await peerConnRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
          await flushPendingIce(peerConnRef.current);
        } catch { /* ignore */ }
      }
    };

    const handleIce = async (data: { candidate: RTCIceCandidateInit }) => {
      if (Platform.OS !== "web" || !data.candidate) return;
      const pc = peerConnRef.current;
      if (!pc || !pc.remoteDescription) { pendingIceRef.current.push(data.candidate); return; }
      try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch { /* ignore */ }
    };

    const handleEnd = () => {
      cleanup();
      setState({ ...initial, status: "ended" });
      setTimeout(() => setState(initial), 1500);
    };

    socket.on("call_offer",  handleOffer);
    socket.on("call_answer", handleAnswer);
    socket.on("call_ice",    handleIce);
    socket.on("call_end",    handleEnd);
    return () => {
      socket.off("call_offer",  handleOffer);
      socket.off("call_answer", handleAnswer);
      socket.off("call_ice",    handleIce);
      socket.off("call_end",    handleEnd);
    };
  }, [socket, user, state.status, createPeerConnection, flushPendingIce, cleanup]);

  const value = useMemo<CallContextType>(() => ({
    ...state,
    startCall, acceptCall, rejectCall, endCall,
    toggleCamera, toggleMute, flipCamera, shareScreen,
    setVideoFilter, setVoiceFilter, setMinimized, attachRemoteElement,
    localStream, remoteStream,
    isCameraOn, isMuted, isMinimized, videoFilter, voiceFilter,
  }), [
    state, startCall, acceptCall, rejectCall, endCall,
    toggleCamera, toggleMute, flipCamera, shareScreen,
    setVideoFilter, setVoiceFilter, setMinimized, attachRemoteElement,
    localStream, remoteStream,
    isCameraOn, isMuted, isMinimized, videoFilter, voiceFilter,
  ]);

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextType {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCall must be used within CallProvider");
  return ctx;
}
