import { Response, NextFunction } from "express";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  createInvoice,
  listInvoices,
  getInvoice,
  addTransaction,
  getBillingSummary,
} from "./billing.service.js";

export async function create(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const invoice = await createInvoice(req.user!, req.body, req.ip ?? null);
    return res.status(201).json({
      success: true,
      message: "Invoice created",
      data: invoice,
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
    const invoices = await listInvoices(req.user!, {
      status: req.query.status ? String(req.query.status) : undefined,
      branchId: req.query.branchId ? String(req.query.branchId) : undefined,
    });
    return res.status(200).json({ success: true, data: invoices });
  } catch (err) {
    return next(err);
  }
}

export async function getOne(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getInvoice(req.user!, String(req.params.id));
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}

export async function addTxn(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await addTransaction(
      req.user!,
      String(req.params.id),
      req.body,
      req.ip ?? null
    );
    return res.status(201).json({
      success: true,
      message: "Transaction recorded",
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function summary(
  _req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getBillingSummary();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
}