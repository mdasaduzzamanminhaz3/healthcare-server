import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";
import { TransactionType } from "./enums.js";

@Entity("transactions")
export class Transaction {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "invoice_id", type: "uuid" })
  invoiceId!: string;

  @Column({ type: "enum", enum: TransactionType })
  type!: TransactionType;

  @Column({ type: "decimal", precision: 10, scale: 2 })
  amount!: string;

  @Column({ name: "payment_method", type: "varchar", length: 40 })
  paymentMethod!: string;

  @Column({ name: "recorded_by", type: "uuid" })
  recordedBy!: string;

  @Column({ type: "text", nullable: true })
  notes!: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
