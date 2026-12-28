import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Patient } from "./Patient.js";
import { Doctor } from "./Doctor.js";
import { Branch } from "./Branch.js";
import { LabOrderStatus } from "./enums.js";

@Entity("lab_orders")
export class LabOrder {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "tracking_id", type: "varchar", length: 40, unique: true })
  trackingId!: string;

  @Column({ name: "patient_id", type: "uuid" })
  patientId!: string;

  @Column({ name: "doctor_id", type: "uuid", nullable: true })
  doctorId!: string | null;

  @Column({ name: "branch_id", type: "uuid" })
  branchId!: string;

  @Column({ name: "test_name", type: "varchar", length: 150 })
  testName!: string;

  @Column({ type: "decimal", precision: 10, scale: 2 })
  price!: string;

  @Column({
    type: "enum",
    enum: LabOrderStatus,
    default: LabOrderStatus.ORDERED,
  })
  status!: LabOrderStatus;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;

  @ManyToOne(() => Patient)
  @JoinColumn({ name: "patient_id" })
  patient!: Patient;

  @ManyToOne(() => Doctor, { nullable: true })
  @JoinColumn({ name: "doctor_id" })
  doctor!: Doctor | null;

  @ManyToOne(() => Branch)
  @JoinColumn({ name: "branch_id" })
  branch!: Branch;
}