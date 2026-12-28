import "reflect-metadata";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { AppDataSource } from "../config/data-source.js";
import { Branch } from "../entities/Branch.js";
import { User } from "../entities/User.js";
import { Patient } from "../entities/Patient.js";
import { Doctor } from "../entities/Doctor.js";
import { DoctorSchedule } from "../entities/DoctorSchedule.js";
import { UserRole } from "../entities/enums.js";

dotenv.config();

async function seed() {
  await AppDataSource.initialize();

  const branchRepo = AppDataSource.getRepository(Branch);
  const userRepo = AppDataSource.getRepository(User);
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

  const demoPasswordHash = await bcrypt.hash("Demo@1234", 10);

  const demoUsers = [
    { email: "admin@demo.health", fullName: "System Admin", role: UserRole.ADMIN, branchId: null },
    { email: "reception@demo.health", fullName: "Nadia Reception", role: UserRole.RECEPTIONIST, branchId: dhm.id },
    { email: "labtech@demo.health", fullName: "Tariq Lab Tech", role: UserRole.LAB_TECH, branchId: dhm.id },
    { email: "pathologist@demo.health", fullName: "Dr. Farhana Pathologist", role: UserRole.PATHOLOGIST, branchId: dhm.id },
    { email: "doctor@demo.health", fullName: "Dr. Rafiq Medicine", role: UserRole.DOCTOR, branchId: dhm.id },
    { email: "patient@demo.health", fullName: "Karim Patient", role: UserRole.PATIENT, branchId: null },
  ];

  const savedUsers = new Map<string, User>();
  for (const u of demoUsers) {
    let existing = await userRepo.findOne({ where: { email: u.email } });
    if (!existing) {
      existing = await userRepo.save(
        userRepo.create({
          ...u,
          passwordHash: demoPasswordHash,
          isActive: true,
        })
      );
    }
    savedUsers.set(u.email, existing);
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
    await patientRepo.save(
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
  }

  console.log(" Seed completed successfully (password for all demo users: Demo@1234)");
  await AppDataSource.destroy();
}

seed().catch((err) => {
  console.error(" Seed failed:", err);
  process.exit(1);
});
