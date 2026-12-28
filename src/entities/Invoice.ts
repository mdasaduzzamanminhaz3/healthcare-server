import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Relation,
} from "typeorm";
import { Patient } from "./Patient.js";
import { Branch } from "./Branch.js";
import { Transaction } from "./Transaction.js";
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

  @ManyToOne(() => Patient)
  @JoinColumn({ name: "patient_id" })
  patient!: Patient;

  @ManyToOne(() => Branch)
  @JoinColumn({ name: "branch_id" })
  branch!: Branch;

  @OneToMany(() => Transaction, (transaction) => transaction.invoice)
  transactions!: Relation<Transaction[]>;
}