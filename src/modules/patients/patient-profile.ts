import { ILike } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AuthUser } from "../../entities/AuthUser.js";
import { Patient } from "../../entities/Patient.js";
import { UserRole } from "../../entities/enums.js";
import { todayInDhaka } from "../../utils/dhaka-time.js";

export interface PatientProfileUser {
  id: string;
  name?: string | null;
  email?: string | null;
  role?: string | null;
}

// Self-registered patients only have a Better Auth account; the clinical
// Patient record (with the Health ID) is created here. Called from the
// Better Auth sign-up hook and lazily from booking / own-profile access,
// so accounts created before this fix heal on first use. Idempotent:
// an existing profile for the user is always returned as-is.
export async function ensurePatientProfile(
  user: PatientProfileUser
): Promise<Patient | null> {
  if (user.role && user.role !== UserRole.PATIENT) {
    return null;
  }
  if (!AppDataSource.isInitialized) {
    return null;
  }

  const patientRepo = AppDataSource.getRepository(Patient);
  const existing = await patientRepo.findOne({ where: { userId: user.id } });
  if (existing) {
    return existing;
  }

  let name = user.name?.trim() || null;
  let email = user.email?.trim() || null;
  if (!name || !email) {
    const authUser = await AppDataSource.getRepository(AuthUser).findOne({
      where: { id: user.id },
    });
    name = name || authUser?.name?.trim() || null;
    email = email || authUser?.email?.trim() || null;
  }
  const fullName = (
    name ||
    email?.split("@")[0] ||
    "Patient"
  ).slice(0, 120);

  // Health ID: PT-YYYY-NNNN, continuing after the highest number already
  // issued this year (the seed patient is PT-2026-0001).
  const prefix = `PT-${todayInDhaka().slice(0, 4)}-`;
  const issued = await patientRepo.find({
    where: { healthId: ILike(`${prefix}%`) },
    select: { healthId: true },
  });
  let nextNumber =
    issued.reduce((max, row) => {
      const suffix = Number(row.healthId.slice(prefix.length));
      return Number.isFinite(suffix) ? Math.max(max, suffix) : max;
    }, 0) + 1;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const healthId = `${prefix}${String(nextNumber).padStart(4, "0")}`;
    try {
      return await patientRepo.save(
        patientRepo.create({
          userId: user.id,
          healthId,
          fullName,
          // patients.phone is NOT NULL but sign-up does not collect a
          // phone number; staff/patient can fill the real one in later
          // via PATCH /api/patients/:id.
          phone: "Not provided",
          dateOfBirth: null,
          gender: null,
          bloodGroup: null,
        })
      );
    } catch (err) {
      const pgError = err as { code?: string };
      if (pgError?.code !== "23505") {
        throw err;
      }
      // Either a concurrent request created this user's profile, or the
      // Health ID number was just taken by someone else.
      const raced = await patientRepo.findOne({
        where: { userId: user.id },
      });
      if (raced) {
        return raced;
      }
      nextNumber += 1;
    }
  }

  throw new Error("Could not generate a unique Health ID");
}
