import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { AuthUser } from "./AuthUser.js";

@Entity("patients")
export class Patient {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "user_id", type: "uuid", nullable: true })
  userId!: string | null;

  @Column({ name: "health_id", type: "varchar", length: 40, unique: true })
  healthId!: string;

  @Column({ name: "full_name", type: "varchar", length: 120 })
  fullName!: string;

  @Column({ type: "varchar", length: 30 })
  phone!: string;

  @Column({ name: "date_of_birth", type: "date", nullable: true })
  dateOfBirth!: string | null;

  @Column({ type: "varchar", length: 20, nullable: true })
  gender!: string | null;

  @Column({ name: "blood_group", type: "varchar", length: 10, nullable: true })
  bloodGroup!: string | null;

  @Column({ type: "int", default: 1 })
  version!: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => AuthUser, { nullable: true })
  @JoinColumn({ name: "user_id" })
  user!: AuthUser | null;
}