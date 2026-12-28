import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import { getAnalytics, listAuditLogs } from "./admin.service.js";

export async function analytics(
  _req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getAnalytics();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function auditLogs(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const logs = await listAuditLogs({
      entityType: req.query.entityType
        ? String(req.query.entityType)
        : undefined,
      action: req.query.action ? String(req.query.action) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    return res.status(200).json({ success: true, data: logs });
  } catch (err) {
    return next(err);
  }
}