import { Entity, PrimaryColumn, Column } from "typeorm";

// Read-only view of Better Auth's "user" table (Better Auth owns writes).
// Lets other entities declare relations to the logged-in user, e.g.
// Doctor.user, the same way Django ForeignKey points at the auth user.
@Entity("user")
export class AuthUser {
  @PrimaryColumn({ type: "uuid" })
  id!: string;

  @Column({ type: "varchar", length: 150 })
  name!: string;

  @Column({ type: "varchar", length: 150, unique: true })
  email!: string;

  @Column({ type: "varchar", length: 30, default: "PATIENT" })
  role!: string;

  @Column({ type: "uuid", nullable: true })
  branchId!: string | null;

  @Column({ type: "boolean", default: true })
  isActive!: boolean;
}