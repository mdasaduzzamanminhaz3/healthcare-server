import { Router } from "express";
import { z } from "zod";
import { UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import { book, list, cancel } from "./appointment.controller.js";

const router = Router();

const bookAppointmentSchema = z.object({
  patientId: z.string().uuid().optional(),
  doctorId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  appointmentDate: z.string().date(),
  slotTime: z.string().regex(/^\d{2}:\d{2}$/),
});

// POST /api/appointments  (send Idempotency-Key header to prevent duplicates)
router.post(
  "/",
  requireAuth,
  requireRoles(UserRole.PATIENT, UserRole.RECEPTIONIST),
  validate(bookAppointmentSchema),
  book
);

// GET /api/appointments?date=YYYY-MM-DD&doctorId=&status=
router.get(
  "/",
  requireAuth,
  requireRoles(UserRole.PATIENT, UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.ADMIN),
  list
);

// PATCH /api/appointments/:id/cancel
router.patch(
  "/:id/cancel",
  requireAuth,
  requireRoles(UserRole.PATIENT, UserRole.RECEPTIONIST, UserRole.DOCTOR),
  cancel
);

export default router;