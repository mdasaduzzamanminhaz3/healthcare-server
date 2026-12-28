import { asyncHandler, ok } from "../../utils/http.js";
import {
  createLabOrder,
  listLabOrders,
  updateLabOrderStatus,
  submitLabReport,
  approveLabReport,
  getLabReport,
} from "./lab.service.js";

export const createOrder = asyncHandler(async (req, res) => {
  const order = await createLabOrder(req.user!, req.body, req.ip ?? null);
  return ok(res, order, { status: 201, message: "Lab order created" });
});

export const listOrders = asyncHandler(async (req, res) => {
  const orders = await listLabOrders(req.user!, {
    status: req.query.status ? String(req.query.status) : undefined,
    branchId: req.query.branchId ? String(req.query.branchId) : undefined,
  });
  return ok(res, orders);
});

export const patchStatus = asyncHandler(async (req, res) => {
  const order = await updateLabOrderStatus(
    req.user!,
    String(req.params.id),
    req.body.status,
    req.ip ?? null
  );
  return ok(res, order);
});

export const submitReport = asyncHandler(async (req, res) => {
  const data = await submitLabReport(
    req.user!,
    String(req.params.id),
    req.body,
    req.ip ?? null
  );
  return ok(res, data, {
    status: 201,
    message: "Report submitted for pathologist approval",
  });
});

export const approveReport = asyncHandler(async (req, res) => {
  const data = await approveLabReport(
    req.user!,
    String(req.params.id),
    req.ip ?? null
  );
  return ok(res, data, { message: "Report approved" });
});

export const getReport = asyncHandler(async (req, res) => {
  return ok(res, await getLabReport(req.user!, String(req.params.id)));
});