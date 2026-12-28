import { FindOptionsWhere } from "typeorm";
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

function totalsFromTransactions(
  invoice: Invoice,
  transactions: Transaction[]
): InvoiceTotals {
  const sumByType = (type: TransactionType) =>
    round2(
      transactions
        .filter((t) => t.type === type)
        .reduce((sum, t) => sum + Number(t.amount), 0)
    );

  const totalAmount = Number(invoice.totalAmount);
  const paidAmount = sumByType(TransactionType.PAYMENT);
  const discountAmount = sumByType(TransactionType.DISCOUNT);
  const refundedAmount = sumByType(TransactionType.REFUND);
  const dueAmount = round2(
    totalAmount - discountAmount - (paidAmount - refundedAmount)
  );

  return { totalAmount, paidAmount, discountAmount, refundedAmount, dueAmount };
}

async function computeTotals(
  manager: typeof AppDataSource.manager,
  invoice: Invoice
): Promise<InvoiceTotals> {
  const transactions = await manager.getRepository(Transaction).find({
    where: { invoiceId: invoice.id },
  });
  return totalsFromTransactions(invoice, transactions);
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
  const where: FindOptionsWhere<Invoice> = {};
  if (actor.role === UserRole.PATIENT) {
    where.patient = { userId: actor.sub };
  }
  if (filters.status) where.status = filters.status as InvoiceStatus;
  if (filters.branchId) where.branchId = filters.branchId;

  // Relations do the joins (like Django select_related/prefetch_related).
  const invoices = await AppDataSource.getRepository(Invoice).find({
    where,
    relations: { patient: true, branch: true, transactions: true },
    order: { createdAt: "DESC" },
  });

  return invoices.map((invoice) => {
    const totals = totalsFromTransactions(invoice, invoice.transactions ?? []);
    return {
      id: invoice.id,
      patientId: invoice.patientId,
      patientName: invoice.patient?.fullName ?? null,
      healthId: invoice.patient?.healthId ?? null,
      branchId: invoice.branchId,
      branchName: invoice.branch?.name ?? null,
      totalAmount: totals.totalAmount,
      status: invoice.status,
      createdAt: invoice.createdAt,
      paidAmount: totals.paidAmount,
      discountAmount: totals.discountAmount,
      refundedAmount: totals.refundedAmount,
      dueAmount: totals.dueAmount,
    };
  });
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

// Append-only ledger: transactions are never edited or deleted.
// A mistake is corrected with a new REFUND/DISCOUNT entry.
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
        `Amount exceeds the due amount of ${totals.dueAmount}`
      );
    }
    const netPaid = round2(totals.paidAmount - totals.refundedAmount);
    if (input.type === TransactionType.REFUND && amount > netPaid) {
      throw new AppError(
        400,
        `Refund exceeds the amount actually paid (${netPaid})`
      );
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
  const branches = await AppDataSource.getRepository(Branch).find({
    order: { name: "ASC" },
  });
  const invoices = await AppDataSource.getRepository(Invoice).find({
    relations: { transactions: true },
  });

  const branchSummaries = branches.map((branch) => {
    const branchInvoices = invoices.filter((i) => i.branchId === branch.id);
    const billedAmount = round2(
      branchInvoices.reduce((sum, i) => sum + Number(i.totalAmount), 0)
    );
    const allTransactions = branchInvoices.flatMap(
      (i) => i.transactions ?? []
    );
    const sumByType = (type: TransactionType) =>
      round2(
        allTransactions
          .filter((t) => t.type === type)
          .reduce((sum, t) => sum + Number(t.amount), 0)
      );
    const collectedAmount = round2(
      sumByType(TransactionType.PAYMENT) - sumByType(TransactionType.REFUND)
    );
    const discountAmount = sumByType(TransactionType.DISCOUNT);

    return {
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
      invoiceCount: branchInvoices.length,
      billedAmount,
      collectedAmount,
      discountAmount,
      dueAmount: round2(billedAmount - discountAmount - collectedAmount),
    };
  });

  const totals = branchSummaries.reduce(
    (acc, branch) => ({
      invoiceCount: acc.invoiceCount + branch.invoiceCount,
      billedAmount: round2(acc.billedAmount + branch.billedAmount),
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

  return { totals, branches: branchSummaries };
}