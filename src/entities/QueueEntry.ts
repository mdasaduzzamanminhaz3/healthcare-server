import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Appointment } from "./Appointment.js";
import { Doctor } from "./Doctor.js";
import { Branch } from "./Branch.js";
import { QueueStatus } from "./enums.js";

@Entity("queue_entries")
export class QueueEntry {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "appointment_id", type: "uuid", unique: true })
  appointmentId!: string;

  @Column({ name: "doctor_id", type: "uuid" })
  doctorId!: string;

  @Column({ name: "branch_id", type: "uuid" })
  branchId!: string;

  @Column({ name: "queue_date", type: "date" })
  queueDate!: string;

  @Column({ name: "serial_number", type: "int" })
  serialNumber!: number;

  @Column({
    type: "enum",
    enum: QueueStatus,
    default: QueueStatus.WAITING,
  })
  status!: QueueStatus;

  @Column({ name: "called_at", type: "timestamp", nullable: true })
  calledAt!: Date | null;

  @Column({ name: "completed_at", type: "timestamp", nullable: true })
  completedAt!: Date | null;

  @ManyToOne(() => Appointment)
  @JoinColumn({ name: "appointment_id" })
  appointment!: Appointment;

  @ManyToOne(() => Doctor)
  @JoinColumn({ name: "doctor_id" })
  doctor!: Doctor;

  @ManyToOne(() => Branch)
  @JoinColumn({ name: "branch_id" })
  branch!: Branch;
}