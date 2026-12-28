import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  createLabOrder,
  listLabOrders,
  updateLabOrderStatus,
  submitLabReport,
  approveLabReport,
  getLabReport,
} from "./lab.service.js";

export async function createOrder(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const order = await createLabOrder(req.user!, req.body, req.ip ?? null);
    return res.status(201).json({
      success: true,
      message: "Lab order created",
      data: order,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listOrders(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const orders = await listLabOrders(req.user!, {
      status: req.query.status ? String(req.query.status) : undefined,
      branchId: req.query.branchId ? String(req.query.branchId) : undefined,
    });
    return res.status(200).json({ success: true, data: orders });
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
    const order = await updateLabOrderStatus(
      req.user!,
      String(req.params.id),
      req.body.status,
      req.ip ?? null
    );
    return res.status(200).json({ success: true, data: order });
  } catch (err) {
    return next(err);
  }
}

export async function submitReport(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await submitLabReport(
      req.user!,
      String(req.params.id),
      req.body,
      req.ip ?? null
    );
    return res.status(201).json({
      success: true,
      message: "Report submitted for pathologist approval",
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function approveReport(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await approveLabReport(
      req.user!,
      String(req.params.id),
      req.ip ?? null
    );
    return res.status(200).json({
      success: true,
      message: "Report approved",
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getReport(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getLabReport(req.user!, String(req.params.id));
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}