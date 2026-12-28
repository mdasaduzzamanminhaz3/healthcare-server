import { asyncHandler, ok } from "../../utils/http.js";
import {
  searchPatients,
  getPatientHistory,
  updatePatient,
} from "./patient.service.js";

export const search = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) {
    return res
      .status(400)
      .json({ success: false, message: "q query is required" });
  }
  return ok(res, await searchPatients(q));
});

export const history = asyncHandler(async (req, res) => {
  return ok(res, await getPatientHistory(req.user!, String(req.params.id)));
});

export const update = asyncHandler(async (req, res) => {
  const updated = await updatePatient(
    req.user!,
    String(req.params.id),
    req.body,
    req.ip ?? null
  );
  return ok(res, updated);
});