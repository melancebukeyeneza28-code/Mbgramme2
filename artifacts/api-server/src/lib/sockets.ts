import type { Server as HttpServer } from "http";
import { Server as IOServer, type Socket } from "socket.io";
import { logger } from "./logger";
import { db } from "@workspace/db";
import {
  messagesTable,
  messageReadsTable,
  conversationsTable,
  conversationParticipantsTable,
  notificationsTable,
  usersTable,
} from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { nanoid } from "nanoid";

interface ReplyPreview {
  senderName: string;
  body: string;
}

interface ClientToServerEvents {
  register: (data: { userId: string; name: string; publicKey?: string }) => void;
  join_conversation: (conversationId: string) => void;
  leave_conversation: (conversationId: string) => void;
  send_message: (data: {
    conversationId: string;
    body: string;
    nonce?: string;
    kind?: "text" | "image" | "video" | "file";
    mediaUrl?: string;
    mediaName?: string;
    replyToId?: string;
    replyToPreview?: ReplyPreview | null;
  }, ack?: (resp: { ok: boolean; messageId?: string; error?: string }) => void) => void;
  typing: (data: { conversationId: string; isTyping: boolean }) => void;
  mark_read: (data: { conversationId: string; messageId: string }) => void;
  delete_message: (data: { conversationId: string; messageId: string }) => void;
  call_offer: (data: {
    toUserId: string;
    conversationId: string;
    fromName: string;
    kind: "audio" | "video";
    sdp: unknown;
  }) => void;
  call_answer: (data: { toUserId: string; conversationId: string; sdp: unknown }) => void;
  call_ice: (data: { toUserId: string; conversationId: string; candidate: unknown }) => void;
  call_end: (data: { toUserId: string; conversationId: string; reason?: string }) => void;
}

interface ServerToClientEvents {
  message: (msg: ServerMessage) => void;
  message_deleted: (data: { conversationId: string; messageId: string }) => void;
  typing: (data: { conversationId: string; userId: string; isTyping: boolean }) => void;
  presence: (data: { userId: string; online: boolean; lastSeen?: string }) => void;
  read_receipt: (data: { conversationId: string; messageId: string; userId: string; readAt: string }) => void;
  notification: (n: { id: string; type: string; title: string; body: string; refId?: string; createdAt: string }) => void;
  call_offer: (data: {
    fromUserId: string;
    fromName: string;
    conversationId: string;
    kind: "audio" | "video";
    sdp: unknown;
  }) => void;
  call_answer: (data: { fromUserId: string; conversationId: string; sdp: unknown }) => void;
  call_ice: (data: { fromUserId: string; conversationId: string; candidate: unknown }) => void;
  call_end: (data: { fromUserId: string; conversationId: string; reason?: string }) => void;
}

interface ServerMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  nonce: string | null;
  kind: string;
  mediaUrl: string | null;
  mediaName: string | null;
  replyToId: string | null;
  replyToPreview: ReplyPreview | null;
  createdAt: string;
}

type IO = IOServer<ClientToServerEvents, ServerToClientEvents>;
type IOSocket = Socket<ClientToServerEvents, ServerToClientEvents> & {
  data: { userId?: string; name?: string };
};

// userId -> Set of socket ids
const onlineUsers = new Map<string, Set<string>>();

function broadcastPresence(io: IO, userId: string, online: boolean, lastSeen?: string) {
  io.emit("presence", { userId, online, lastSeen });
}

export function attachSocketServer(httpServer: HttpServer): IO {
  const io: IO = new IOServer(httpServer, {
    path: "/api/socket.io",
    cors: { origin: "*" },
    maxHttpBufferSize: 20 * 1024 * 1024, // 20MB for media
  });
  _io = io;

  io.on("connection", (socket: IOSocket) => {
    logger.info({ id: socket.id }, "socket connected");

    socket.on("register", async (data) => {
      try {
        if (!data?.userId) return;
        socket.data.userId = data.userId;
        socket.data.name = data.name;

        // Upsert user
        await db
          .insert(usersTable)
          .values({
            id: data.userId,
            name: data.name || "User",
            username: data.userId,
            email: `${data.userId}@mbgramme.app`,
            publicKey: data.publicKey,
            online: true,
          })
          .onConflictDoUpdate({
            target: usersTable.id,
            set: {
              name: data.name || "User",
              publicKey: data.publicKey,
              online: true,
              lastSeen: new Date(),
            },
          });

        // Track online
        if (!onlineUsers.has(data.userId)) onlineUsers.set(data.userId, new Set());
        onlineUsers.get(data.userId)!.add(socket.id);

        // Join personal room for direct delivery
        socket.join(`user:${data.userId}`);

        // Broadcast presence
        broadcastPresence(io, data.userId, true);

        // Send list of currently online users to this socket
        const list = Array.from(onlineUsers.keys());
        for (const uid of list) {
          socket.emit("presence", { userId: uid, online: true });
        }
      } catch (err) {
        logger.error({ err }, "register error");
      }
    });

    socket.on("join_conversation", (conversationId) => {
      socket.join(`conv:${conversationId}`);
    });

    socket.on("leave_conversation", (conversationId) => {
      socket.leave(`conv:${conversationId}`);
    });

    socket.on("send_message", async (data, ack) => {
      try {
        const userId = socket.data.userId;
        if (!userId) {
          ack?.({ ok: false, error: "not registered" });
          return;
        }
        if (!data.conversationId || !data.body) {
          ack?.({ ok: false, error: "missing fields" });
          return;
        }

        const id = nanoid();
        const created = new Date();

        await db.insert(messagesTable).values({
          id,
          conversationId: data.conversationId,
          senderId: userId,
          body: data.body,
          nonce: data.nonce ?? null,
          kind: data.kind ?? "text",
          mediaUrl: data.mediaUrl ?? null,
          mediaName: data.mediaName ?? null,
          replyToId: data.replyToId ?? null,
          createdAt: created,
        });

        await db
          .update(conversationsTable)
          .set({ lastMessageAt: created })
          .where(eq(conversationsTable.id, data.conversationId));

        const msg: ServerMessage = {
          id,
          conversationId: data.conversationId,
          senderId: userId,
          body: data.body,
          nonce: data.nonce ?? null,
          kind: data.kind ?? "text",
          mediaUrl: data.mediaUrl ?? null,
          mediaName: data.mediaName ?? null,
          replyToId: data.replyToId ?? null,
          replyToPreview: data.replyToPreview ?? null,
          createdAt: created.toISOString(),
        };

        io.to(`conv:${data.conversationId}`).emit("message", msg);

        // Notify offline / not-in-room participants
        const participants = await db
          .select()
          .from(conversationParticipantsTable)
          .where(eq(conversationParticipantsTable.conversationId, data.conversationId));

        for (const p of participants) {
          if (p.userId === userId) continue;
          // Persist notification
          const nid = nanoid();
          const senderName = socket.data.name || "Someone";
          const preview =
            data.kind === "image"
              ? "📷 Photo"
              : data.kind === "video"
                ? "🎥 Video"
                : data.kind === "file"
                  ? `📎 ${data.mediaName || "File"}`
                  : "🔒 New message";
          await db.insert(notificationsTable).values({
            id: nid,
            userId: p.userId,
            type: "message",
            title: senderName,
            body: preview,
            refId: data.conversationId,
            read: false,
            createdAt: created,
          });
          io.to(`user:${p.userId}`).emit("notification", {
            id: nid,
            type: "message",
            title: senderName,
            body: preview,
            refId: data.conversationId,
            createdAt: created.toISOString(),
          });
        }

        ack?.({ ok: true, messageId: id });
      } catch (err) {
        logger.error({ err }, "send_message error");
        ack?.({ ok: false, error: "server error" });
      }
    });

    socket.on("typing", (data) => {
      const userId = socket.data.userId;
      if (!userId || !data?.conversationId) return;
      socket.to(`conv:${data.conversationId}`).emit("typing", {
        conversationId: data.conversationId,
        userId,
        isTyping: !!data.isTyping,
      });
    });

    socket.on("mark_read", async (data) => {
      try {
        const userId = socket.data.userId;
        if (!userId || !data?.messageId) return;
        const now = new Date();
        await db
          .insert(messageReadsTable)
          .values({ messageId: data.messageId, userId, readAt: now })
          .onConflictDoNothing();
        io.to(`conv:${data.conversationId}`).emit("read_receipt", {
          conversationId: data.conversationId,
          messageId: data.messageId,
          userId,
          readAt: now.toISOString(),
        });
      } catch (err) {
        logger.error({ err }, "mark_read error");
      }
    });

    socket.on("delete_message", async (data) => {
      try {
        const userId = socket.data.userId;
        if (!userId || !data?.messageId || !data?.conversationId) return;
        // Only the sender can delete their own message
        const existing = await db
          .select()
          .from(messagesTable)
          .where(eq(messagesTable.id, data.messageId))
          .limit(1);
        if (!existing[0] || existing[0].senderId !== userId) return;
        await db
          .update(messagesTable)
          .set({ deleted: true, body: "", mediaUrl: null })
          .where(eq(messagesTable.id, data.messageId));
        io.to(`conv:${data.conversationId}`).emit("message_deleted", {
          conversationId: data.conversationId,
          messageId: data.messageId,
        });
      } catch (err) {
        logger.error({ err }, "delete_message error");
      }
    });

    // --- Call signaling (relayed peer-to-peer) ---
    socket.on("call_offer", (data) => {
      const fromUserId = socket.data.userId;
      if (!fromUserId || !data?.toUserId) return;
      io.to(`user:${data.toUserId}`).emit("call_offer", {
        fromUserId,
        fromName: data.fromName || socket.data.name || "Unknown",
        conversationId: data.conversationId,
        kind: data.kind,
        sdp: data.sdp,
      });
    });

    socket.on("call_answer", (data) => {
      const fromUserId = socket.data.userId;
      if (!fromUserId || !data?.toUserId) return;
      io.to(`user:${data.toUserId}`).emit("call_answer", {
        fromUserId,
        conversationId: data.conversationId,
        sdp: data.sdp,
      });
    });

    socket.on("call_ice", (data) => {
      const fromUserId = socket.data.userId;
      if (!fromUserId || !data?.toUserId) return;
      io.to(`user:${data.toUserId}`).emit("call_ice", {
        fromUserId,
        conversationId: data.conversationId,
        candidate: data.candidate,
      });
    });

    socket.on("call_end", (data) => {
      const fromUserId = socket.data.userId;
      if (!fromUserId || !data?.toUserId) return;
      io.to(`user:${data.toUserId}`).emit("call_end", {
        fromUserId,
        conversationId: data.conversationId,
        reason: data.reason,
      });
    });

    socket.on("disconnect", async () => {
      const userId = socket.data.userId;
      if (!userId) return;
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(userId);
          const lastSeen = new Date();
          await db
            .update(usersTable)
            .set({ online: false, lastSeen })
            .where(eq(usersTable.id, userId));
          broadcastPresence(io, userId, false, lastSeen.toISOString());
        }
      }
    });
  });

  return io;
}

let _io: IO | null = null;
/** Call after attachSocketServer to get a reference usable by other modules */
export function getIo(): IO | null { return _io; }

export function getOnlineUserIds(): string[] {
  return Array.from(onlineUsers.keys());
}

// Re-export so routes can also notify
export { and };
