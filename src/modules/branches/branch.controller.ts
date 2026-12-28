import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import { getAllBranches } from "./branch.service.js";

export async function listBranches(
  _req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const branches = await getAllBranches();
    return res.status(200).json({ success: true, data: branches });
  } catch (err) {
    return next(err);
  }
}