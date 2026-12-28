import { ILike } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Patient } from "../../entities/Patient.js";
import { Appointment } from "../../entities/Appointment.js";
import { LabOrder } from "../../entities/LabOrder.js";
import { Invoice } from "../../entities/Invoice.js";
import { UserRole } from "../../entities/enums.js";
import { AppError } from "../../utils/AppError.js";
import { writeAuditLog } from "../audit/audit.service.js";

export async function searchPatients(q: string) {
  return AppDataSource.getRepository(Patient).find({
    where: [
      { fullName: ILike(`%${q}%`) },
      { phone: ILike(`%${q}%`) },
      { healthId: ILike(`%${q}%`) },
    ],
    order: { createdAt: "DESC" },
    take: 20,
  });
}

async function getPatientOrThrow(patientId: string) {
  const patient = await AppDataSource.getRepository(Patient).findOne({
    where: { id: patientId },
  });
  if (!patient) {
    throw new AppError(404, "Patient not found");
  }
  return patient;
}

function assertPatientAccess(
  actor: { sub: string; role: string },
  patient: Patient,
  message: string
) {
  if (actor.role === UserRole.PATIENT && patient.userId !== actor.sub) {
    throw new AppError(403, message);
  }
}

export async function getPatientHistory(
  actor: { sub: string; role: string },
  patientId: string
) {
  const patient = await getPatientOrThrow(patientId);
  assertPatientAccess(actor, patient, "You can only view your own history");

  const [appointments, labOrders, invoices] = await Promise.all([
    AppDataSource.getRepository(Appointment).find({
      where: { patientId: patient.id },
      order: { createdAt: "DESC" },
    }),
    AppDataSource.getRepository(LabOrder).find({
      where: { patientId: patient.id },
      order: { createdAt: "DESC" },
    }),
    AppDataSource.getRepository(Invoice).find({
      where: { patientId: patient.id },
      order: { createdAt: "DESC" },
    }),
  ]);

  return { patient, appointments, labOrders, invoices };
}

export async function updatePatient(
  actor: { sub: string; role: string },
  patientId: string,
  input: Record<string, unknown> & { version: number },
  ipAddress: string | null
) {
  const patientRepo = AppDataSource.getRepository(Patient);
  const patient = await getPatientOrThrow(patientId);
  assertPatientAccess(actor, patient, "You can only update your own profile");

  const { version, ...fields } = input;
  const result = await patientRepo
    .createQueryBuilder()
    .update(Patient)
    .set({ ...fields, version: version + 1 })
    .where("id = :id AND version = :version", { id: patient.id, version })
    .execute();

  if (!result.affected) {
    throw new AppError(
      409,
      "This patient record was updated by someone else. Please refresh and review the latest data."
    );
  }

  const updated = await patientRepo.findOne({ where: { id: patient.id } });

  await writeAuditLog({
    userId: actor.sub,
    action: "PATIENT_UPDATED",
    entityType: "patients",
    entityId: patient.id,
    oldValue: { ...patient },
    newValue: { ...updated },
    ipAddress,
  });

  return updated;
}