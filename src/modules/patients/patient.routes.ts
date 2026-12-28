import { Router } from "express";
import { z } from "zod";
import { UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import { search, history, update } from "./patient.controller.js";

const router = Router();

const STAFF_ROLES = [
  UserRole.ADMIN,
  UserRole.RECEPTIONIST,
  UserRole.DOCTOR,
  UserRole.LAB_TECH,
  UserRole.PATHOLOGIST,
];

const updatePatientSchema = z.object({
  version: z.number().int().min(1),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  dateOfBirth: z.string().date().nullable().optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).nullable().optional(),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .nullable()
    .optional(),
});

// GET /api/patients/search?q=karim  (staff only, unified across branches)
router.get("/search", requireAuth, requireRoles(...STAFF_ROLES), search);

// GET /api/patients/:id/history
router.get("/:id/history", requireAuth, history);

// PATCH /api/patients/:id  (optimistic locking via version)
router.patch(
  "/:id",
  requireAuth,
  requireRoles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.PATIENT),
  validate(updatePatientSchema),
  update
);

export default router;