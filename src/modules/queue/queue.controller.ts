import { asyncHandler, ok } from "../../utils/http.js";
import { isUuid } from "../../utils/validation.js";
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

export const checkIn = asyncHandler(async (req, res) => {
  const data = await checkInAppointment(
    req.user!,
    String(req.params.appointmentId),
    req.ip ?? null
  );
  return ok(res, data, { message: "Patient checked in to the queue" });
});

export const getDoctorQueue = asyncHandler(async (req, res) => {
  if (!isUuid(String(req.params.doctorId))) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid doctor id" });
  }
  const date = String(req.params.date || todayDhaka());
  return ok(
    res,
    await getQueue(String(req.params.doctorId), date, req.user ?? null)
  );
});

export const callNext = asyncHandler(async (req, res) => {
  const date = String(req.body?.date || todayDhaka());
  const { called, summary } = await callNextPatient(
    req.user!,
    String(req.params.doctorId),
    date,
    req.ip ?? null
  );
  return ok(res, { called, summary }, {
    message: called
      ? `Serial ${called.serialNumber} called`
      : "No patients waiting in the queue",
  });
});

export const patchStatus = asyncHandler(async (req, res) => {
  const entry = await updateQueueStatus(
    req.user!,
    String(req.params.id),
    req.body.status,
    req.ip ?? null
  );
  return ok(res, entry);
});