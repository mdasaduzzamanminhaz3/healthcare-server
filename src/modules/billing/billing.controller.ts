import { asyncHandler, ok } from "../../utils/http.js";
import {
  createInvoice,
  listInvoices,
  getInvoice,
  addTransaction,
  getBillingSummary,
} from "./billing.service.js";

export const create = asyncHandler(async (req, res) => {
  const invoice = await createInvoice(req.user!, req.body, req.ip ?? null);
  return ok(res, invoice, { status: 201, message: "Invoice created" });
});

export const list = asyncHandler(async (req, res) => {
  const invoices = await listInvoices(req.user!, {
    status: req.query.status ? String(req.query.status) : undefined,
    branchId: req.query.branchId ? String(req.query.branchId) : undefined,
  });
  return ok(res, invoices);
});

export const getOne = asyncHandler(async (req, res) => {
  return ok(res, await getInvoice(req.user!, String(req.params.id)));
});

export const addTxn = asyncHandler(async (req, res) => {
  const data = await addTransaction(
    req.user!,
    String(req.params.id),
    req.body,
    req.ip ?? null
  );
  return ok(res, data, { status: 201, message: "Transaction recorded" });
});

export const summary = asyncHandler(async (_req, res) => {
  return ok(res, await getBillingSummary());
});