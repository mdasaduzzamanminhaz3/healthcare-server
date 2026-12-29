import { Not } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Appointment } from "../../entities/Appointment.js";
import { AuditLog } from "../../entities/AuditLog.js";
import { Branch } from "../../entities/Branch.js";
import { Doctor } from "../../entities/Doctor.js";
import { LabOrder } from "../../entities/LabOrder.js";
import { Patient } from "../../entities/Patient.js";
import { QueueEntry } from "../../entities/QueueEntry.js";
import {
  AppointmentStatus,
  LabOrderStatus,
  QueueStatus,
} from "../../entities/enums.js";
import { getBillingSummary } from "../billing/billing.service.js";

// Counts rows per status, e.g. [{ status: "CONFIRMED", count: 3 }, ...]
function countByStatus(rows: { status: string }[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([status, count]) => ({ status, count }));
}

export async function getAnalytics() {
  const todayDhaka = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date());

  const appointmentRepo = AppDataSource.getRepository(Appointment);
  const labOrderRepo = AppDataSource.getRepository(LabOrder);

  const [
    totalPatients,
    totalDoctors,
    totalBranches,
    totalAppointments,
    appointmentsToday,
    totalLabOrders,
    labReportsPendingApproval,
    patientsWaitingNow,
    appointmentStatuses,
    labOrderStatuses,
    billing,
  ] = await Promise.all([
    AppDataSource.getRepository(Patient).count(),
    AppDataSource.getRepository(Doctor).count(),
    AppDataSource.getRepository(Branch).count(),
    appointmentRepo.count(),
    appointmentRepo.count({
      where: {
        appointmentDate: todayDhaka,
        status: Not(AppointmentStatus.CANCELLED),
      },
    }),
    labOrderRepo.count(),
    labOrderRepo.count({
      where: { status: LabOrderStatus.PENDING_APPROVAL },
    }),
    AppDataSource.getRepository(QueueEntry).count({
      where: { queueDate: todayDhaka, status: QueueStatus.WAITING },
    }),
    appointmentRepo.find({ select: { status: true } }),
    labOrderRepo.find({ select: { status: true } }),
    getBillingSummary(),
  ]);

  return {
    date: todayDhaka,
    totalPatients,
    totalDoctors,
    totalBranches,
    totalAppointments,
    appointmentsToday,
    totalLabOrders,
    labReportsPendingApproval,
    patientsWaitingNow,
    appointmentsByStatus: countByStatus(appointmentStatuses),
    labOrdersByStatus: countByStatus(labOrderStatuses),
    billing,
  };
}

export async function listAuditLogs(filters: {
  entityType?: string;
  action?: string;
  limit?: number;
}) {
  const query = AppDataSource.getRepository(AuditLog)
    .createQueryBuilder("log")
    .leftJoinAndSelect("log.user", "user")
    .orderBy("log.createdAt", "DESC")
    .take(Math.min(filters.limit || 50, 200));

  if (filters.entityType) {
    query.andWhere("log.entityType = :entityType", {
      entityType: filters.entityType,
    });
  }
  if (filters.action) {
    query.andWhere("log.action = :action", { action: filters.action });
  }

  const logs = await query.getMany();
  // Flatten the actor's name/email onto each row so the admin UI can
  // show who did it instead of a bare userId.
  return logs.map(({ user, ...log }) => ({
    ...log,
    userName: user?.name ?? null,
    userEmail: user?.email ?? null,
  }));
}