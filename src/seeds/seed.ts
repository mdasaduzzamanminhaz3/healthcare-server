import "reflect-metadata";
import dotenv from "dotenv";
import { AppDataSource } from "../config/data-source.js";
import { auth } from "../config/auth.js";
import { Branch } from "../entities/Branch.js";
import { Patient } from "../entities/Patient.js";
import { Doctor } from "../entities/Doctor.js";
import { DoctorSchedule } from "../entities/DoctorSchedule.js";
import { UserRole } from "../entities/enums.js";

dotenv.config();

const DEMO_PASSWORD = "Demo@1234";

async function ensureAuthUser(input: {
  email: string;
  fullName: string;
  role: UserRole;
  branchId: string | null;
}): Promise<{ id: string; email: string }> {
  const existing = await AppDataSource.query(
    `SELECT "id", "email" FROM "user" WHERE "email" = $1`,
    [input.email]
  );

  let userId: string;
  if (existing.length > 0) {
    userId = existing[0].id;
  } else {
    const result = await auth.api.signUpEmail({
      body: {
        name: input.fullName,
        email: input.email,
        password: DEMO_PASSWORD,
      },
    });
    userId = result.user.id;
  }

  // Role/branch are server-only fields (input: false), set them directly.
  await AppDataSource.query(
    `UPDATE "user" SET "role" = $1, "branchId" = $2, "isActive" = true WHERE "id" = $3`,
    [input.role, input.branchId, userId]
  );

  return { id: userId, email: input.email };
}

async function seed() {
  await AppDataSource.initialize();

  const branchRepo = AppDataSource.getRepository(Branch);
  const patientRepo = AppDataSource.getRepository(Patient);
  const doctorRepo = AppDataSource.getRepository(Doctor);
  const scheduleRepo = AppDataSource.getRepository(DoctorSchedule);

  let dhm = await branchRepo.findOne({ where: { code: "DHM" } });
  if (!dhm) {
    dhm = await branchRepo.save(
      branchRepo.create({
        name: "Dhanmondi Diagnostic Center",
        code: "DHM",
        address: "House 12, Road 5, Dhanmondi, Dhaka",
        phone: "+8801700000001",
      })
    );
  }

  let utr = await branchRepo.findOne({ where: { code: "UTR" } });
  if (!utr) {
    utr = await branchRepo.save(
      branchRepo.create({
        name: "Uttara Branch Center",
        code: "UTR",
        address: "Sector 7, Road 11, Uttara, Dhaka",
        phone: "+8801700000002",
      })
    );
  }

  const demoUsers = [
    { email: "admin@demo.health", fullName: "System Admin", role: UserRole.ADMIN, branchId: null },
    { email: "reception@demo.health", fullName: "Nadia Reception", role: UserRole.RECEPTIONIST, branchId: dhm.id },
    { email: "labtech@demo.health", fullName: "Tariq Lab Tech", role: UserRole.LAB_TECH, branchId: dhm.id },
    { email: "pathologist@demo.health", fullName: "Dr. Farhana Pathologist", role: UserRole.PATHOLOGIST, branchId: dhm.id },
    { email: "doctor@demo.health", fullName: "Dr. Rafiq Medicine", role: UserRole.DOCTOR, branchId: dhm.id },
    { email: "patient@demo.health", fullName: "Karim Patient", role: UserRole.PATIENT, branchId: null },
  ];

  const savedUsers = new Map<string, { id: string; email: string }>();
  for (const u of demoUsers) {
    const saved = await ensureAuthUser(u);
    savedUsers.set(u.email, saved);
    console.log(` Demo user ready: ${u.email} (${u.role})`);
  }

  const doctorUser = savedUsers.get("doctor@demo.health")!;
  let doctor = await doctorRepo.findOne({ where: { userId: doctorUser.id } });
  if (!doctor) {
    doctor = await doctorRepo.save(
      doctorRepo.create({
        userId: doctorUser.id,
        specialization: "Internal Medicine",
        consultationFee: "800.00",
        primaryBranchId: dhm.id,
      })
    );
  }

  const existingSchedule = await scheduleRepo.findOne({
    where: { doctorId: doctor.id, branchId: dhm.id, dayOfWeek: "TUESDAY" },
  });
  if (!existingSchedule) {
    await scheduleRepo.save(
      scheduleRepo.create({
        doctorId: doctor.id,
        branchId: dhm.id,
        dayOfWeek: "TUESDAY",
        startTime: "10:00",
        endTime: "14:00",
        slotDurationMins: 15,
        isAvailable: true,
      })
    );
  }

  const patientUser = savedUsers.get("patient@demo.health")!;
  let patient = await patientRepo.findOne({ where: { healthId: "PT-2026-0001" } });
  if (!patient) {
    patient = await patientRepo.save(
      patientRepo.create({
        userId: patientUser.id,
        healthId: "PT-2026-0001",
        fullName: "Karim Patient",
        phone: "+8801800000099",
        dateOfBirth: "1995-04-12",
        gender: "MALE",
        bloodGroup: "O+",
        version: 1,
      })
    );
  } else if (patient.userId !== patientUser.id) {
    patient.userId = patientUser.id;
    await patientRepo.save(patient);
  }

  console.log(" Seed completed successfully (password for all demo users: Demo@1234)");
  await AppDataSource.destroy();
  process.exit(0);
}

seed().catch((err) => {
  console.error(" Seed failed:", err);
  process.exit(1);
});