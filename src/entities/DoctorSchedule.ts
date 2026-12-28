import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Doctor } from "./Doctor.js";
import { Branch } from "./Branch.js";

@Entity("doctor_schedules")
export class DoctorSchedule {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "doctor_id", type: "uuid" })
  doctorId!: string;

  @Column({ name: "branch_id", type: "uuid" })
  branchId!: string;

  @Column({ name: "day_of_week", type: "varchar", length: 15 })
  dayOfWeek!: string;

  @Column({ name: "start_time", type: "varchar", length: 10 })
  startTime!: string;

  @Column({ name: "end_time", type: "varchar", length: 10 })
  endTime!: string;

  @Column({ name: "slot_duration_mins", type: "int", default: 15 })
  slotDurationMins!: number;

  @Column({ name: "is_available", type: "boolean", default: true })
  isAvailable!: boolean;

  @ManyToOne(() => Doctor)
  @JoinColumn({ name: "doctor_id" })
  doctor!: Doctor;

  @ManyToOne(() => Branch)
  @JoinColumn({ name: "branch_id" })
  branch!: Branch;
}