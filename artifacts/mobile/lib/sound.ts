import { Platform } from "react-native";

const NOTIFY_URL =
  "https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3";
const RING_URL =
  "https://assets.mixkit.co/active_storage/sfx/2867/2867-preview.mp3";

let webNotify: HTMLAudioElement | null = null;
let webRing: HTMLAudioElement | null = null;

function getWebAudio(url: string, ref: "notify" | "ring"): HTMLAudioElement | null {
  if (Platform.OS !== "web" || typeof Audio === "undefined") return null;
  if (ref === "notify") {
    if (!webNotify) webNotify = new Audio(url);
    return webNotify;
  }
  if (!webRing) {
    webRing = new Audio(url);
    webRing.loop = true;
  }
  return webRing;
}

export async function playNotification(): Promise<void> {
  try {
    if (Platform.OS === "web") {
      const a = getWebAudio(NOTIFY_URL, "notify");
      if (a) {
        a.currentTime = 0;
        await a.play().catch(() => {});
      }
      return;
    }
    // Native — best-effort via expo-av
    try {
      const av = await import("expo-av");
      const { sound } = await av.Audio.Sound.createAsync(
        { uri: NOTIFY_URL },
        { shouldPlay: true, volume: 1.0 }
      );
      sound.setOnPlaybackStatusUpdate((status) => {
        if ("didJustFinish" in status && status.didJustFinish) {
          sound.unloadAsync().catch(() => {});
        }
      });
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

export async function startRing(): Promise<void> {
  try {
    if (Platform.OS === "web") {
      const a = getWebAudio(RING_URL, "ring");
      if (a) {
        a.currentTime = 0;
        await a.play().catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

export function stopRing(): void {
  try {
    if (Platform.OS === "web" && webRing) {
      webRing.pause();
      webRing.currentTime = 0;
    }
  } catch {
    // ignore
  }
}
