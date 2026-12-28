import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  listDoctors,
  getDoctorSlots,
  updateDoctorSchedule,
} from "./doctor.service.js";

export async function getDoctors(
  _req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const doctors = await listDoctors();
    return res.status(200).json({ success: true, data: doctors });
  } catch (err) {
    return next(err);
  }
}

export async function getSlots(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const date = String(req.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        success: false,
        message: "date query is required in YYYY-MM-DD format",
      });
    }
    const data = await getDoctorSlots(String(req.params.id), date);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function patchSchedule(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await updateDoctorSchedule(
      req.user!,
      String(req.params.id),
      req.body,
      req.ip ?? null
    );
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}