import { asyncHandler, ok } from "../../utils/http.js";
import {
  bookAppointment,
  listAppointments,
  cancelAppointment,
} from "./appointment.service.js";

export const book = asyncHandler(async (req, res) => {
  const idempotencyKey =
    (req.headers["idempotency-key"] as string | undefined) || null;
  const { appointment, reused } = await bookAppointment(
    req.user!,
    req.body,
    idempotencyKey,
    req.ip ?? null
  );
  return ok(res, appointment, {
    status: reused ? 200 : 201,
    message: reused
      ? "Appointment already booked with this idempotency key"
      : "Appointment booked successfully",
  });
});

export const list = asyncHandler(async (req, res) => {
  const appointments = await listAppointments(req.user!, {
    date: req.query.date ? String(req.query.date) : undefined,
    doctorId: req.query.doctorId ? String(req.query.doctorId) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });
  return ok(res, appointments);
});

export const cancel = asyncHandler(async (req, res) => {
  const appointment = await cancelAppointment(
    req.user!,
    String(req.params.id),
    req.ip ?? null
  );
  return ok(res, appointment, { message: "Appointment cancelled" });
});