import { asyncHandler, ok } from "../../utils/http.js";
import { getAnalytics, listAuditLogs } from "./admin.service.js";

export const analytics = asyncHandler(async (_req, res) => {
  return ok(res, await getAnalytics());
});

export const auditLogs = asyncHandler(async (req, res) => {
  const logs = await listAuditLogs({
    entityType: req.query.entityType
      ? String(req.query.entityType)
      : undefined,
    action: req.query.action ? String(req.query.action) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  return ok(res, logs);
});