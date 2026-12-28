import { AppDataSource } from "../../config/data-source.js";
import { Branch } from "../../entities/Branch.js";
import { Invoice } from "../../entities/Invoice.js";
import { Patient } from "../../entities/Patient.js";
import { Transaction } from "../../entities/Transaction.js";
import {
  InvoiceStatus,
  TransactionType,
  UserRole,
} from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export interface InvoiceTotals {
  totalAmount: number;
  paidAmount: number;
  discountAmount: number;
  refundedAmount: number;
  dueAmount: number;
}

async function computeTotals(
  manager: typeof AppDataSource.manager,
  invoice: Invoice
): Promise<InvoiceTotals> {
  const rows = await manager.query(
    `SELECT "type", COALESCE(SUM("amount"), 0)::float AS "total"
     FROM "transactions" WHERE "invoice_id" = $1 GROUP BY "type"`,
    [invoice.id]
  );
  const byType: Record<string, number> = {};
  for (const row of rows) byType[row.type] = row.total;

  const totalAmount = Number(invoice.totalAmount);
  const paidAmount = round2(byType[TransactionType.PAYMENT] || 0);
  const discountAmount = round2(byType[TransactionType.DISCOUNT] || 0);
  const refundedAmount = round2(byType[TransactionType.REFUND] || 0);
  const dueAmount = round2(
    totalAmount - discountAmount - (paidAmount - refundedAmount)
  );

  return { totalAmount, paidAmount, discountAmount, refundedAmount, dueAmount };
}

function statusFromTotals(totals: InvoiceTotals): InvoiceStatus {
  const netPaid = round2(totals.paidAmount - totals.refundedAmount);
  if (totals.refundedAmount > 0 && netPaid <= 0 && totals.dueAmount > 0) {
    return InvoiceStatus.REFUNDED;
  }
  if (totals.dueAmount <= 0) return InvoiceStatus.PAID;
  if (netPaid > 0 || totals.discountAmount > 0) return InvoiceStatus.PARTIAL;
  return InvoiceStatus.UNPAID;
}

export async function createInvoice(
  actor: { sub: string; role: string },
  input: { patientId: string; branchId: string; totalAmount: number },
  ipAddress: string | null
) {
  const patient = await AppDataSource.getRepository(Patient).findOne({
    where: { id: input.patientId },
  });
  if (!patient) throw new AppError(404, "Patient not found");

  const branch = await AppDataSource.getRepository(Branch).findOne({
    where: { id: input.branchId },
  });
  if (!branch) throw new AppError(404, "Branch not found");

  return AppDataSource.transaction(async (manager) => {
    const invoiceRepo = manager.getRepository(Invoice);
    const invoice = await invoiceRepo.save(
      invoiceRepo.create({
        patientId: input.patientId,
        branchId: input.branchId,
        totalAmount: input.totalAmount.toFixed(2),
        status: InvoiceStatus.UNPAID,
      })
    );

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "INVOICE_CREATED",
        entityType: "invoices",
        entityId: invoice.id,
        newValue: { ...invoice },
        ipAddress,
      },
      manager
    );

    return invoice;
  });
}

export async function listInvoices(
  actor: { sub: string; role: string },
  filters: { status?: string; branchId?: string }
) {
  const query = AppDataSource.createQueryBuilder()
    .select([
      `i."id" AS "id"`,
      `i."patient_id" AS "patientId"`,
      `p."full_name" AS "patientName"`,
      `p."health_id" AS "healthId"`,
      `i."branch_id" AS "branchId"`,
      `b."name" AS "branchName"`,
      `i."total_amount"::float AS "totalAmount"`,
      `i."status" AS "status"`,
      `i."created_at" AS "createdAt"`,
      `COALESCE(SUM(CASE WHEN t."type" = 'PAYMENT' THEN t."amount" ELSE 0 END), 0)::float AS "paidAmount"`,
      `COALESCE(SUM(CASE WHEN t."type" = 'DISCOUNT' THEN t."amount" ELSE 0 END), 0)::float AS "discountAmount"`,
      `COALESCE(SUM(CASE WHEN t."type" = 'REFUND' THEN t."amount" ELSE 0 END), 0)::float AS "refundedAmount"`,
    ])
    .from("invoices", "i")
    .leftJoin("patients", "p", `p."id" = i."patient_id"`)
    .leftJoin("branches", "b", `b."id" = i."branch_id"`)
    .leftJoin("transactions", "t", `t."invoice_id" = i."id"`)
    .groupBy(`i."id", p."full_name", p."health_id", b."name"`)
    .orderBy(`i."created_at"`, "DESC");

  if (actor.role === UserRole.PATIENT) {
    query.andWhere(`p."user_id" = :userId`, { userId: actor.sub });
  }
  if (filters.status) {
    query.andWhere(`i."status" = :status`, { status: filters.status });
  }
  if (filters.branchId) {
    query.andWhere(`i."branch_id" = :branchId`, {
      branchId: filters.branchId,
    });
  }

  const rows = await query.getRawMany();
  return rows.map((row) => ({
    ...row,
    dueAmount: round2(
      row.totalAmount -
        row.discountAmount -
        (row.paidAmount - row.refundedAmount)
    ),
  }));
}

export async function getInvoice(
  actor: { sub: string; role: string },
  invoiceId: string
) {
  const invoice = await AppDataSource.getRepository(Invoice).findOne({
    where: { id: invoiceId },
  });
  if (!invoice) throw new AppError(404, "Invoice not found");

  if (actor.role === UserRole.PATIENT) {
    const patient = await AppDataSource.getRepository(Patient).findOne({
      where: { id: invoice.patientId },
    });
    if (!patient || patient.userId !== actor.sub) {
      throw new AppError(403, "You can only view your own invoices");
    }
  }

  const transactions = await AppDataSource.getRepository(Transaction).find({
    where: { invoiceId: invoice.id },
    order: { createdAt: "ASC" },
  });
  const totals = await computeTotals(AppDataSource.manager, invoice);

  return { invoice, totals, transactions };
}

export interface AddTransactionInput {
  type: TransactionType;
  amount: number;
  paymentMethod: string;
  notes?: string;
}

// Transactions are an append-only ledger: money is never edited or
// deleted, corrections are new REFUND/DISCOUNT entries.
export async function addTransaction(
  actor: { sub: string; role: string },
  invoiceId: string,
  input: AddTransactionInput,
  ipAddress: string | null
) {
  return AppDataSource.transaction(async (manager) => {
    const invoiceRepo = manager.getRepository(Invoice);
    const invoice = await invoiceRepo
      .createQueryBuilder("invoice")
      .setLock("pessimistic_write")
      .where("invoice.id = :id", { id: invoiceId })
      .getOne();
    if (!invoice) throw new AppError(404, "Invoice not found");

    const totals = await computeTotals(manager, invoice);
    const amount = round2(input.amount);

    if (
      (input.type === TransactionType.PAYMENT ||
        input.type === TransactionType.DISCOUNT) &&
      amount > totals.dueAmount
    ) {
      throw new AppError(
        400,
        `Amount exceeds the due amount of ${totals.dueAmount.toFixed(2)}`
      );
    }
    if (input.type === TransactionType.REFUND) {
      const refundable = round2(totals.paidAmount - totals.refundedAmount);
      if (amount > refundable) {
        throw new AppError(
          400,
          `Refund exceeds the paid amount of ${refundable.toFixed(2)}`
        );
      }
    }

    const transactionRepo = manager.getRepository(Transaction);
    const transaction = await transactionRepo.save(
      transactionRepo.create({
        invoiceId: invoice.id,
        type: input.type,
        amount: amount.toFixed(2),
        paymentMethod: input.paymentMethod,
        recordedBy: actor.sub,
        notes: input.notes ?? null,
      })
    );

    const newTotals = await computeTotals(manager, invoice);
    invoice.status = statusFromTotals(newTotals);
    await invoiceRepo.save(invoice);

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "TRANSACTION_RECORDED",
        entityType: "transactions",
        entityId: transaction.id,
        newValue: {
          invoiceId: invoice.id,
          type: transaction.type,
          amount: transaction.amount,
          invoiceStatus: invoice.status,
        },
        ipAddress,
      },
      manager
    );

    return { invoice, totals: newTotals, transaction };
  });
}

export async function getBillingSummary() {
  const branchRows = await AppDataSource.query(
    `SELECT b."id" AS "branchId", b."name" AS "branchName", b."code" AS "branchCode",
            COUNT(DISTINCT i."id")::int AS "invoiceCount",
            COALESCE(SUM(i."total_amount"), 0)::float AS "billedAmount"
     FROM "branches" b
     LEFT JOIN "invoices" i ON i."branch_id" = b."id"
     GROUP BY b."id", b."name", b."code"
     ORDER BY b."name" ASC`
  );

  const transactionRows = await AppDataSource.query(
    `SELECT i."branch_id" AS "branchId", t."type" AS "type",
            COALESCE(SUM(t."amount"), 0)::float AS "total"
     FROM "transactions" t
     JOIN "invoices" i ON i."id" = t."invoice_id"
     GROUP BY i."branch_id", t."type"`
  );

  const branches = branchRows.map((branch: Record<string, unknown>) => {
    const sums: Record<string, number> = {};
    for (const row of transactionRows) {
      if (row.branchId === branch.branchId) sums[row.type] = row.total;
    }
    const collected = round2(
      (sums[TransactionType.PAYMENT] || 0) -
        (sums[TransactionType.REFUND] || 0)
    );
    const discount = round2(sums[TransactionType.DISCOUNT] || 0);
    return {
      ...branch,
      collectedAmount: collected,
      discountAmount: discount,
      dueAmount: round2(
        Number(branch.billedAmount) - discount - collected
      ),
    };
  });

  const totals = branches.reduce(
    (
      acc: {
        invoiceCount: number;
        billedAmount: number;
        collectedAmount: number;
        discountAmount: number;
        dueAmount: number;
      },
      branch: (typeof branches)[number]
    ) => ({
      invoiceCount: acc.invoiceCount + Number(branch.invoiceCount),
      billedAmount: round2(acc.billedAmount + Number(branch.billedAmount)),
      collectedAmount: round2(acc.collectedAmount + branch.collectedAmount),
      discountAmount: round2(acc.discountAmount + branch.discountAmount),
      dueAmount: round2(acc.dueAmount + branch.dueAmount),
    }),
    {
      invoiceCount: 0,
      billedAmount: 0,
      collectedAmount: 0,
      discountAmount: 0,
      dueAmount: 0,
    }
  );

  return { totals, branches };
}