import express from "express";
import { setupSwagger } from "./config/swagger.js";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";
import { requireAuth } from "./middlewares/auth.js";
import {issueToken, refreshToken, me} from "./modules/token/token.controller.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/errorHandler.js";
import branchRoutes from "./modules/branches/branch.routes.js";
import doctorRoutes from "./modules/doctors/doctor.routes.js";
import patientRoutes from "./modules/patients/patient.routes.js";
import appointmentRoutes from "./modules/appointments/appointment.routes.js";
import queueRoutes from "./modules/queue/queue.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import labRoutes from "./modules/lab/lab.routes.js";
import billingRoutes from "./modules/billing/billing.routes.js";
import adminRoutes, { auditLogRouter } from "./modules/admin/admin.routes.js";


const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  })
);

app.post("/api/auth/token", express.json(), issueToken);
app.post("/api/auth/refresh", express.json(), refreshToken);
app.get("/api/auth/me", requireAuth, me);

app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "healthcare-server",
    message: "Healthcare & Diagnostic Center API is running",
    docs: "/api-docs",
    health: "/health",
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", service: "healthcare-server" });
});
app.use("/api/branches", branchRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/queue", queueRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/lab", labRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/audit-logs", auditLogRouter);
setupSwagger(app);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;