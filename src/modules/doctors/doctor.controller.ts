import { asyncHandler, ok } from "../../utils/http.js";
import { isUuid } from "../../utils/validation.js";
import {
  listDoctors,
  getDoctorSlots,
  updateDoctorSchedule,
} from "./doctor.service.js";

export const getDoctors = asyncHandler(async (_req, res) => {
  return ok(res, await listDoctors());
});

export const getSlots = asyncHandler(async (req, res) => {
  if (!isUuid(String(req.params.id))) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid doctor id" });
  }
  const date = String(req.query.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      success: false,
      message: "date query is required in YYYY-MM-DD format",
    });
  }
  return ok(res, await getDoctorSlots(String(req.params.id), date));
});

export const patchSchedule = asyncHandler(async (req, res) => {
  if (!isUuid(String(req.params.id))) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid doctor id" });
  }
  const data = await updateDoctorSchedule(
    req.user!,
    String(req.params.id),
    req.body,
    req.ip ?? null
  );
  return ok(res, data);
});