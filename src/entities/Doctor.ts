import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { AuthUser } from "./AuthUser.js";
import { Branch } from "./Branch.js";

@Entity("doctors")
export class Doctor {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @Column({ type: "varchar", length: 120 })
  specialization!: string;

  @Column({ name: "consultation_fee", type: "decimal", precision: 10, scale: 2 })
  consultationFee!: string;

  @Column({ name: "primary_branch_id", type: "uuid" })
  primaryBranchId!: string;

  @ManyToOne(() => AuthUser)
  @JoinColumn({ name: "user_id" })
  user!: AuthUser;

  @ManyToOne(() => Branch)
  @JoinColumn({ name: "primary_branch_id" })
  primaryBranch!: Branch;
}