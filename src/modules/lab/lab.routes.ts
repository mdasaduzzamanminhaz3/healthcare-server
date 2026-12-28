import { Router } from "express";
import { z } from "zod";
import { LabOrderStatus, UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import {
  createOrder,
  listOrders,
  patchStatus,
  submitReport,
  approveReport,
  getReport,
} from "./lab.controller.js";

const router = Router();

const createOrderSchema = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid().optional(),
  branchId: z.string().uuid(),
  testName: z.string().trim().min(2).max(150),
  price: z.number().min(0),
});

const statusSchema = z.object({
  status: z.enum([
    LabOrderStatus.ORDERED,
    LabOrderStatus.SAMPLE_COLLECTED,
    LabOrderStatus.IN_LAB_PROCESSING,
    LabOrderStatus.PENDING_APPROVAL,
    LabOrderStatus.APPROVED,
    LabOrderStatus.DELIVERED,
  ]),
});

const submitReportSchema = z.object({
  resultData: z.record(z.string(), z.unknown()),
  summaryNotes: z.string().trim().max(2000).optional(),
  revisionReason: z.string().trim().max(500).optional(),
});

// POST /api/lab/orders
router.post(
  "/orders",
  requireAuth,
  requireRoles(
    UserRole.RECEPTIONIST,
    UserRole.DOCTOR,
    UserRole.LAB_TECH,
    UserRole.ADMIN
  ),
  validate(createOrderSchema),
  createOrder
);

// GET /api/lab/orders?status=&branchId=
router.get("/orders", requireAuth, listOrders);

// PATCH /api/lab/orders/:id/status  (forward-only state machine)
router.patch(
  "/orders/:id/status",
  requireAuth,
  requireRoles(
    UserRole.LAB_TECH,
    UserRole.PATHOLOGIST,
    UserRole.RECEPTIONIST,
    UserRole.ADMIN
  ),
  validate(statusSchema),
  patchStatus
);

// POST /api/lab/orders/:id/report  (submit result -> PENDING_APPROVAL)
router.post(
  "/orders/:id/report",
  requireAuth,
  requireRoles(UserRole.LAB_TECH, UserRole.PATHOLOGIST, UserRole.ADMIN),
  validate(submitReportSchema),
  submitReport
);

// POST /api/lab/orders/:id/approve  (PATHOLOGIST or DOCTOR only)
router.post(
  "/orders/:id/approve",
  requireAuth,
  requireRoles(UserRole.PATHOLOGIST, UserRole.DOCTOR),
  approveReport
);

// GET /api/lab/orders/:id/report  (patients only after approval)
router.get("/orders/:id/report", requireAuth, getReport);

export default router;