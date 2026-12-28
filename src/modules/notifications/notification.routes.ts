import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { listMine, markRead } from "./notification.controller.js";

const router = Router();

// GET /api/notifications  (my notifications + unread count)
router.get("/", requireAuth, listMine);

// PATCH /api/notifications/:id/read
router.patch("/:id/read", requireAuth, markRead);

export default router;