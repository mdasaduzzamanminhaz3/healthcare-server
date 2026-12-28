import { AppDataSource } from "../../config/data-source.js";
import { Appointment } from "../../entities/Appointment.js";
import { Doctor } from "../../entities/Doctor.js";
import { DoctorSchedule } from "../../entities/DoctorSchedule.js";
import { Patient } from "../../entities/Patient.js";
import { AppointmentStatus, UserRole } from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";

const DAY_NAMES = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

const SLOT_TAKEN_MESSAGE =
  "This slot has just been booked. Please select another slot.";

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export interface BookAppointmentInput {
  patientId?: string;
  doctorId: string;
  branchId?: string;
  appointmentDate: string;
  slotTime: string;
}

export async function bookAppointment(
  actor: { sub: string; role: string },
  input: BookAppointmentInput,
  idempotencyKey: string | null,
  ipAddress: string | null
) {
  // Resolve which patient this booking is for.
  const patientRepo = AppDataSource.getRepository(Patient);
  let patient: Patient | null;
  if (actor.role === UserRole.PATIENT) {
    patient = await patientRepo.findOne({ where: { userId: actor.sub } });
    if (!patient) {
      throw new AppError(404, "Patient profile not found for this account");
    }
  } else {
    if (!input.patientId) {
      throw new AppError(400, "patientId is required");
    }
    patient = await patientRepo.findOne({ where: { id: input.patientId } });
    if (!patient) {
      throw new AppError(404, "Patient not found");
    }
  }

  const doctor = await AppDataSource.getRepository(Doctor).findOne({
    where: { id: input.doctorId },
  });
  if (!doctor) {
    throw new AppError(404, "Doctor not found");
  }

  const todayDhaka = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date());
  if (input.appointmentDate < todayDhaka) {
    throw new AppError(400, "Appointment date cannot be in the past");
  }

  try {
    return await AppDataSource.transaction(async (manager) => {
      const appointmentRepo = manager.getRepository(Appointment);

      // Idempotency: a retry/double-click with the same key returns
      // the original appointment instead of creating a duplicate.
      if (idempotencyKey) {
        const existing = await appointmentRepo.findOne({
          where: { idempotencyKey },
        });
        if (existing) {
          return { appointment: existing, reused: true };
        }
      }

      const dayOfWeek =
        DAY_NAMES[new Date(`${input.appointmentDate}T00:00:00Z`).getUTCDay()];

      // Lock the doctor's schedule row so concurrent bookings for the
      // same doctor/day are processed one at a time.
      const scheduleQuery = manager
        .getRepository(DoctorSchedule)
        .createQueryBuilder("schedule")
        .setLock("pessimistic_write")
        .where("schedule.doctor_id = :doctorId", { doctorId: doctor.id })
        .andWhere("schedule.day_of_week = :dayOfWeek", { dayOfWeek })
        .andWhere("schedule.is_available = true");
      if (input.branchId) {
        scheduleQuery.andWhere("schedule.branch_id = :branchId", {
          branchId: input.branchId,
        });
      }
      const schedule = await scheduleQuery.getOne();

      if (!schedule) {
        throw new AppError(
          400,
          "Doctor is not available on this day at this branch"
        );
      }

      const slot = timeToMinutes(input.slotTime);
      const start = timeToMinutes(schedule.startTime);
      const end = timeToMinutes(schedule.endTime);
      if (
        slot < start ||
        slot + schedule.slotDurationMins > end ||
        (slot - start) % schedule.slotDurationMins !== 0
      ) {
        throw new AppError(400, "Invalid slot time for this doctor");
      }

      const clash = await appointmentRepo
        .createQueryBuilder("appointment")
        .where("appointment.doctor_id = :doctorId", { doctorId: doctor.id })
        .andWhere("appointment.appointment_date = :date", {
          date: input.appointmentDate,
        })
        .andWhere("appointment.slot_time = :slotTime", {
          slotTime: input.slotTime,
        })
        .andWhere("appointment.status != :cancelled", {
          cancelled: AppointmentStatus.CANCELLED,
        })
        .getOne();
      if (clash) {
        throw new AppError(409, SLOT_TAKEN_MESSAGE);
      }

      const serialRows = await manager.query(
        `SELECT COALESCE(MAX("serial_number"), 0)::int AS "maxSerial"
         FROM "appointments"
         WHERE "doctor_id" = $1 AND "branch_id" = $2
           AND "appointment_date" = $3 AND "status" != 'CANCELLED'`,
        [doctor.id, schedule.branchId, input.appointmentDate]
      );

      const appointment = await appointmentRepo.save(
        appointmentRepo.create({
          patientId: patient.id,
          doctorId: doctor.id,
          branchId: schedule.branchId,
          appointmentDate: input.appointmentDate,
          slotTime: input.slotTime,
          serialNumber: serialRows[0].maxSerial + 1,
          status: AppointmentStatus.CONFIRMED,
          idempotencyKey,
        })
      );

      await writeAuditLog(
        {
          userId: actor.sub,
          action: "APPOINTMENT_BOOKED",
          entityType: "appointments",
          entityId: appointment.id,
          newValue: { ...appointment },
          ipAddress,
        },
        manager
      );

      return { appointment, reused: false };
    });
  } catch (err) {
    // Partial unique index caught a race the lock did not serialize.
    const pgError = err as { code?: string };
    if (pgError?.code === "23505") {
      if (idempotencyKey) {
        const existing = await AppDataSource.getRepository(
          Appointment
        ).findOne({ where: { idempotencyKey } });
        if (existing) {
          return { appointment: existing, reused: true };
        }
      }
      throw new AppError(409, SLOT_TAKEN_MESSAGE);
    }
    throw err;
  }
}

export async function listAppointments(
  actor: { sub: string; role: string },
  filters: { date?: string; doctorId?: string; status?: string }
) {
  const query = AppDataSource.createQueryBuilder()
    .select([
      `a."id" AS "id"`,
      `a."patient_id" AS "patientId"`,
      `p."full_name" AS "patientName"`,
      `p."health_id" AS "healthId"`,
      `a."doctor_id" AS "doctorId"`,
      `u."name" AS "doctorName"`,
      `a."branch_id" AS "branchId"`,
      `b."name" AS "branchName"`,
      `a."appointment_date" AS "appointmentDate"`,
      `a."slot_time" AS "slotTime"`,
      `a."serial_number" AS "serialNumber"`,
      `a."status" AS "status"`,
      `a."created_at" AS "createdAt"`,
    ])
    .from("appointments", "a")
    .leftJoin("patients", "p", `p."id" = a."patient_id"`)
    .leftJoin("doctors", "d", `d."id" = a."doctor_id"`)
    .leftJoin("user", "u", `u."id" = d."user_id"`)
    .leftJoin("branches", "b", `b."id" = a."branch_id"`)
    .orderBy(`a."appointment_date"`, "ASC")
    .addOrderBy(`a."slot_time"`, "ASC");

  if (actor.role === UserRole.PATIENT) {
    query.andWhere(`p."user_id" = :userId`, { userId: actor.sub });
  }
  if (actor.role === UserRole.DOCTOR) {
    query.andWhere(`d."user_id" = :userId`, { userId: actor.sub });
  }
  if (filters.date) {
    query.andWhere(`a."appointment_date" = :date`, { date: filters.date });
  }
  if (filters.doctorId) {
    query.andWhere(`a."doctor_id" = :doctorId`, {
      doctorId: filters.doctorId,
    });
  }
  if (filters.status) {
    query.andWhere(`a."status" = :status`, { status: filters.status });
  }

  return query.getRawMany();
}

export async function cancelAppointment(
  actor: { sub: string; role: string },
  appointmentId: string,
  ipAddress: string | null
) {
  return AppDataSource.transaction(async (manager) => {
    const appointmentRepo = manager.getRepository(Appointment);
    const appointment = await appointmentRepo
      .createQueryBuilder("appointment")
      .setLock("pessimistic_write")
      .where("appointment.id = :id", { id: appointmentId })
      .getOne();

    if (!appointment) {
      throw new AppError(404, "Appointment not found");
    }

    if (actor.role === UserRole.PATIENT) {
      const patient = await manager.getRepository(Patient).findOne({
        where: { id: appointment.patientId },
      });
      if (!patient || patient.userId !== actor.sub) {
        throw new AppError(403, "You can only cancel your own appointments");
      }
    }
    if (actor.role === UserRole.DOCTOR) {
      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: appointment.doctorId },
      });
      if (!doctor || doctor.userId !== actor.sub) {
        throw new AppError(
          403,
          "Doctors can only cancel their own appointments"
        );
      }
    }

    if (appointment.status === AppointmentStatus.CANCELLED) {
      return appointment;
    }
    if (
      appointment.status === AppointmentStatus.IN_PROGRESS ||
      appointment.status === AppointmentStatus.COMPLETED
    ) {
      throw new AppError(
        400,
        "An appointment that has started or completed cannot be cancelled"
      );
    }

    const oldValue = { ...appointment };
    appointment.status = AppointmentStatus.CANCELLED;
    appointment.version += 1;
    const saved = await appointmentRepo.save(appointment);

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "APPOINTMENT_CANCELLED",
        entityType: "appointments",
        entityId: saved.id,
        oldValue,
        newValue: { ...saved },
        ipAddress,
      },
      manager
    );

    return saved;
  });
}