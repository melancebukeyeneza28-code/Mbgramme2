import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { io, type Socket } from "socket.io-client";
import { api, SOCKET_URL } from "@/lib/api";
import {
  decryptMessage,
  encryptMessage,
  getOrCreateKeypair,
  type KeyPairB64,
} from "@/lib/crypto";
import { useAuth } from "./AuthContext";
import { useNotifications, type AppNotification } from "./NotificationsContext";
import { playNotification } from "@/lib/sound";

type AppNotificationType = AppNotification["type"];

export interface ChatUser {
  id: string;
  name: string;
  username: string;
  email: string;
  avatar?: string | null;
  publicKey?: string | null;
  online?: boolean;
  lastSeen?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string; // displayed plaintext (decrypted client-side if E2EE)
  cipherBody?: string; // raw payload from server
  nonce?: string | null;
  kind: "text" | "image" | "video" | "file";
  mediaUrl?: string | null;
  mediaName?: string | null;
  replyToId?: string | null;
  replyToPreview?: { senderName: string; body: string } | null;
  deleted?: boolean;
  createdAt: string;
  reads?: { userId: string; readAt: string }[];
  pending?: boolean;
  failed?: boolean;
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  name: string | null;
  avatar: string | null;
  createdBy: string;
  lastMessageAt: string;
  createdAt: string;
  participants: ChatUser[];
  lastMessage: ChatMessage | null;
  unreadCount: number;
}

interface ChatContextType {
  ready: boolean;
  socket: Socket | null;
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  typingByConv: Record<string, Set<string>>;
  onlineUserIds: Set<string>;
  users: ChatUser[];
  refreshConversations: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  loadMessages: (conversationId: string) => Promise<void>;
  startConversation: (
    participantIds: string[],
    isGroup?: boolean,
    name?: string
  ) => Promise<Conversation | null>;
  sendMessage: (
    conversationId: string,
    body: string,
    opts?: {
      kind?: "text" | "image" | "video" | "file";
      mediaUrl?: string;
      mediaName?: string;
      replyTo?: ChatMessage | null;
    }
  ) => Promise<void>;
  deleteMessage: (conversationId: string, messageId: string) => Promise<void>;
  setTyping: (conversationId: string, isTyping: boolean) => void;
  markAsRead: (conversationId: string) => Promise<void>;
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
}

const ChatContext = createContext<ChatContextType | null>(null);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { addNotification } = useNotifications();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [ready, setReady] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, Set<string>>>({});
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [keypair, setKeypair] = useState<KeyPairB64 | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const userMapRef = useRef<Map<string, ChatUser>>(new Map());

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  // Build user lookup
  useEffect(() => {
    const map = new Map<string, ChatUser>();
    for (const u of users) map.set(u.id, u);
    for (const c of conversations) for (const p of c.participants) if (p?.id) map.set(p.id, p);
    userMapRef.current = map;
  }, [users, conversations]);

  const getUser = useCallback((id: string): ChatUser | undefined => {
    return userMapRef.current.get(id);
  }, []);

  // Decrypt helper
  const decryptIfNeeded = useCallback(
    (m: ChatMessage): ChatMessage => {
      if (!m.nonce || !keypair || !user) return m;
      // Determine sender's public key
      const sender = getUser(m.senderId);
      const senderPub = sender?.publicKey;
      if (!senderPub) return m;
      const plaintext = decryptMessage(m.body, m.nonce, senderPub, keypair.secretKey);
      if (plaintext == null) return { ...m, body: "🔒 [Unable to decrypt]" };
      return { ...m, cipherBody: m.body, body: plaintext };
    },
    [keypair, user, getUser]
  );

  // Init keypair on auth
  useEffect(() => {
    if (!user) {
      setKeypair(null);
      return;
    }
    getOrCreateKeypair().then(setKeypair).catch(() => {});
  }, [user]);

  // Sync user with backend
  useEffect(() => {
    if (!user || !keypair) return;
    api("/users/sync", {
      method: "POST",
      body: JSON.stringify({
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        avatar: user.avatar,
        publicKey: keypair.publicKey,
      }),
    }).catch(() => {});
  }, [user, keypair]);

  // Socket lifecycle
  useEffect(() => {
    if (!user || !keypair || !SOCKET_URL) return;
    const s = io(SOCKET_URL, {
      path: "/api/socket.io",
      transports: ["websocket", "polling"],
      reconnection: true,
    });
    setSocket(s);

    s.on("connect", () => {
      s.emit("register", { userId: user.id, name: user.name, publicKey: keypair.publicKey });
      setReady(true);
    });

    s.on("disconnect", () => {
      setReady(false);
    });

    s.on("presence", (data: { userId: string; online: boolean }) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        if (data.online) next.add(data.userId);
        else next.delete(data.userId);
        return next;
      });
    });

    s.on("typing", (data: { conversationId: string; userId: string; isTyping: boolean }) => {
      setTypingByConv((prev) => {
        const cur = new Set(prev[data.conversationId] || []);
        if (data.isTyping) cur.add(data.userId);
        else cur.delete(data.userId);
        return { ...prev, [data.conversationId]: cur };
      });
    });

    s.on("read_receipt", (data: { conversationId: string; messageId: string; userId: string; readAt: string }) => {
      setMessagesByConv((prev) => {
        const arr = prev[data.conversationId];
        if (!arr) return prev;
        const updated = arr.map((m) => {
          if (m.id !== data.messageId) return m;
          const reads = m.reads || [];
          if (reads.some((r) => r.userId === data.userId)) return m;
          return { ...m, reads: [...reads, { userId: data.userId, readAt: data.readAt }] };
        });
        return { ...prev, [data.conversationId]: updated };
      });
    });

    s.on("notification", (n: { id: string; type: string; title: string; body: string; refId?: string; createdAt: string }) => {
      addNotification({
        title: n.title,
        body: n.body,
        type: (n.type as AppNotificationType) || "system",
        refId: n.refId,
      }).catch(() => {});
    });

    s.on("message", (msg: ChatMessage) => {
      const decrypted = decryptIfNeeded(msg);
      setMessagesByConv((prev) => {
        const arr = prev[msg.conversationId] || [];
        if (arr.some((m) => m.id === msg.id)) return prev;
        return { ...prev, [msg.conversationId]: [...arr, decrypted] };
      });
      // Play notification sound for incoming messages from others
      if (msg.senderId !== user.id) {
        const isViewing = activeConvRef.current === msg.conversationId;
        if (!isViewing) {
          playNotification();
        }
      }
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === msg.conversationId);
        if (idx === -1) {
          // Fetch fresh list
          api<Conversation[]>(`/conversations?userId=${user.id}`).then(setConversations).catch(() => {});
          return prev;
        }
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx]!,
          lastMessage: decrypted,
          lastMessageAt: msg.createdAt,
          unreadCount: msg.senderId === user.id ? 0 : (updated[idx]!.unreadCount || 0) + 1,
        };
        updated.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
        return updated;
      });
    });

    s.on("message_deleted", (data: { conversationId: string; messageId: string }) => {
      setMessagesByConv((prev) => {
        const arr = prev[data.conversationId];
        if (!arr) return prev;
        const updated = arr.map((m) =>
          m.id === data.messageId
            ? { ...m, deleted: true, body: "🚫 Message deleted", mediaUrl: null }
            : m
        );
        return { ...prev, [data.conversationId]: updated };
      });
    });

    return () => {
      s.disconnect();
      setSocket(null);
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, keypair]);

  const refreshConversations = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<Conversation[]>(`/conversations?userId=${user.id}`);
      // Decrypt last messages
      const decryptedConvs = data.map((c) => ({
        ...c,
        lastMessage: c.lastMessage ? decryptIfNeeded(c.lastMessage) : null,
      }));
      setConversations(decryptedConvs);
    } catch {
      // ignore
    }
  }, [user, decryptIfNeeded]);

  const refreshUsers = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<ChatUser[]>(`/users?exclude=${user.id}`);
      setUsers(data);
    } catch {
      // ignore
    }
  }, [user]);

  const loadMessages = useCallback(
    async (conversationId: string) => {
      try {
        const msgs = await api<ChatMessage[]>(`/conversations/${conversationId}/messages`);
        // Hydrate any unknown participant public keys via /users/by-ids
        const senderIds = Array.from(new Set(msgs.map((m) => m.senderId)));
        const missing = senderIds.filter((id) => !userMapRef.current.get(id)?.publicKey);
        if (missing.length > 0) {
          try {
            const fetched = await api<ChatUser[]>("/users/by-ids", {
              method: "POST",
              body: JSON.stringify({ ids: missing }),
            });
            for (const u of fetched) userMapRef.current.set(u.id, u);
          } catch {
            // ignore
          }
        }
        const decrypted = msgs.map((m) => decryptIfNeeded(m));
        setMessagesByConv((prev) => ({ ...prev, [conversationId]: decrypted }));
      } catch {
        // ignore
      }
    },
    [decryptIfNeeded]
  );

  const startConversation = useCallback(
    async (participantIds: string[], isGroup = false, name?: string): Promise<Conversation | null> => {
      if (!user) return null;
      try {
        const conv = await api<Conversation>(`/conversations`, {
          method: "POST",
          body: JSON.stringify({
            participantIds,
            isGroup,
            name,
            createdBy: user.id,
          }),
        });
        // Refresh
        await refreshConversations();
        return conv;
      } catch {
        return null;
      }
    },
    [user, refreshConversations]
  );

  const sendMessage = useCallback(
    async (
      conversationId: string,
      body: string,
      opts?: {
        kind?: "text" | "image" | "video" | "file";
        mediaUrl?: string;
        mediaName?: string;
        replyTo?: ChatMessage | null;
      }
    ) => {
      if (!user || !socket || !keypair) return;
      const conv = conversations.find((c) => c.id === conversationId);
      let payloadBody = body;
      let nonce: string | undefined;

      // E2EE for 1-on-1: encrypt with recipient's public key
      if (conv && !conv.isGroup) {
        const recipient = conv.participants.find((p) => p.id !== user.id);
        if (recipient?.publicKey) {
          const enc = encryptMessage(body, recipient.publicKey, keypair.secretKey);
          payloadBody = enc.ciphertext;
          nonce = enc.nonce;
        }
      }

      const replyTo = opts?.replyTo || null;
      const replyToPreview = replyTo
        ? {
            senderName:
              conv?.participants.find((p) => p.id === replyTo.senderId)?.name ||
              (replyTo.senderId === user.id ? "You" : "Someone"),
            body: replyTo.deleted ? "Message deleted" : replyTo.body.slice(0, 80),
          }
        : null;

      // Optimistic insert
      const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const optimistic: ChatMessage = {
        id: tempId,
        conversationId,
        senderId: user.id,
        body,
        kind: opts?.kind || "text",
        mediaUrl: opts?.mediaUrl,
        mediaName: opts?.mediaName,
        replyToId: replyTo?.id || null,
        replyToPreview,
        createdAt: new Date().toISOString(),
        pending: true,
      };
      setMessagesByConv((prev) => {
        const arr = prev[conversationId] || [];
        return { ...prev, [conversationId]: [...arr, optimistic] };
      });

      socket.emit(
        "send_message",
        {
          conversationId,
          body: payloadBody,
          nonce,
          kind: opts?.kind || "text",
          mediaUrl: opts?.mediaUrl,
          mediaName: opts?.mediaName,
          replyToId: replyTo?.id,
          replyToPreview,
        },
        (resp: { ok: boolean; messageId?: string; error?: string }) => {
          setMessagesByConv((prev) => {
            const arr = prev[conversationId] || [];
            const updated = arr.map((m) => {
              if (m.id !== tempId) return m;
              if (resp?.ok && resp.messageId)
                return { ...m, id: resp.messageId, pending: false };
              return { ...m, failed: true, pending: false };
            });
            return { ...prev, [conversationId]: updated };
          });
        }
      );
    },
    [user, socket, keypair, conversations]
  );

  const deleteMessage = useCallback(
    async (conversationId: string, messageId: string) => {
      if (!user || !socket) return;
      // Optimistic
      setMessagesByConv((prev) => {
        const arr = prev[conversationId];
        if (!arr) return prev;
        const updated = arr.map((m) =>
          m.id === messageId
            ? { ...m, deleted: true, body: "🚫 Message deleted", mediaUrl: null }
            : m
        );
        return { ...prev, [conversationId]: updated };
      });
      socket.emit("delete_message", { conversationId, messageId });
    },
    [user, socket]
  );

  const setTyping = useCallback(
    (conversationId: string, isTyping: boolean) => {
      socket?.emit("typing", { conversationId, isTyping });
    },
    [socket]
  );

  const markAsRead = useCallback(
    async (conversationId: string) => {
      if (!user) return;
      try {
        await api(`/conversations/${conversationId}/read`, {
          method: "POST",
          body: JSON.stringify({ userId: user.id }),
        });
        // Also emit socket per-message reads (lightweight)
        const arr = messagesByConv[conversationId] || [];
        const last = arr.filter((m) => m.senderId !== user.id).slice(-1)[0];
        if (last && socket) {
          socket.emit("mark_read", { conversationId, messageId: last.id });
        }
        setConversations((prev) =>
          prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
        );
      } catch {
        // ignore
      }
    },
    [user, socket, messagesByConv]
  );

  const joinConversation = useCallback(
    (id: string) => {
      socket?.emit("join_conversation", id);
    },
    [socket]
  );

  const leaveConversation = useCallback(
    (id: string) => {
      socket?.emit("leave_conversation", id);
    },
    [socket]
  );

  // Initial fetch when ready
  useEffect(() => {
    if (ready) {
      refreshConversations();
      refreshUsers();
    }
  }, [ready, refreshConversations, refreshUsers]);

  // Persist last seen counts
  useEffect(() => {
    if (user) {
      AsyncStorage.setItem("mbgramme_chat_last_seen", new Date().toISOString()).catch(() => {});
    }
  }, [user, conversations]);

  const value = useMemo<ChatContextType>(
    () => ({
      ready,
      socket,
      conversations,
      messagesByConv,
      typingByConv,
      onlineUserIds,
      users,
      refreshConversations,
      refreshUsers,
      loadMessages,
      startConversation,
      sendMessage,
      deleteMessage,
      setTyping,
      markAsRead,
      joinConversation,
      leaveConversation,
      activeConversationId,
      setActiveConversationId,
    }),
    [
      ready,
      socket,
      conversations,
      messagesByConv,
      typingByConv,
      onlineUserIds,
      users,
      refreshConversations,
      refreshUsers,
      loadMessages,
      startConversation,
      sendMessage,
      deleteMessage,
      setTyping,
      markAsRead,
      joinConversation,
      leaveConversation,
      activeConversationId,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextType {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used within ChatProvider");
  return ctx;
}
