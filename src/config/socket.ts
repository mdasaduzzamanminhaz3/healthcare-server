import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { verifyAccessToken } from "../modules/(auth)/jwt.js";

let io: Server | null = null;

export function queueRoom(doctorId: string, date: string) {
  return `doctor:${doctorId}:${date}`;
}

export function initSocket(server: HttpServer) {
  io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:3000",
      credentials: true,
    },
  });

  // Clients connect with their JWT access token:
  // io(url, { auth: { token: accessToken } })
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next(new Error("Missing access token"));
    }
    try {
      socket.data.user = verifyAccessToken(token);
      return next();
    } catch {
      return next(new Error("Token expired or invalid"));
    }
  });

  io.on("connection", (socket) => {
    socket.on(
      "queue:join",
      (payload: { doctorId?: string; date?: string }) => {
        const role = socket.data.user?.role;
        if (
          payload?.doctorId &&
          payload?.date &&
          ["PATIENT", "DOCTOR", "RECEPTIONIST", "ADMIN"].includes(role)
        ) {
          socket.join(queueRoom(payload.doctorId, payload.date));
        }
      }
    );

    socket.on(
      "queue:leave",
      (payload: { doctorId?: string; date?: string }) => {
        if (payload?.doctorId && payload?.date) {
          socket.leave(queueRoom(payload.doctorId, payload.date));
        }
      }
    );
  });

  return io;
}

export function emitQueueUpdated(
  doctorId: string,
  date: string,
  payload: unknown | ((user: { sub: string; role: string }) => unknown)
) {
  if (!io) return;
  const room = queueRoom(doctorId, date);
  if (typeof payload !== "function") {
    io.to(room).emit("queue:updated", payload);
    return;
  }
  // Role-aware payload (queue privacy): build it per connected user.
  void io
    .in(room)
    .fetchSockets()
    .then((sockets) => {
      for (const socket of sockets) {
        socket.emit("queue:updated", payload(socket.data.user));
      }
    })
    .catch((err) => console.error("Queue broadcast failed:", err));
}