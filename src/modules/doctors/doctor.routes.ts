import { Router, Response, NextFunction } from "express";
import { z } from "zod";
import { AppDataSource } from "../../config/data-source.js";
import { Doctor } from "../../entities/Doctor.js";
import { DoctorSchedule } from "../../entities/DoctorSchedule.js";
import { Appointment } from "../../entities/Appointment.js";
import { Patient } from "../../entities/Patient.js";
import { Notification } from "../../entities/Notification.js";
import {
  AppointmentStatus,
  NotificationType,
  UserRole,
} from "../../entities/enums.js";
import { AuthRequest, requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import { writeAuditLog } from "../audit/audit.service.js";

const router = Router();

const DAY_NAMES = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// GET /api/doctors  (public)
router.get("/", async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const doctors = await AppDataSource.query(
      `SELECT d."id", d."user_id" AS "userId", u."name" AS "fullName",
              u."email", d."specialization",
              d."consultation_fee" AS "consultationFee",
              d."primary_branch_id" AS "primaryBranchId",
              b."name" AS "branchName", b."code" AS "branchCode"
       FROM "doctors" d
       LEFT JOIN "user" u ON u."id" = d."user_id"
       LEFT JOIN "branches" b ON b."id" = d."primary_branch_id"
       ORDER BY u."name" ASC`
    );
    return res.status(200).json({ success: true, data: doctors });
  } catch (err) {
    return next(err);
  }
});

// GET /api/doctors/:id/slots?date=YYYY-MM-DD  (public)
router.get(
  "/:id/slots",
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const date = String(req.query.date || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({
          success: false,
          message: "date query is required in YYYY-MM-DD format",
        });
      }

      const doctor = await AppDataSource.getRepository(Doctor).findOne({
        where: { id: String(req.params.id) },
      });
      if (!doctor) {
        return res
          .status(404)
          .json({ success: false, message: "Doctor not found" });
      }

      const dayOfWeek = DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()];
      const schedule = await AppDataSource.getRepository(
        DoctorSchedule
      ).findOne({
        where: { doctorId: doctor.id, dayOfWeek, isAvailable: true },
      });

      if (!schedule) {
        return res.status(200).json({
          success: true,
          data: { doctorId: doctor.id, date, dayOfWeek, slots: [] },
        });
      }

      const booked = await AppDataSource.getRepository(Appointment).find({
        where: { doctorId: doctor.id, appointmentDate: date },
      });
      const bookedTimes = new Set(
        booked
          .filter((a) => a.status !== AppointmentStatus.CANCELLED)
          .map((a) => a.slotTime)
      );

      const slots = [];
      const start = timeToMinutes(schedule.startTime);
      const end = timeToMinutes(schedule.endTime);
      for (let t = start; t + schedule.slotDurationMins <= end; t += schedule.slotDurationMins) {
        const slotTime = minutesToTime(t);
        slots.push({ slotTime, available: !bookedTimes.has(slotTime) });
      }

      return res.status(200).json({
        success: true,
        data: {
          doctorId: doctor.id,
          branchId: schedule.branchId,
          date,
          dayOfWeek,
          slots,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

const scheduleSchema = z.object({
  dayOfWeek: z.enum([
    "SUNDAY",
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
  ]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  slotDurationMins: z.number().int().min(5).max(120).default(15),
  isAvailable: z.boolean().default(true),
  branchId: z.string().uuid().optional(),
});

// PATCH /api/doctors/:id/schedule
router.patch(
  "/:id/schedule",
  requireAuth,
  requireRoles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.DOCTOR),
  validate(scheduleSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const doctorRepo = AppDataSource.getRepository(Doctor);
      const doctor = await doctorRepo.findOne({ where: { id: String(req.params.id) } });
      if (!doctor) {
        return res
          .status(404)
          .json({ success: false, message: "Doctor not found" });
      }

      if (
        req.user!.role === UserRole.DOCTOR &&
        doctor.userId !== req.user!.sub
      ) {
        return res.status(403).json({
          success: false,
          message: "Doctors can only change their own schedule",
        });
      }

      const branchId = req.body.branchId || doctor.primaryBranchId;
      const scheduleRepo = AppDataSource.getRepository(DoctorSchedule);
      let schedule = await scheduleRepo.findOne({
        where: { doctorId: doctor.id, branchId, dayOfWeek: req.body.dayOfWeek },
      });

      const oldValue = schedule ? { ...schedule } : null;
      if (!schedule) {
        schedule = scheduleRepo.create({
          doctorId: doctor.id,
          branchId,
          dayOfWeek: req.body.dayOfWeek,
          startTime: req.body.startTime,
          endTime: req.body.endTime,
          slotDurationMins: req.body.slotDurationMins,
          isAvailable: req.body.isAvailable,
        });
      } else {
        schedule.startTime = req.body.startTime;
        schedule.endTime = req.body.endTime;
        schedule.slotDurationMins = req.body.slotDurationMins;
        schedule.isAvailable = req.body.isAvailable;
      }
      schedule = await scheduleRepo.save(schedule);

      await writeAuditLog({
        userId: req.user!.sub,
        action: "DOCTOR_SCHEDULE_UPDATED",
        entityType: "doctor_schedules",
        entityId: schedule.id,
        oldValue,
        newValue: { ...schedule },
        ipAddress: req.ip ?? null,
      });

      // If the doctor becomes unavailable, alert affected confirmed patients.
      let notifiedPatients = 0;
      if (req.body.isAvailable === false) {
        const today = new Date().toISOString().slice(0, 10);
        const appointments = await AppDataSource.getRepository(
          Appointment
        ).find({
          where: {
            doctorId: doctor.id,
            branchId,
            status: AppointmentStatus.CONFIRMED,
          },
        });
        const affected = appointments.filter(
          (a) =>
            a.appointmentDate >= today &&
            DAY_NAMES[new Date(`${a.appointmentDate}T00:00:00Z`).getUTCDay()] ===
              req.body.dayOfWeek
        );

        const patientRepo = AppDataSource.getRepository(Patient);
        const notificationRepo = AppDataSource.getRepository(Notification);
        for (const appointment of affected) {
          const patient = await patientRepo.findOne({
            where: { id: appointment.patientId },
          });
          if (patient?.userId) {
            await notificationRepo.save(
              notificationRepo.create({
                userId: patient.userId,
                title: "Doctor schedule changed",
                message: `Your appointment on ${appointment.appointmentDate} at ${appointment.slotTime} may be affected because the doctor is unavailable. Please contact reception to reschedule. (Simulated SMS/Email sent)`,
                type: NotificationType.SCHEDULE_CHANGE,
                isRead: false,
              })
            );
            notifiedPatients += 1;
          }
        }
      }

      return res.status(200).json({
        success: true,
        data: { schedule, notifiedPatients },
      });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;