import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  bookAppointment,
  listAppointments,
  cancelAppointment,
} from "./appointment.service.js";

export async function book(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const idempotencyKey =
      (req.headers["idempotency-key"] as string | undefined) || null;
    const { appointment, reused } = await bookAppointment(
      req.user!,
      req.body,
      idempotencyKey,
      req.ip ?? null
    );
    return res.status(reused ? 200 : 201).json({
      success: true,
      message: reused
        ? "Appointment already booked with this idempotency key"
        : "Appointment booked successfully",
      data: appointment,
    });
  } catch (err) {
    return next(err);
  }
}

export async function list(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const appointments = await listAppointments(req.user!, {
      date: req.query.date ? String(req.query.date) : undefined,
      doctorId: req.query.doctorId ? String(req.query.doctorId) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
    });
    return res.status(200).json({ success: true, data: appointments });
  } catch (err) {
    return next(err);
  }
}

export async function cancel(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const appointment = await cancelAppointment(
      req.user!,
      String(req.params.id),
      req.ip ?? null
    );
    return res.status(200).json({
      success: true,
      message: "Appointment cancelled",
      data: appointment,
    });
  } catch (err) {
    return next(err);
  }
}