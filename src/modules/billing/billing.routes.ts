import { Router } from "express";
import { z } from "zod";
import { TransactionType, UserRole } from "../../entities/enums.js";
import { requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import { create, list, getOne, addTxn, summary } from "./billing.controller.js";

const router = Router();

const createInvoiceSchema = z.object({
  patientId: z.string().uuid(),
  branchId: z.string().uuid(),
  totalAmount: z.number().positive(),
});

const addTransactionSchema = z.object({
  type: z.enum([
    TransactionType.PAYMENT,
    TransactionType.DISCOUNT,
    TransactionType.REFUND,
  ]),
  amount: z.number().positive(),
  paymentMethod: z.string().trim().min(2).max(40),
  notes: z.string().trim().max(500).optional(),
});

// POST /api/billing/invoices
router.post(
  "/invoices",
  requireAuth,
  requireRoles(UserRole.RECEPTIONIST),
  validate(createInvoiceSchema),
  create
);

// GET /api/billing/invoices?status=&branchId=
router.get(
  "/invoices",
  requireAuth,
  requireRoles(UserRole.PATIENT, UserRole.RECEPTIONIST, UserRole.ADMIN),
  list
);

// GET /api/billing/summary  (branch-wise totals, admin/reception)
router.get(
  "/summary",
  requireAuth,
  requireRoles(UserRole.ADMIN, UserRole.RECEPTIONIST),
  summary
);

// GET /api/billing/invoices/:id  (invoice + ledger transactions)
router.get(
  "/invoices/:id",
  requireAuth,
  requireRoles(UserRole.PATIENT, UserRole.RECEPTIONIST, UserRole.ADMIN),
  getOne
);

// POST /api/billing/invoices/:id/transactions  (append-only ledger)
router.post(
  "/invoices/:id/transactions",
  requireAuth,
  requireRoles(UserRole.RECEPTIONIST),
  validate(addTransactionSchema),
  addTxn
);

export default router;