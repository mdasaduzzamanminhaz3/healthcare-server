import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from "typeorm";
import { AppointmentStatus } from "./enums.js";

@Entity("appointments")
@Index(["doctorId", "appointmentDate", "slotTime"])
export class Appointment {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "patient_id", type: "uuid" })
  patientId!: string;

  @Column({ name: "doctor_id", type: "uuid" })
  doctorId!: string;

  @Column({ name: "branch_id", type: "uuid" })
  branchId!: string;

  @Column({ name: "appointment_date", type: "date" })
  appointmentDate!: string;

  @Column({ name: "slot_time", type: "varchar", length: 20 })
  slotTime!: string;

  @Column({ name: "serial_number", type: "int" })
  serialNumber!: number;

  @Column({
    type: "enum",
    enum: AppointmentStatus,
    default: AppointmentStatus.CONFIRMED,
  })
  status!: AppointmentStatus;

  @Column({ name: "idempotency_key", type: "varchar", length: 120, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @Column({ type: "int", default: 1 })
  version!: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
