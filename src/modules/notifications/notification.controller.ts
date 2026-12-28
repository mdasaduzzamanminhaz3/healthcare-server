import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  getMyNotifications,
  markNotificationRead,
} from "./notification.service.js";

export async function listMine(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getMyNotifications(req.user!.sub);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function markRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const notification = await markNotificationRead(
      req.user!.sub,
      String(req.params.id)
    );
    return res.status(200).json({ success: true, data: notification });
  } catch (err) {
    return next(err);
  }
}