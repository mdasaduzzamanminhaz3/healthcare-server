import { Router } from "express";
import { z } from "zod";
import { QueueStatus, UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import {
  checkIn,
  getDoctorQueue,
  callNext,
  patchStatus,
} from "./queue.controller.js";

const router = Router();

const callNextSchema = z.object({
  date: z.string().date().optional(),
});

const queueStatusSchema = z.object({
  status: z.enum([
    QueueStatus.WAITING,
    QueueStatus.CALLED,
    QueueStatus.IN_CONSULTATION,
    QueueStatus.SKIPPED,
    QueueStatus.DONE,
  ]),
});

// POST /api/queue/check-in/:appointmentId  (reception)
router.post(
  "/check-in/:appointmentId",
  requireAuth,
  requireRoles(UserRole.RECEPTIONIST, UserRole.ADMIN),
  checkIn
);

// GET /api/queue/:doctorId/:date  (also the polling fallback for Socket.io)
router.get("/:doctorId/:date", requireAuth, getDoctorQueue);

// POST /api/queue/:doctorId/call-next  (doctor)
router.post(
  "/:doctorId/call-next",
  requireAuth,
  requireRoles(UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.ADMIN),
  validate(callNextSchema),
  callNext
);

// PATCH /api/queue/:id/status
router.patch(
  "/:id/status",
  requireAuth,
  requireRoles(UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.ADMIN),
  validate(queueStatusSchema),
  patchStatus
);

export default router;