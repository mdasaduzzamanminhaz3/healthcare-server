import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  searchPatients,
  getPatientHistory,
  updatePatient,
} from "./patient.service.js";

export async function search(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const q = String(req.query.q || "").trim();
    if (!q) {
      return res
        .status(400)
        .json({ success: false, message: "q query is required" });
    }
    const patients = await searchPatients(q);
    return res.status(200).json({ success: true, data: patients });
  } catch (err) {
    return next(err);
  }
}

export async function history(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getPatientHistory(req.user!, String(req.params.id));
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function update(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const updated = await updatePatient(
      req.user!,
      String(req.params.id),
      req.body,
      req.ip ?? null
    );
    return res.status(200).json({ success: true, data: updated });
  } catch (err) {
    return next(err);
  }
}