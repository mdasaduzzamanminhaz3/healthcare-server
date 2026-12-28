import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { AuthUser } from "./AuthUser.js";

@Entity("audit_logs")
export class AuditLog {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "user_id", type: "uuid", nullable: true })
  userId!: string | null;

  @Column({ type: "varchar", length: 80 })
  action!: string;

  @Column({ name: "entity_type", type: "varchar", length: 80 })
  entityType!: string;

  @Column({ name: "entity_id", type: "varchar", length: 120 })
  entityId!: string;

  @Column({ name: "old_value", type: "jsonb", nullable: true })
  oldValue!: Record<string, unknown> | null;

  @Column({ name: "new_value", type: "jsonb", nullable: true })
  newValue!: Record<string, unknown> | null;

  @Column({ name: "ip_address", type: "varchar", length: 64, nullable: true })
  ipAddress!: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => AuthUser, { nullable: true })
  @JoinColumn({ name: "user_id" })
  user!: AuthUser | null;
}