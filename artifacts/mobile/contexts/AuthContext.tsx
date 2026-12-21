import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api, API_BASE } from "@/lib/api";

const ADMIN_EMAIL = "melancebukeyeneza28@gmail.com";

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  bio?: string;
  avatar?: string;
  followers: number;
  following: number;
  postsCount: number;
  isPrivate: boolean;
  isAdmin: boolean;
  adminToken?: string;
  sessionToken?: string;
  kycStatus?: "none" | "pending" | "verified";
  createdAt: string;
}

export interface SignupData {
  name: string;
  username: string;
  email: string;
  phone?: string;
  password: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  pendingConfirmation: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (data: SignupData) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<User>) => Promise<void>;
  refreshUser: () => Promise<void>;
  isAdmin: boolean;
  blockedUserIds: Set<string>;
  blockUser: (id: string) => Promise<void>;
  unblockUser: (id: string) => Promise<void>;
  isBlocked: (id: string) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const STORAGE_KEY = "mbgramme_user";
const BLOCKED_KEY = "mbgramme_blocked";

/** Sync user to the chat/marketplace users table (non-blocking) */
async function syncToChat(user: User) {
  try {
    await api("/users/sync", {
      method: "POST",
      body: JSON.stringify({
        id:       user.id,
        name:     user.name,
        username: user.username,
        email:    user.email,
        avatar:   user.avatar,
      }),
    });
  } catch {}
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser]                   = useState<User | null>(null);
  const [isLoading, setIsLoading]         = useState(true);
  const [pendingConfirmation, setPending] = useState(false);

  /* ── Restore session ─────────────────────────────────────────────── */
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const stored = JSON.parse(raw) as User;
            setUser(stored);
            // Background sync to keep chat users table fresh
            syncToChat(stored);
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  /* ── Persist helpers ─────────────────────────────────────────────── */
  const saveUser = useCallback(async (u: User) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    setUser(u);
    setPending(false);
    // Sync to chat users table
    syncToChat(u);
  }, []);

  /* ── login ───────────────────────────────────────────────────────── */
  const login = useCallback(async (identifier: string, password: string) => {
    const data = await api<{ user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    await saveUser(data.user);
  }, [saveUser]);

  /* ── signup ──────────────────────────────────────────────────────── */
  const signup = useCallback(async (signupData: SignupData) => {
    const url = `${API_BASE}/auth/signup`;
    const raw = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signupData),
    });
    const data = await raw.json();

    if (!raw.ok && raw.status !== 202) {
      throw new Error(data.error ?? "Signup failed");
    }

    if (data.pending_confirmation) {
      setPending(true);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data.user));
      setUser(data.user);
      return;
    }

    await saveUser(data.user);
  }, [saveUser]);

  /* ── logout ──────────────────────────────────────────────────────── */
  const logout = useCallback(async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setUser(null);
    setPending(false);
  }, []);

  /* ── refreshUser — re-fetch from server ─────────────────────────── */
  const refreshUser = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<{ user: User }>(`/auth/profile/${user.id}`);
      await saveUser({
        ...data.user,
        adminToken: data.user.adminToken ?? user.adminToken,
        sessionToken: data.user.sessionToken ?? user.sessionToken,
      });
    } catch {}
  }, [user, saveUser]);

  /* ── updateUser ──────────────────────────────────────────────────── */
  const updateUser = useCallback(async (updates: Partial<User>) => {
    if (!user) return;
    try {
      const data = await api<{ user: User }>("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          userId:    user.id,
          name:      updates.name,
          username:  updates.username,
          bio:       updates.bio,
          avatar:    updates.avatar,
          isPrivate: updates.isPrivate,
          kycStatus: updates.kycStatus,
          phone:     updates.phone,
        }),
      });
      await saveUser({
        ...data.user,
        adminToken: data.user.adminToken ?? user.adminToken,
      });
    } catch {
      // API update failed — apply locally
      const updated = { ...user, ...updates };
      await saveUser(updated);
    }
  }, [user, saveUser]);

  /* ── Block list ──────────────────────────────────────────────────── */
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) { setBlockedUserIds(new Set()); return; }
    AsyncStorage.getItem(`${BLOCKED_KEY}:${user.id}`)
      .then((raw) => {
        if (raw) try { setBlockedUserIds(new Set(JSON.parse(raw))); } catch {}
        else setBlockedUserIds(new Set());
      })
      .catch(() => setBlockedUserIds(new Set()));
  }, [user]);

  const persistBlocked = useCallback(async (next: Set<string>) => {
    if (!user) return;
    await AsyncStorage.setItem(`${BLOCKED_KEY}:${user.id}`, JSON.stringify(Array.from(next)));
  }, [user]);

  const blockUser = useCallback(async (id: string) => {
    if (!user || id === user.id) return;
    setBlockedUserIds((prev) => {
      const next = new Set(prev); next.add(id); persistBlocked(next); return next;
    });
  }, [user, persistBlocked]);

  const unblockUser = useCallback(async (id: string) => {
    setBlockedUserIds((prev) => {
      const next = new Set(prev); next.delete(id); persistBlocked(next); return next;
    });
  }, [persistBlocked]);

  const isBlocked = useCallback((id: string) => blockedUserIds.has(id), [blockedUserIds]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        pendingConfirmation,
        login,
        signup,
        logout,
        updateUser,
        refreshUser,
        isAdmin: (user?.isAdmin ?? false) || user?.email === ADMIN_EMAIL,
        blockedUserIds,
        blockUser,
        unblockUser,
        isBlocked,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
