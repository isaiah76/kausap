import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Emitter } from "@socket.io/redis-emitter";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma.js";
import { JWT_SECRET, TokenPayload } from "./jwt.js";
import { SESSION_COOKIE, readCookie } from "./session.js";
import { allowedOrigins } from "./corsOrigins.js";
import { redisConnection } from "../queues/messageQueue.js";

let io: Server | null = null;
let redisEmitter: Emitter | null = null;

function getEmitter(): Emitter | null {
  if (process.env.NODE_ENV === "test" || process.env.SOCKET_REDIS_ADAPTER === "false") {
    return null;
  }
  if (!redisEmitter) {
    redisEmitter = new Emitter(redisConnection);
  }
  return redisEmitter;
}

export function initSocket(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  if (process.env.NODE_ENV !== "test" && process.env.SOCKET_REDIS_ADAPTER !== "false") {
    const pubClient = redisConnection.duplicate();
    const subClient = redisConnection.duplicate();
    pubClient.on("error", (err) => console.error("[Socket.IO Redis Pub]", err));
    subClient.on("error", (err) => console.error("[Socket.IO Redis Sub]", err));
    io.adapter(createAdapter(pubClient, subClient));
  }

  // Authenticate socket connections using JWT
  io.use(async (socket: Socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace("Bearer ", "") ||
      readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);

    if (!token) {
      return next(new Error("Authentication token missing"));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;

      // Same DB check as requireAuth: a removed member's token still has a
      // valid signature but a stale workspaceId.
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { workspaceId: true, tokenVersion: true },
      });
      if (
        !user ||
        user.workspaceId !== decoded.workspaceId ||
        user.tokenVersion !== (decoded.tv ?? 0)
      ) {
        return next(new Error("Invalid authentication token"));
      }

      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error("Invalid authentication token"));
    }
  });

  io.on("connection", async (socket) => {
    const workspaceId = socket.data.user?.workspaceId;
    socket.join(`user:${socket.data.user.userId}`);

    if (workspaceId) {
      // 1. Join user's workspace room
      socket.join(`workspace:${workspaceId}`);
      console.log(`🔌 Socket connected: ${socket.id} (Workspace: ${workspaceId})`);

      // 2. Automatically join rooms for all Facebook pages connected to this workspace
      try {
        const pages = await prisma.connectedPage.findMany({
          where: { workspaceId },
          select: { id: true, pageId: true },
        });

        for (const p of pages) {
          socket.join(`page:${p.pageId}`); // Meta numeric Page ID
          socket.join(`page:${p.id}`); // Database internal UUID
        }
      } catch (err) {
        console.error("Failed to auto-join page socket rooms:", err);
      }
    }

    // Dynamic join event for newly connected pages.
    // Verify the page actually belongs to this socket's workspace before
    // joining — otherwise any authenticated user could pass an arbitrary
    // pageId and eavesdrop on another workspace's live conversations.
    socket.on("join_page", async (pageId: string) => {
      if (!pageId) return;
      const socketWorkspaceId = socket.data.user?.workspaceId;
      if (!socketWorkspaceId) return;

      try {
        const page = await prisma.connectedPage.findFirst({
          where: {
            workspaceId: socketWorkspaceId,
            OR: [{ pageId }, { id: pageId }],
          },
          select: { id: true },
        });

        if (!page) return; // not this workspace's page — ignore silently

        socket.join(`page:${pageId}`);
      } catch (err) {
        console.error("Failed to verify page ownership for join_page:", err);
      }
    });

    socket.on("disconnect", () => {
      console.log(`🔌 Socket disconnected: ${socket.id}`);
    });
  });

  return io;
}

/**
 * Broadcasts to everyone viewing a Page and everyone in its workspace. One
 * chained emit delivers once per socket even when it sits in both rooms.
 */
export function emitToPageAndWorkspace(
  pageId: string,
  workspaceId: string,
  event: string,
  data: any,
) {
  const target = io ?? getEmitter();
  target?.to(`page:${pageId}`).to(`workspace:${workspaceId}`).emit(event, data);
}

/** Kicks a user's live sockets, e.g. after removal from a workspace. */
export function disconnectUserSockets(userId: string) {
  const target = io ?? getEmitter();
  target?.in(`user:${userId}`).disconnectSockets(true);
}
