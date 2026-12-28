import { Router, Response, NextFunction } from "express";
import { AppDataSource } from "../../config/data-source.js";
import { Branch } from "../../entities/Branch.js";
import { AuthRequest } from "../../middlewares/auth.js";

const router = Router();

// GET /api/branches  (public: patients need branch list before booking)
router.get("/", async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const branches = await AppDataSource.getRepository(Branch).find({
      order: { name: "ASC" },
    });
    return res.status(200).json({ success: true, data: branches });
  } catch (err) {
    return next(err);
  }
});

export default router;