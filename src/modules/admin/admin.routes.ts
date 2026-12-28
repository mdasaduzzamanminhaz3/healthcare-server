import { Router } from "express";
import { UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { analytics, auditLogs } from "./admin.controller.js";

const router = Router();

// GET /api/admin/analytics  (ADMIN only)
router.get(
  "/analytics",
  requireAuth,
  requireRoles(UserRole.ADMIN),
  analytics
);

// GET /api/audit-logs?entityType=lab_reports&action=LAB_REPORT_APPROVED
// (mounted separately in app.ts, ADMIN only, read-only: audit logs are
// append-only, there are no update/delete endpoints)
export const auditLogRouter = Router();
auditLogRouter.get(
  "/",
  requireAuth,
  requireRoles(UserRole.ADMIN),
  auditLogs
);

export default router;