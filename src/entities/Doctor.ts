import { Entity, PrimaryGeneratedColumn, Column } from "typeorm";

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
}
