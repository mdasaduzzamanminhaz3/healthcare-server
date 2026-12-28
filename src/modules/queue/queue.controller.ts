import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  checkInAppointment,
  getQueue,
  callNextPatient,
  updateQueueStatus,
} from "./queue.service.js";

function todayDhaka() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date()
  );
}

export async function checkIn(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await checkInAppointment(
      req.user!,
      String(req.params.appointmentId),
      req.ip ?? null
    );
    return res.status(200).json({
      success: true,
      message: "Patient checked in to the queue",
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getDoctorQueue(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const date = String(req.params.date || todayDhaka());
    const data = await getQueue(String(req.params.doctorId), date);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function callNext(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const date = String(req.body?.date || todayDhaka());
    const { called, summary } = await callNextPatient(
      req.user!,
      String(req.params.doctorId),
      date,
      req.ip ?? null
    );
    return res.status(200).json({
      success: true,
      message: called
        ? `Serial ${called.serialNumber} called`
        : "No patients waiting in the queue",
      data: { called, summary },
    });
  } catch (err) {
    return next(err);
  }
}

export async function patchStatus(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const entry = await updateQueueStatus(
      req.user!,
      String(req.params.id),
      req.body.status,
      req.ip ?? null
    );
    return res.status(200).json({ success: true, data: entry });
  } catch (err) {
    return next(err);
  }
}