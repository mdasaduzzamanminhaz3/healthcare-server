import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";
import { InvoiceStatus } from "./enums.js";

@Entity("invoices")
export class Invoice {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "patient_id", type: "uuid" })
  patientId!: string;

  @Column({ name: "branch_id", type: "uuid" })
  branchId!: string;

  @Column({ name: "total_amount", type: "decimal", precision: 10, scale: 2 })
  totalAmount!: string;

  @Column({
    type: "enum",
    enum: InvoiceStatus,
    default: InvoiceStatus.UNPAID,
  })
  status!: InvoiceStatus;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
