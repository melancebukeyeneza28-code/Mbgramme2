import { Router } from "express";
import { randomUUID } from "node:crypto";
import { AccessToken, LiveKitAPI } from "livekit-server-sdk";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  ensureSupabaseProfile,
  supabaseAdmin as sb,
  supabaseReady,
  toSupabaseUuid,
} from "../lib/supabase.js";
import { getUserIdFromSessionToken } from "../lib/user-auth.js";
import { logger } from "../lib/logger.js";

const router = Router();
const STREAM_COLUMNS =
  "id,title,stream_url,is_live,price_to_unlock,created_at,stream_category,agent_assigned_id,stream_key_code";
const ROOM_PREFIX = "mbg_live_";

function liveKitConfiguration() {
  const url = process.env.LIVEKIT_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;

  const websocketUrl = url.startsWith("https://")
    ? url.replace(/^https:/, "wss:")
    : url.startsWith("http://")
      ? url.replace(/^http:/, "ws:")
      : url;
  const serverUrl = url.startsWith("wss://")
    ? url.replace(/^wss:/, "https:")
    : url.startsWith("ws://")
      ? url.replace(/^ws:/, "http:")
      : url;

  if (!/^wss?:\/\//.test(websocketUrl) || !/^https?:\/\//.test(serverUrl)) return null;
  return { websocketUrl, serverUrl, apiKey, apiSecret };
}

function liveKitApi(config: NonNullable<ReturnType<typeof liveKitConfiguration>>) {
  return new LiveKitAPI({
    host: config.serverUrl,
    apiKey: config.apiKey,
    secret: config.apiSecret,
  });
}

function userIdFromRequest(req: { headers: { authorization?: string } }) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) return undefined;
  return getUserIdFromSessionToken(authorization.slice("Bearer ".length));
}

async function authenticatedUser(req: { headers: { authorization?: string } }) {
  const userId = userIdFromRequest(req);
  if (!userId) return undefined;
  const [user] = await db.select({
    id: usersTable.id,
    name: usersTable.name,
    email: usersTable.email,
  }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  return user;
}

async function findStream(streamId: string) {
  const { data, error } = await sb
    .from("streams")
    .select(STREAM_COLUMNS)
    .eq("id", streamId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function roomNameFromStream(stream: { stream_key_code?: string | null; stream_url?: string | null }) {
  const roomName = stream.stream_key_code ?? "";
  return roomName.startsWith(ROOM_PREFIX) && stream.stream_url === `livekit://${roomName}`
    ? roomName
    : undefined;
}

function denyUnauthenticated(res: any) {
  res.status(401).json({ error: "Sign in again to use live streaming." });
}

function unavailable(res: any) {
  res.status(503).json({ error: "Live streaming is not configured yet." });
}

router.get("/streams", async (req, res) => {
  try {
    const user = await authenticatedUser(req);
    if (!user) { denyUnauthenticated(res); return; }
    if (!supabaseReady) {
      res.status(503).json({ error: "Live stream storage is unavailable." });
      return;
    }
    const config = liveKitConfiguration();
    if (!config) { unavailable(res); return; }

    const { data, error } = await sb
      .from("streams")
      .select(STREAM_COLUMNS)
      .eq("is_live", true)
      .like("stream_key_code", `${ROOM_PREFIX}%`)
      .order("created_at", { ascending: false });
    if (error) {
      logger.error({ error: error.message }, "Could not list live streams");
      res.status(500).json({ error: "Could not load live streams." });
      return;
    }

    const rows = data ?? [];
    if (!rows.length) { res.json({ streams: [] }); return; }

    const roomNames = rows.map((row: any) => roomNameFromStream(row)).filter(Boolean) as string[];
    const liveKit = liveKitApi(config);
    const activeRooms = await liveKit.room.listRooms(roomNames);
    const activeRoomNames = new Set<string>();
    for (const room of activeRooms) {
      const participants = await liveKit.room.listParticipants(room.name);
      const hostIsConnected = participants.some(
        (participant) => participant.attributes?.mbgRole === "host",
      );
      if (hostIsConnected) {
        activeRoomNames.add(room.name);
      } else {
        await liveKit.room.deleteRoom(room.name).catch((error) => {
          logger.warn({ error, roomName: room.name }, "Could not close a live room without its host");
        });
      }
    }
    const visible = rows.filter((row: any) => {
      const roomName = roomNameFromStream(row);
      return Boolean(roomName && activeRoomNames.has(roomName));
    });
    const staleIds = rows
      .filter((row: any) => {
        const roomName = roomNameFromStream(row);
        return !roomName || !activeRoomNames.has(roomName);
      })
      .map((row: any) => row.id);

    if (staleIds.length) {
      await sb.from("streams").update({ is_live: false }).in("id", staleIds);
    }
    res.json({ streams: visible });
  } catch (error) {
    logger.error({ error }, "Live stream list failed");
    res.status(503).json({ error: "Could not connect to the live service." });
  }
});

router.post("/streams/start", async (req, res) => {
  try {
    const user = await authenticatedUser(req);
    if (!user) { denyUnauthenticated(res); return; }
    if (!supabaseReady) {
      res.status(503).json({ error: "Live stream storage is unavailable." });
      return;
    }
    const config = liveKitConfiguration();
    if (!config) { unavailable(res); return; }

    const { title, category } = req.body as { title?: string; category?: string };
    const cleanTitle = title?.trim();
    if (!cleanTitle || cleanTitle.length > 120) {
      res.status(400).json({ error: "Enter a live title of 1 to 120 characters." });
      return;
    }

    const ownerId = toSupabaseUuid(user.id);
    if (!ownerId) {
      res.status(400).json({ error: "This account cannot start a live stream." });
      return;
    }
    await ensureSupabaseProfile(user.id, { fullName: user.name, email: user.email });

    const roomName = `${ROOM_PREFIX}${randomUUID().replace(/-/g, "")}`;
    const { data, error } = await sb
      .from("streams")
      .insert({
        title: cleanTitle,
        stream_category: category?.trim().slice(0, 40) || "General",
        is_live: false,
        price_to_unlock: 0,
        agent_assigned_id: ownerId,
        stream_key_code: roomName,
        stream_url: `livekit://${roomName}`,
      })
      .select(STREAM_COLUMNS)
      .single();

    if (error) {
      logger.error({ error: error.message }, "Could not create live stream record");
      res.status(500).json({ error: "Could not create the live stream." });
      return;
    }
    res.status(201).json({ stream: data });
  } catch (error) {
    logger.error({ error }, "Live stream creation failed");
    res.status(500).json({ error: "Could not create the live stream." });
  }
});

router.post("/streams/:id/token", async (req, res) => {
  try {
    const user = await authenticatedUser(req);
    if (!user) { denyUnauthenticated(res); return; }
    const config = liveKitConfiguration();
    if (!config) { unavailable(res); return; }
    if (!supabaseReady) {
      res.status(503).json({ error: "Live stream storage is unavailable." });
      return;
    }

    const role = (req.body as { role?: string }).role;
    if (role !== "host" && role !== "viewer") {
      res.status(400).json({ error: "role must be host or viewer." });
      return;
    }
    const stream = await findStream(req.params["id"]!);
    if (!stream) { res.status(404).json({ error: "Live stream not found." }); return; }
    const roomName = roomNameFromStream(stream);
    if (!roomName) { res.status(409).json({ error: "This is not a LiveKit stream." }); return; }

    const ownerId = toSupabaseUuid(user.id);
    const isOwner = Boolean(ownerId && stream.agent_assigned_id === ownerId);
    if (role === "host" && !isOwner) {
      res.status(403).json({ error: "Only the stream owner can broadcast." });
      return;
    }
    if (role === "viewer" && (!stream.is_live || isOwner)) {
      res.status(409).json({ error: "This live stream is not available to watch." });
      return;
    }
    if (role === "viewer") {
      const liveKit = liveKitApi(config);
      const rooms = await liveKit.room.listRooms([roomName]);
      const hasHost = rooms.some((room) => room.name === roomName)
        && (await liveKit.room.listParticipants(roomName)).some(
          (participant) => participant.attributes?.mbgRole === "host",
        );
      if (!hasHost) {
        await sb.from("streams").update({ is_live: false }).eq("id", stream.id);
        await liveKit.room.deleteRoom(roomName).catch(() => {});
        res.status(409).json({ error: "This live stream has ended." });
        return;
      }
    }

    const accessToken = new AccessToken(config.apiKey, config.apiSecret, {
      identity: `${user.id}-${randomUUID().slice(0, 8)}`,
      name: user.name,
      ttl: "2h",
      attributes: {
        mbgRole: role,
        mbgUserId: user.id,
        mbgStreamId: stream.id,
      },
    });
    accessToken.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: role === "host",
      canSubscribe: true,
    });
    res.json({
      serverUrl: config.websocketUrl,
      token: await accessToken.toJwt(),
      roomName,
    });
  } catch (error) {
    logger.error({ error }, "Could not create LiveKit access token");
    res.status(503).json({ error: "Could not connect to the live service." });
  }
});

router.post("/streams/:id/activate", async (req, res) => {
  try {
    const user = await authenticatedUser(req);
    if (!user) { denyUnauthenticated(res); return; }
    if (!supabaseReady) {
      res.status(503).json({ error: "Live stream storage is unavailable." });
      return;
    }
    const config = liveKitConfiguration();
    if (!config) { unavailable(res); return; }
    const stream = await findStream(req.params["id"]!);
    if (!stream) { res.status(404).json({ error: "Live stream not found." }); return; }
    const roomName = roomNameFromStream(stream);
    if (!roomName || stream.agent_assigned_id !== toSupabaseUuid(user.id)) {
      res.status(403).json({ error: "Only the stream owner can start this broadcast." });
      return;
    }
    const liveKit = liveKitApi(config);
    const rooms = await liveKit.room.listRooms([roomName]);
    const hostParticipant = rooms.some((room) => room.name === roomName)
      && (await liveKit.room.listParticipants(roomName)).some(
        (participant) =>
          participant.attributes?.mbgRole === "host"
          && participant.attributes?.mbgUserId === user.id,
      );
    if (!hostParticipant) {
      res.status(409).json({ error: "Camera and microphone have not connected to the live room." });
      return;
    }
    const { error } = await sb.from("streams").update({ is_live: true }).eq("id", stream.id);
    if (error) {
      logger.error({ error: error.message, streamId: stream.id }, "Could not activate live stream");
      res.status(500).json({ error: "Could not publish the live stream." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    logger.error({ error }, "Live stream activation failed");
    res.status(503).json({ error: "Could not connect to the live service." });
  }
});

router.post("/streams/:id/end", async (req, res) => {
  try {
    const user = await authenticatedUser(req);
    if (!user) { denyUnauthenticated(res); return; }
    if (!supabaseReady) {
      res.status(503).json({ error: "Live stream storage is unavailable." });
      return;
    }
    const stream = await findStream(req.params["id"]!);
    if (!stream) { res.status(404).json({ error: "Live stream not found." }); return; }
    const roomName = roomNameFromStream(stream);
    if (!roomName || stream.agent_assigned_id !== toSupabaseUuid(user.id)) {
      res.status(403).json({ error: "Only the stream owner can end this broadcast." });
      return;
    }

    const config = liveKitConfiguration();
    if (config) {
      try {
        await liveKitApi(config).room.deleteRoom(roomName);
      } catch (error) {
        logger.warn({ error, streamId: stream.id }, "LiveKit room was already closed or unavailable");
      }
    }
    const { error } = await sb.from("streams").update({ is_live: false }).eq("id", stream.id);
    if (error) {
      logger.error({ error: error.message, streamId: stream.id }, "Could not end live stream record");
      res.status(500).json({ error: "Could not end the live stream." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    logger.error({ error }, "Could not end live stream");
    res.status(500).json({ error: "Could not end the live stream." });
  }
});

export default router;
