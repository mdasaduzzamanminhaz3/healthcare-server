import { FindOptionsWhere, Not } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Appointment } from "../../entities/Appointment.js";
import { Doctor } from "../../entities/Doctor.js";
import { DoctorSchedule } from "../../entities/DoctorSchedule.js";
import { Patient } from "../../entities/Patient.js";
import { AppointmentStatus, UserRole } from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";
import { Actor, BookAppointmentInput } from "../../types.js";
import { ensurePatientProfile } from "../patients/patient-profile.js";
import { isPastSlot, todayInDhaka } from "../../utils/dhaka-time.js";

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

export async function bookAppointment(
  actor: Actor,
  input: BookAppointmentInput,
  idempotencyKey: string | null,
  ipAddress: string | null
) {
  // Resolve which patient this booking is for.
  const patientRepo = AppDataSource.getRepository(Patient);
  let patient: Patient | null;
  if (actor.role === UserRole.PATIENT) {
    // Self-registered patients may not have a Patient profile yet
    // (accounts created before the sign-up hook existed): create one
    // with a Health ID instead of failing the booking.
    patient = await ensurePatientProfile({ id: actor.sub, role: actor.role });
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
    relations: { user: true },
  });
  // A doctor record whose auth user has no name is a broken duplicate;
  // it is hidden from the doctors list and cannot be booked either.
  if (!doctor || !doctor.user?.name?.trim()) {
    throw new AppError(404, "Doctor not found");
  }

  if (input.appointmentDate < todayInDhaka()) {
    throw new AppError(400, "Appointment date cannot be in the past");
  }
  if (isPastSlot(input.appointmentDate, input.slotTime)) {
    throw new AppError(400, "This slot time has already passed");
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
        .where("schedule.doctorId = :doctorId", { doctorId: doctor.id })
        .andWhere("schedule.dayOfWeek = :dayOfWeek", { dayOfWeek })
        .andWhere("schedule.isAvailable = true");
      if (input.branchId) {
        scheduleQuery.andWhere("schedule.branchId = :branchId", {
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

      const clash = await appointmentRepo.findOne({
        where: {
          doctorId: doctor.id,
          appointmentDate: input.appointmentDate,
          slotTime: input.slotTime,
          status: Not(AppointmentStatus.CANCELLED),
        },
      });
      if (clash) {
        throw new AppError(409, SLOT_TAKEN_MESSAGE);
      }

      const lastAppointment = await appointmentRepo.findOne({
        where: {
          doctorId: doctor.id,
          branchId: schedule.branchId,
          appointmentDate: input.appointmentDate,
          status: Not(AppointmentStatus.CANCELLED),
        },
        order: { serialNumber: "DESC" },
      });
      const nextSerial = (lastAppointment?.serialNumber ?? 0) + 1;

      const appointment = await appointmentRepo.save(
        appointmentRepo.create({
          patientId: patient.id,
          doctorId: doctor.id,
          branchId: schedule.branchId,
          appointmentDate: input.appointmentDate,
          slotTime: input.slotTime,
          serialNumber: nextSerial,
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
  actor: Actor,
  filters: { date?: string; doctorId?: string; status?: string }
) {
  const where: FindOptionsWhere<Appointment> = {};
  if (actor.role === UserRole.PATIENT) {
    where.patient = { userId: actor.sub };
  }
  if (actor.role === UserRole.DOCTOR) {
    where.doctor = { userId: actor.sub };
  }
  if (filters.date) where.appointmentDate = filters.date;
  if (filters.doctorId) where.doctorId = filters.doctorId;
  if (filters.status) where.status = filters.status as AppointmentStatus;

  // Relations do the joins (like Django select_related), no raw SQL.
  const appointments = await AppDataSource.getRepository(Appointment).find({
    where,
    relations: { patient: true, doctor: { user: true }, branch: true },
    order: { appointmentDate: "ASC", slotTime: "ASC" },
  });

  return appointments.map((appointment) => ({
    id: appointment.id,
    patientId: appointment.patientId,
    patientName: appointment.patient?.fullName ?? null,
    healthId: appointment.patient?.healthId ?? null,
    doctorId: appointment.doctorId,
    doctorName: appointment.doctor?.user?.name ?? null,
    branchId: appointment.branchId,
    branchName: appointment.branch?.name ?? null,
    appointmentDate: appointment.appointmentDate,
    slotTime: appointment.slotTime,
    serialNumber: appointment.serialNumber,
    status: appointment.status,
    createdAt: appointment.createdAt,
  }));
}

export async function cancelAppointment(
  actor: Actor,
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