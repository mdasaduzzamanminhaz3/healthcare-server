import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { LabOrder } from "./LabOrder.js";
import { AuthUser } from "./AuthUser.js";

@Entity("lab_reports")
export class LabReport {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "lab_order_id", type: "uuid" })
  labOrderId!: string;

  @Column({ type: "int", default: 1 })
  version!: number;

  @Column({ name: "result_data", type: "jsonb" })
  resultData!: Record<string, unknown>;

  @Column({ name: "summary_notes", type: "text", nullable: true })
  summaryNotes!: string | null;

  @Column({ name: "approved_by", type: "uuid", nullable: true })
  approvedBy!: string | null;

  @Column({ name: "approved_at", type: "timestamp", nullable: true })
  approvedAt!: Date | null;

  @Column({ name: "revision_reason", type: "text", nullable: true })
  revisionReason!: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => LabOrder)
  @JoinColumn({ name: "lab_order_id" })
  labOrder!: LabOrder;

  @ManyToOne(() => AuthUser, { nullable: true })
  @JoinColumn({ name: "approved_by" })
  approver!: AuthUser | null;
}