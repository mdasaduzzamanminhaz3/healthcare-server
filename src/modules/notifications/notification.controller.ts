import { asyncHandler, ok } from "../../utils/http.js";
import {
  getMyNotifications,
  markNotificationRead,
} from "./notification.service.js";

export const listMine = asyncHandler(async (req, res) => {
  return ok(res, await getMyNotifications(req.user!.sub));
});

export const markRead = asyncHandler(async (req, res) => {
  const notification = await markNotificationRead(
    req.user!.sub,
    String(req.params.id)
  );
  return ok(res, notification);
});