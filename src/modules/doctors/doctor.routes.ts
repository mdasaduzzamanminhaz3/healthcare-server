import { Router } from "express";
import { z } from "zod";
import { UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import {
  getDoctors,
  getSlots,
  patchSchedule,
} from "./doctor.controller.js";

const router = Router();

const scheduleSchema = z.object({
  dayOfWeek: z.enum([
    "SUNDAY",
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
  ]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  slotDurationMins: z.number().int().min(5).max(120).default(15),
  isAvailable: z.boolean().default(true),
  branchId: z.string().uuid().optional(),
}).refine((data) => data.endTime > data.startTime, {
  message: "endTime must be after startTime",
  path: ["endTime"],
});

// GET /api/doctors  (public)
router.get("/", getDoctors);

// GET /api/doctors/:id/slots?date=YYYY-MM-DD  (public)
router.get("/:id/slots", getSlots);

// PATCH /api/doctors/:id/schedule
router.patch(
  "/:id/schedule",
  requireAuth,
  requireRoles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.DOCTOR),
  validate(scheduleSchema),
  patchSchedule
);

export default router;