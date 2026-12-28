import { AppDataSource } from "../../config/data-source.js";
import { AuditLog } from "../../entities/AuditLog.js";
import { getBillingSummary } from "../billing/billing.service.js";

export async function getAnalytics() {
  const todayDhaka = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date());

  const [counts] = await AppDataSource.query(
    `SELECT
       (SELECT COUNT(*)::int FROM "patients") AS "totalPatients",
       (SELECT COUNT(*)::int FROM "doctors") AS "totalDoctors",
       (SELECT COUNT(*)::int FROM "branches") AS "totalBranches",
       (SELECT COUNT(*)::int FROM "appointments") AS "totalAppointments",
       (SELECT COUNT(*)::int FROM "appointments"
         WHERE "appointment_date" = $1 AND "status" != 'CANCELLED') AS "appointmentsToday",
       (SELECT COUNT(*)::int FROM "lab_orders") AS "totalLabOrders",
       (SELECT COUNT(*)::int FROM "lab_orders"
         WHERE "status" = 'PENDING_APPROVAL') AS "labReportsPendingApproval",
       (SELECT COUNT(*)::int FROM "queue_entries"
         WHERE "queue_date" = $1 AND "status" = 'WAITING') AS "patientsWaitingNow"`,
    [todayDhaka]
  );

  const appointmentsByStatus = await AppDataSource.query(
    `SELECT "status", COUNT(*)::int AS "count"
     FROM "appointments" GROUP BY "status" ORDER BY "status" ASC`
  );

  const labOrdersByStatus = await AppDataSource.query(
    `SELECT "status", COUNT(*)::int AS "count"
     FROM "lab_orders" GROUP BY "status" ORDER BY "status" ASC`
  );

  const billing = await getBillingSummary();

  return {
    date: todayDhaka,
    ...counts,
    appointmentsByStatus,
    labOrdersByStatus,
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
    .orderBy("log.created_at", "DESC")
    .take(Math.min(filters.limit || 50, 200));

  if (filters.entityType) {
    query.andWhere("log.entity_type = :entityType", {
      entityType: filters.entityType,
    });
  }
  if (filters.action) {
    query.andWhere("log.action = :action", { action: filters.action });
  }

  return query.getMany();
}