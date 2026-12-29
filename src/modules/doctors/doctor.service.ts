import { AppDataSource } from "../../config/data-source.js";
import { Doctor } from "../../entities/Doctor.js";
import { DoctorSchedule } from "../../entities/DoctorSchedule.js";
import { Appointment } from "../../entities/Appointment.js";
import { Notification } from "../../entities/Notification.js";
import {
  AppointmentStatus,
  NotificationType,
  UserRole,
} from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";
import { Actor, ScheduleInput } from "../../types.js";
import { isPastSlot } from "../../utils/dhaka-time.js";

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

export async function listDoctors() {
  // Relations do the joins (like Django select_related), no raw SQL.
  const doctors = await AppDataSource.getRepository(Doctor).find({
    relations: { user: true, primaryBranch: true },
    order: { user: { name: "ASC" } },
  });

  // Hide broken duplicate doctor records whose auth user has no name.
  return doctors
    .filter((doctor) => doctor.user?.name?.trim())
    .map((doctor) => ({
      id: doctor.id,
      userId: doctor.userId,
      fullName: doctor.user?.name ?? null,
      email: doctor.user?.email ?? null,
      specialization: doctor.specialization,
      consultationFee: doctor.consultationFee,
      primaryBranchId: doctor.primaryBranchId,
      branchName: doctor.primaryBranch?.name ?? null,
      branchCode: doctor.primaryBranch?.code ?? null,
    }));
}

export async function getDoctorSlots(doctorId: string, date: string) {
  const doctor = await AppDataSource.getRepository(Doctor).findOne({
    where: { id: doctorId },
    relations: { user: true },
  });
  if (!doctor || !doctor.user?.name?.trim()) {
    throw new AppError(404, "Doctor not found");
  }

  const dayOfWeek = DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const schedule = await AppDataSource.getRepository(DoctorSchedule).findOne({
    where: { doctorId: doctor.id, dayOfWeek, isAvailable: true },
  });

  if (!schedule) {
    return { doctorId: doctor.id, date, dayOfWeek, slots: [] };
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
  for (
    let t = start;
    t + schedule.slotDurationMins <= end;
    t += schedule.slotDurationMins
  ) {
    const slotTime = minutesToTime(t);
    slots.push({
      slotTime,
      available: !bookedTimes.has(slotTime) && !isPastSlot(date, slotTime),
    });
  }

  return { doctorId: doctor.id, branchId: schedule.branchId, date, dayOfWeek, slots };
}

export async function updateDoctorSchedule(
  actor: Actor,
  doctorId: string,
  input: ScheduleInput,
  ipAddress: string | null
) {
  const doctor = await AppDataSource.getRepository(Doctor).findOne({
    where: { id: doctorId },
  });
  if (!doctor) {
    throw new AppError(404, "Doctor not found");
  }

  if (actor.role === UserRole.DOCTOR && doctor.userId !== actor.sub) {
    throw new AppError(403, "Doctors can only change their own schedule");
  }

  if (timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) {
    throw new AppError(400, "endTime must be after startTime");
  }
  if (
    !Number.isInteger(input.slotDurationMins) ||
    input.slotDurationMins <= 0
  ) {
    throw new AppError(400, "slotDurationMins must be a positive number");
  }

  const branchId = input.branchId || doctor.primaryBranchId;
  const scheduleRepo = AppDataSource.getRepository(DoctorSchedule);
  let schedule = await scheduleRepo.findOne({
    where: { doctorId: doctor.id, branchId, dayOfWeek: input.dayOfWeek },
  });

  const oldValue = schedule ? { ...schedule } : null;
  if (!schedule) {
    schedule = scheduleRepo.create({
      doctorId: doctor.id,
      branchId,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      slotDurationMins: input.slotDurationMins,
      isAvailable: input.isAvailable,
    });
  } else {
    schedule.startTime = input.startTime;
    schedule.endTime = input.endTime;
    schedule.slotDurationMins = input.slotDurationMins;
    schedule.isAvailable = input.isAvailable;
  }
  schedule = await scheduleRepo.save(schedule);

  await writeAuditLog({
    userId: actor.sub,
    action: "DOCTOR_SCHEDULE_UPDATED",
    entityType: "doctor_schedules",
    entityId: schedule.id,
    oldValue,
    newValue: { ...schedule },
    ipAddress,
  });

  // If the doctor becomes unavailable, alert affected confirmed patients.
  let notifiedPatients = 0;
  if (input.isAvailable === false) {
    const today = new Date().toISOString().slice(0, 10);
    const appointments = await AppDataSource.getRepository(Appointment).find({
      where: {
        doctorId: doctor.id,
        branchId,
        status: AppointmentStatus.CONFIRMED,
      },
      relations: { patient: true },
    });
    const affected = appointments.filter(
      (a) =>
        a.appointmentDate >= today &&
        DAY_NAMES[new Date(`${a.appointmentDate}T00:00:00Z`).getUTCDay()] ===
          input.dayOfWeek
    );

    const notificationRepo = AppDataSource.getRepository(Notification);
    for (const appointment of affected) {
      const patient = appointment.patient;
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

  return { schedule, notifiedPatients };
}