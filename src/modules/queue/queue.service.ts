import { AppDataSource } from "../../config/data-source.js";
import { emitQueueUpdated } from "../../config/socket.js";
import { Appointment } from "../../entities/Appointment.js";
import { Doctor } from "../../entities/Doctor.js";
import { Notification } from "../../entities/Notification.js";
import { Patient } from "../../entities/Patient.js";
import { QueueEntry } from "../../entities/QueueEntry.js";
import {
  AppointmentStatus,
  NotificationType,
  QueueStatus,
  UserRole,
} from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";

export async function getQueue(doctorId: string, date: string) {
  const entries = await AppDataSource.createQueryBuilder()
    .select([
      `q."id" AS "id"`,
      `q."appointment_id" AS "appointmentId"`,
      `q."serial_number" AS "serialNumber"`,
      `q."status" AS "status"`,
      `q."called_at" AS "calledAt"`,
      `q."completed_at" AS "completedAt"`,
      `a."slot_time" AS "slotTime"`,
      `a."status" AS "appointmentStatus"`,
      `p."full_name" AS "patientName"`,
      `p."health_id" AS "healthId"`,
    ])
    .from("queue_entries", "q")
    .leftJoin("appointments", "a", `a."id" = q."appointment_id"`)
    .leftJoin("patients", "p", `p."id" = a."patient_id"`)
    .where(`q."doctor_id" = :doctorId`, { doctorId })
    .andWhere(`q."queue_date" = :date`, { date })
    .orderBy(`q."serial_number"`, "ASC")
    .getRawMany();

  const current = entries.find(
    (e) =>
      e.status === QueueStatus.CALLED ||
      e.status === QueueStatus.IN_CONSULTATION
  );
  const waiting = entries.filter((e) => e.status === QueueStatus.WAITING);

  return {
    doctorId,
    date,
    currentSerial: current ? current.serialNumber : null,
    waitingCount: waiting.length,
    nextPatients: waiting.slice(0, 5),
    entries,
  };
}

async function broadcastQueue(doctorId: string, date: string) {
  const summary = await getQueue(doctorId, date);
  emitQueueUpdated(doctorId, date, {
    currentSerial: summary.currentSerial,
    waitingCount: summary.waitingCount,
    nextPatients: summary.nextPatients,
    entries: summary.entries,
  });
  return summary;
}

export async function checkInAppointment(
  actor: { sub: string; role: string },
  appointmentId: string,
  ipAddress: string | null
) {
  const result = await AppDataSource.transaction(async (manager) => {
    const appointmentRepo = manager.getRepository(Appointment);
    const appointment = await appointmentRepo
      .createQueryBuilder("appointment")
      .setLock("pessimistic_write")
      .where("appointment.id = :id", { id: appointmentId })
      .getOne();

    if (!appointment) {
      throw new AppError(404, "Appointment not found");
    }
    if (appointment.status === AppointmentStatus.CANCELLED) {
      throw new AppError(400, "A cancelled appointment cannot check in");
    }
    if (
      appointment.status === AppointmentStatus.COMPLETED ||
      appointment.status === AppointmentStatus.IN_PROGRESS
    ) {
      throw new AppError(400, "This appointment is already in progress or completed");
    }

    const queueRepo = manager.getRepository(QueueEntry);
    let entry = await queueRepo.findOne({
      where: { appointmentId: appointment.id },
    });

    if (!entry) {
      entry = await queueRepo.save(
        queueRepo.create({
          appointmentId: appointment.id,
          doctorId: appointment.doctorId,
          branchId: appointment.branchId,
          queueDate: appointment.appointmentDate,
          serialNumber: appointment.serialNumber,
          status: QueueStatus.WAITING,
          calledAt: null,
          completedAt: null,
        })
      );
    }

    if (appointment.status === AppointmentStatus.CONFIRMED) {
      appointment.status = AppointmentStatus.CHECKED_IN;
      appointment.version += 1;
      await appointmentRepo.save(appointment);

      await writeAuditLog(
        {
          userId: actor.sub,
          action: "APPOINTMENT_CHECKED_IN",
          entityType: "appointments",
          entityId: appointment.id,
          newValue: { status: appointment.status, queueEntryId: entry.id },
          ipAddress,
        },
        manager
      );
    }

    return { appointment, entry };
  });

  await broadcastQueue(result.entry.doctorId, result.entry.queueDate);
  return result;
}

async function assertDoctorAccess(
  actor: { sub: string; role: string },
  doctorId: string
) {
  if (actor.role !== UserRole.DOCTOR) return;
  const doctor = await AppDataSource.getRepository(Doctor).findOne({
    where: { id: doctorId },
  });
  if (!doctor || doctor.userId !== actor.sub) {
    throw new AppError(403, "Doctors can only manage their own queue");
  }
}

export async function callNextPatient(
  actor: { sub: string; role: string },
  doctorId: string,
  date: string,
  ipAddress: string | null
) {
  await assertDoctorAccess(actor, doctorId);

  const called = await AppDataSource.transaction(async (manager) => {
    const queueRepo = manager.getRepository(QueueEntry);
    const appointmentRepo = manager.getRepository(Appointment);

    const entries = await queueRepo
      .createQueryBuilder("queue")
      .setLock("pessimistic_write")
      .where("queue.doctor_id = :doctorId", { doctorId })
      .andWhere("queue.queue_date = :date", { date })
      .orderBy("queue.serial_number", "ASC")
      .getMany();

    // Finish whoever was being seen.
    for (const entry of entries) {
      if (
        entry.status === QueueStatus.CALLED ||
        entry.status === QueueStatus.IN_CONSULTATION
      ) {
        entry.status = QueueStatus.DONE;
        entry.completedAt = new Date();
        await queueRepo.save(entry);

        const appointment = await appointmentRepo.findOne({
          where: { id: entry.appointmentId },
        });
        if (appointment) {
          appointment.status = AppointmentStatus.COMPLETED;
          appointment.version += 1;
          await appointmentRepo.save(appointment);
        }
      }
    }

    const next = entries.find((e) => e.status === QueueStatus.WAITING);
    if (!next) {
      return null;
    }

    next.status = QueueStatus.CALLED;
    next.calledAt = new Date();
    await queueRepo.save(next);

    const appointment = await appointmentRepo.findOne({
      where: { id: next.appointmentId },
    });
    if (appointment) {
      appointment.status = AppointmentStatus.IN_PROGRESS;
      appointment.version += 1;
      await appointmentRepo.save(appointment);

      const patient = await manager.getRepository(Patient).findOne({
        where: { id: appointment.patientId },
      });
      if (patient?.userId) {
        const notificationRepo = manager.getRepository(Notification);
        await notificationRepo.save(
          notificationRepo.create({
            userId: patient.userId,
            title: "Your turn has come",
            message: `Serial ${next.serialNumber} is now being called. Please go to the doctor's chamber. (Simulated SMS sent)`,
            type: NotificationType.QUEUE,
            isRead: false,
          })
        );
      }
    }

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "QUEUE_CALL_NEXT",
        entityType: "queue_entries",
        entityId: next.id,
        newValue: { serialNumber: next.serialNumber, status: next.status },
        ipAddress,
      },
      manager
    );

    return next;
  });

  const summary = await broadcastQueue(doctorId, date);
  return { called, summary };
}

const ALLOWED_TRANSITIONS: Record<string, QueueStatus[]> = {
  [QueueStatus.WAITING]: [QueueStatus.CALLED, QueueStatus.SKIPPED],
  [QueueStatus.CALLED]: [
    QueueStatus.IN_CONSULTATION,
    QueueStatus.SKIPPED,
    QueueStatus.DONE,
  ],
  [QueueStatus.IN_CONSULTATION]: [QueueStatus.DONE, QueueStatus.SKIPPED],
  [QueueStatus.SKIPPED]: [QueueStatus.WAITING],
  [QueueStatus.DONE]: [],
};

export async function updateQueueStatus(
  actor: { sub: string; role: string },
  queueEntryId: string,
  status: QueueStatus,
  ipAddress: string | null
) {
  const entry = await AppDataSource.transaction(async (manager) => {
    const queueRepo = manager.getRepository(QueueEntry);
    const found = await queueRepo
      .createQueryBuilder("queue")
      .setLock("pessimistic_write")
      .where("queue.id = :id", { id: queueEntryId })
      .getOne();

    if (!found) {
      throw new AppError(404, "Queue entry not found");
    }

    if (actor.role === UserRole.DOCTOR) {
      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: found.doctorId },
      });
      if (!doctor || doctor.userId !== actor.sub) {
        throw new AppError(403, "Doctors can only manage their own queue");
      }
    }

    if (!ALLOWED_TRANSITIONS[found.status].includes(status)) {
      throw new AppError(
        400,
        `Cannot move queue entry from ${found.status} to ${status}`
      );
    }

    const oldValue = { status: found.status };
    found.status = status;
    if (status === QueueStatus.CALLED) found.calledAt = new Date();
    if (status === QueueStatus.DONE) found.completedAt = new Date();
    if (status === QueueStatus.WAITING) {
      found.calledAt = null;
      found.completedAt = null;
    }
    const saved = await queueRepo.save(found);

    const appointmentRepo = manager.getRepository(Appointment);
    const appointment = await appointmentRepo.findOne({
      where: { id: saved.appointmentId },
    });
    if (appointment) {
      if (
        status === QueueStatus.CALLED ||
        status === QueueStatus.IN_CONSULTATION
      ) {
        appointment.status = AppointmentStatus.IN_PROGRESS;
      } else if (status === QueueStatus.DONE) {
        appointment.status = AppointmentStatus.COMPLETED;
      } else if (status === QueueStatus.WAITING) {
        appointment.status = AppointmentStatus.CHECKED_IN;
      }
      appointment.version += 1;
      await appointmentRepo.save(appointment);
    }

    await writeAuditLog(
      {
        userId: actor.sub,
        action: "QUEUE_STATUS_UPDATED",
        entityType: "queue_entries",
        entityId: saved.id,
        oldValue,
        newValue: { status: saved.status },
        ipAddress,
      },
      manager
    );

    return saved;
  });

  await broadcastQueue(entry.doctorId, entry.queueDate);
  return entry;
}