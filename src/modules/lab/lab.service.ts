import { AppDataSource } from "../../config/data-source.js";
import { Branch } from "../../entities/Branch.js";
import { Doctor } from "../../entities/Doctor.js";
import { LabOrder } from "../../entities/LabOrder.js";
import { LabReport } from "../../entities/LabReport.js";
import { Notification } from "../../entities/Notification.js";
import { Patient } from "../../entities/Patient.js";
import {
  LabOrderStatus,
  NotificationType,
  UserRole,
} from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";

// Strict forward-only state machine. APPROVED is only reachable through
// the approve endpoint, PENDING_APPROVAL only by submitting a report.
const ALLOWED_TRANSITIONS: Record<string, LabOrderStatus[]> = {
  [LabOrderStatus.ORDERED]: [LabOrderStatus.SAMPLE_COLLECTED],
  [LabOrderStatus.SAMPLE_COLLECTED]: [LabOrderStatus.IN_LAB_PROCESSING],
  [LabOrderStatus.IN_LAB_PROCESSING]: [],
  [LabOrderStatus.PENDING_APPROVAL]: [],
  [LabOrderStatus.APPROVED]: [LabOrderStatus.DELIVERED],
  [LabOrderStatus.DELIVERED]: [],
};

export interface CreateLabOrderInput {
  patientId: string;
  doctorId?: string;
  branchId: string;
  testName: string;
  price: number;
}

export async function createLabOrder(
  actor: { sub: string; role: string },
  input: CreateLabOrderInput,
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

  if (input.doctorId) {
    const doctor = await AppDataSource.getRepository(Doctor).findOne({
      where: { id: input.doctorId },
    });
    if (!doctor) throw new AppError(404, "Doctor not found");
  }

  return AppDataSource.transaction(async (manager) => {
    const orderRepo = manager.getRepository(LabOrder);
    const year = new Date().getFullYear();
    const count = await orderRepo.count();
    const trackingId = `LAB-${year}-${String(count + 1).padStart(4, "0")}`;

    const order = await orderRepo.save(
      orderRepo.create({
        trackingId,
        patientId: input.patientId,
        doctorId: input.doctorId ?? null,
        branchId: input.branchId,
        testName: input.testName,
        price: input.price.toFixed(2),
        status: LabOrderStatus.ORDERED,
      })
    );

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "LAB_ORDER_CREATED",
        entityType: "lab_orders",
        entityId: order.id,
        newValue: { ...order },
        ipAddress,
      },
      manager
    );

    return order;
  });
}

export async function listLabOrders(
  actor: { sub: string; role: string },
  filters: { status?: string; branchId?: string }
) {
  const query = AppDataSource.createQueryBuilder()
    .select([
      `o."id" AS "id"`,
      `o."tracking_id" AS "trackingId"`,
      `o."patient_id" AS "patientId"`,
      `p."full_name" AS "patientName"`,
      `p."health_id" AS "healthId"`,
      `o."doctor_id" AS "doctorId"`,
      `o."branch_id" AS "branchId"`,
      `b."name" AS "branchName"`,
      `o."test_name" AS "testName"`,
      `o."price" AS "price"`,
      `o."status" AS "status"`,
      `o."created_at" AS "createdAt"`,
    ])
    .from("lab_orders", "o")
    .leftJoin("patients", "p", `p."id" = o."patient_id"`)
    .leftJoin("branches", "b", `b."id" = o."branch_id"`)
    .orderBy(`o."created_at"`, "DESC");

  if (actor.role === UserRole.PATIENT) {
    query.andWhere(`p."user_id" = :userId`, { userId: actor.sub });
  }
  if (filters.status) {
    query.andWhere(`o."status" = :status`, { status: filters.status });
  }
  if (filters.branchId) {
    query.andWhere(`o."branch_id" = :branchId`, {
      branchId: filters.branchId,
    });
  }

  return query.getRawMany();
}

async function getOrderOrThrow(
  manager: typeof AppDataSource.manager,
  orderId: string
) {
  const order = await manager
    .getRepository(LabOrder)
    .createQueryBuilder("order")
    .setLock("pessimistic_write")
    .where("order.id = :id", { id: orderId })
    .getOne();
  if (!order) throw new AppError(404, "Lab order not found");
  return order;
}

export async function updateLabOrderStatus(
  actor: { sub: string; role: string },
  orderId: string,
  status: LabOrderStatus,
  ipAddress: string | null
) {
  return AppDataSource.transaction(async (manager) => {
    const order = await getOrderOrThrow(manager, orderId);

    if (!ALLOWED_TRANSITIONS[order.status].includes(status)) {
      throw new AppError(
        400,
        `Invalid lab order transition from ${order.status} to ${status}. ` +
          `Reports move to PENDING_APPROVAL by submitting a report, and to APPROVED only through pathologist approval.`
      );
    }

    const oldValue = { status: order.status };
    order.status = status;
    const saved = await manager.getRepository(LabOrder).save(order);

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "LAB_ORDER_STATUS_UPDATED",
        entityType: "lab_orders",
        entityId: saved.id,
        oldValue,
        newValue: { status: saved.status },
        ipAddress,
      },
      manager
    );

    return saved;
  });
}

export interface SubmitReportInput {
  resultData: Record<string, unknown>;
  summaryNotes?: string;
  revisionReason?: string;
}

export async function submitLabReport(
  actor: { sub: string; role: string },
  orderId: string,
  input: SubmitReportInput,
  ipAddress: string | null
) {
  return AppDataSource.transaction(async (manager) => {
    const order = await getOrderOrThrow(manager, orderId);

    const submittable: LabOrderStatus[] = [
      LabOrderStatus.IN_LAB_PROCESSING,
      LabOrderStatus.PENDING_APPROVAL,
      LabOrderStatus.APPROVED,
      LabOrderStatus.DELIVERED,
    ];
    if (!submittable.includes(order.status)) {
      throw new AppError(
        400,
        `Cannot submit a report while the order is ${order.status}. Collect the sample and start lab processing first.`
      );
    }

    // Correcting an already approved/delivered report must say why.
    const isCorrection =
      order.status === LabOrderStatus.APPROVED ||
      order.status === LabOrderStatus.DELIVERED;
    if (isCorrection && !input.revisionReason?.trim()) {
      throw new AppError(
        400,
        "revisionReason is required when correcting an approved report"
      );
    }

    const reportRepo = manager.getRepository(LabReport);
    const latest = await reportRepo.findOne({
      where: { labOrderId: order.id },
      order: { version: "DESC" },
    });

    // Approved reports are never edited in place: every submission is a
    // new version row that must pass the approval gate again.
    const report = await reportRepo.save(
      reportRepo.create({
        labOrderId: order.id,
        version: latest ? latest.version + 1 : 1,
        resultData: input.resultData,
        summaryNotes: input.summaryNotes ?? null,
        approvedBy: null,
        approvedAt: null,
        revisionReason: input.revisionReason ?? null,
      })
    );

    order.status = LabOrderStatus.PENDING_APPROVAL;
    await manager.getRepository(LabOrder).save(order);

    await writeAuditLog(
      {
        userId: actor.sub,
        action: isCorrection ? "LAB_REPORT_CORRECTED" : "LAB_REPORT_SUBMITTED",
        entityType: "lab_reports",
        entityId: report.id,
        newValue: {
          labOrderId: order.id,
          version: report.version,
          revisionReason: report.revisionReason,
        },
        ipAddress,
      },
      manager
    );

    return { order, report };
  });
}

export async function approveLabReport(
  actor: { sub: string; role: string },
  orderId: string,
  ipAddress: string | null
) {
  return AppDataSource.transaction(async (manager) => {
    const order = await getOrderOrThrow(manager, orderId);

    if (order.status !== LabOrderStatus.PENDING_APPROVAL) {
      throw new AppError(
        400,
        `Only a report pending approval can be approved. Current status: ${order.status}`
      );
    }

    const reportRepo = manager.getRepository(LabReport);
    const report = await reportRepo.findOne({
      where: { labOrderId: order.id },
      order: { version: "DESC" },
    });
    if (!report) {
      throw new AppError(400, "No report has been submitted for this order");
    }

    report.approvedBy = actor.sub;
    report.approvedAt = new Date();
    await reportRepo.save(report);

    order.status = LabOrderStatus.APPROVED;
    await manager.getRepository(LabOrder).save(order);

    const patient = await manager.getRepository(Patient).findOne({
      where: { id: order.patientId },
    });
    if (patient?.userId) {
      const notificationRepo = manager.getRepository(Notification);
      await notificationRepo.save(
        notificationRepo.create({
          userId: patient.userId,
          title: "Lab report ready",
          message: `Your ${order.testName} report (${order.trackingId}) has been approved and is ready to view. (Simulated SMS sent)`,
          type: NotificationType.LAB_REPORT,
          isRead: false,
        })
      );
    }

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "LAB_REPORT_APPROVED",
        entityType: "lab_reports",
        entityId: report.id,
        newValue: {
          labOrderId: order.id,
          version: report.version,
          approvedBy: actor.sub,
        },
        ipAddress,
      },
      manager
    );

    return { order, report };
  });
}

export async function getLabReport(
  actor: { sub: string; role: string },
  orderId: string
) {
  const order = await AppDataSource.getRepository(LabOrder).findOne({
    where: { id: orderId },
  });
  if (!order) throw new AppError(404, "Lab order not found");

  if (actor.role === UserRole.PATIENT) {
    const patient = await AppDataSource.getRepository(Patient).findOne({
      where: { id: order.patientId },
    });
    if (!patient || patient.userId !== actor.sub) {
      throw new AppError(403, "You can only view your own reports");
    }
    // Approval gate: patients never see an unapproved report.
    if (
      order.status !== LabOrderStatus.APPROVED &&
      order.status !== LabOrderStatus.DELIVERED
    ) {
      throw new AppError(
        403,
        "This report is not approved yet. You will be notified when it is ready."
      );
    }
  }

  const versions = await AppDataSource.getRepository(LabReport).find({
    where: { labOrderId: order.id },
    order: { version: "DESC" },
  });

  return { order, latestReport: versions[0] ?? null, versions };
}