import "reflect-metadata";
import { DataSource } from "typeorm";
import dotenv from "dotenv";
import { Appointment } from "../entities/Appointment.js";
import { AuditLog } from "../entities/AuditLog.js";
import { Branch } from "../entities/Branch.js";
import { Doctor } from "../entities/Doctor.js";
import { DoctorSchedule } from "../entities/DoctorSchedule.js";
import { Invoice } from "../entities/Invoice.js";
import { LabOrder } from "../entities/LabOrder.js";
import { LabReport } from "../entities/LabReport.js";
import { Notification } from "../entities/Notification.js";
import { Patient } from "../entities/Patient.js";
import { QueueEntry } from "../entities/QueueEntry.js";
import { Transaction } from "../entities/Transaction.js";
import { User } from "../entities/User.js";
import { InitSchema1798483955952 } from "../migrations/1798483955952-InitSchema.js";
import { AuthUser } from "../entities/AuthUser.js";
import { databaseSsl } from "./database-ssl.js";
dotenv.config();

export const AppDataSource = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  ssl: databaseSsl(process.env.DATABASE_URL),
  synchronize: false,
  // Explicit entity list (not a src/**/*.ts glob) so the compiled
  // production build in dist/ can load entities too.
  entities: [
    Appointment,
    AuthUser,
    AuditLog,
    Branch,
    Doctor,
    DoctorSchedule,
    Invoice,
    LabOrder,
    LabReport,
    Notification,
    Patient,
    QueueEntry,
    Transaction,
    User,
  ],
  migrations: [InitSchema1798483955952],
});