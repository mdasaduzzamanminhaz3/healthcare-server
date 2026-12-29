import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Initial schema for a fresh PostgreSQL database.
 *
 * Creates everything the application needs in one step:
 * - Better Auth tables ("user", "session", "account", "verification"),
 *   matching the schema Better Auth's own CLI generates for this project's
 *   config (uuid ids, role/branchId/isActive additional fields), so no
 *   separate `npx @better-auth/cli migrate` step is required.
 * - All domain tables with foreign keys, enum types and unique constraints
 *   matching the TypeORM entities.
 * - The partial unique index that guarantees no double-booking, and the
 *   partial unique index on appointment idempotency keys.
 */
export class InitSchema1798483955952 implements MigrationInterface {
  name = "InitSchema1798483955952";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const statements = [
      // Better Auth tables
      `CREATE TABLE "user" ("id" uuid DEFAULT pg_catalog.gen_random_uuid() NOT NULL PRIMARY KEY, "name" text NOT NULL, "email" text NOT NULL UNIQUE, "emailVerified" boolean NOT NULL, "image" text, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "role" text, "branchId" text, "isActive" boolean)`,
      `CREATE TABLE "session" ("id" uuid DEFAULT pg_catalog.gen_random_uuid() NOT NULL PRIMARY KEY, "expiresAt" timestamptz NOT NULL, "token" text NOT NULL UNIQUE, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text, "userId" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE)`,
      `CREATE TABLE "account" ("id" uuid DEFAULT pg_catalog.gen_random_uuid() NOT NULL PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz NOT NULL)`,
      `CREATE TABLE "verification" ("id" uuid DEFAULT pg_catalog.gen_random_uuid() NOT NULL PRIMARY KEY, "identifier" text NOT NULL, "value" text NOT NULL, "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
      `CREATE INDEX "session_userId_idx" ON "session" ("userId")`,
      `CREATE INDEX "account_userId_idx" ON "account" ("userId")`,
      `CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier")`,
      // Enum types
      `CREATE TYPE "public"."users_role_enum" AS ENUM('PATIENT', 'DOCTOR', 'RECEPTIONIST', 'LAB_TECH', 'PATHOLOGIST', 'ADMIN')`,
      `CREATE TYPE "public"."appointments_status_enum" AS ENUM('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`,
      `CREATE TYPE "public"."queue_entries_status_enum" AS ENUM('WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED', 'DONE')`,
      `CREATE TYPE "public"."lab_orders_status_enum" AS ENUM('ORDERED', 'SAMPLE_COLLECTED', 'IN_LAB_PROCESSING', 'PENDING_APPROVAL', 'APPROVED', 'DELIVERED')`,
      `CREATE TYPE "public"."invoices_status_enum" AS ENUM('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED')`,
      `CREATE TYPE "public"."transactions_type_enum" AS ENUM('PAYMENT', 'DISCOUNT', 'REFUND')`,
      `CREATE TYPE "public"."notifications_type_enum" AS ENUM('APPOINTMENT', 'QUEUE', 'SCHEDULE_CHANGE', 'LAB_REPORT', 'BILLING')`,
      // Domain tables
      `CREATE TABLE "branches" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(120) NOT NULL, "code" character varying(20) NOT NULL, "address" text, "phone" character varying(30), CONSTRAINT "UQ_branches_code" UNIQUE ("code"), CONSTRAINT "PK_branches" PRIMARY KEY ("id"))`,
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "email" character varying(150) NOT NULL, "password_hash" character varying(255) NOT NULL, "full_name" character varying(120) NOT NULL, "role" "public"."users_role_enum" NOT NULL DEFAULT 'PATIENT', "branch_id" uuid, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_users_email" UNIQUE ("email"), CONSTRAINT "PK_users" PRIMARY KEY ("id"), CONSTRAINT "FK_users_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "patients" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid, "health_id" character varying(40) NOT NULL, "full_name" character varying(120) NOT NULL, "phone" character varying(30) NOT NULL, "date_of_birth" date, "gender" character varying(20), "blood_group" character varying(10), "version" integer NOT NULL DEFAULT 1, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_patients_health_id" UNIQUE ("health_id"), CONSTRAINT "PK_patients" PRIMARY KEY ("id"), CONSTRAINT "FK_patients_user" FOREIGN KEY ("user_id") REFERENCES "user"("id"))`,
      `CREATE TABLE "doctors" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "specialization" character varying(120) NOT NULL, "consultation_fee" numeric(10,2) NOT NULL, "primary_branch_id" uuid NOT NULL, CONSTRAINT "PK_doctors" PRIMARY KEY ("id"), CONSTRAINT "FK_doctors_user" FOREIGN KEY ("user_id") REFERENCES "user"("id"), CONSTRAINT "FK_doctors_branch" FOREIGN KEY ("primary_branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "doctor_schedules" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "doctor_id" uuid NOT NULL, "branch_id" uuid NOT NULL, "day_of_week" character varying(15) NOT NULL, "start_time" character varying(10) NOT NULL, "end_time" character varying(10) NOT NULL, "slot_duration_mins" integer NOT NULL DEFAULT 15, "is_available" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_doctor_schedules" PRIMARY KEY ("id"), CONSTRAINT "FK_schedules_doctor" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id"), CONSTRAINT "FK_schedules_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "appointments" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "patient_id" uuid NOT NULL, "doctor_id" uuid NOT NULL, "branch_id" uuid NOT NULL, "appointment_date" date NOT NULL, "slot_time" character varying(20) NOT NULL, "serial_number" integer NOT NULL, "status" "public"."appointments_status_enum" NOT NULL DEFAULT 'CONFIRMED', "idempotency_key" character varying(120), "version" integer NOT NULL DEFAULT 1, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_appointments" PRIMARY KEY ("id"), CONSTRAINT "FK_appointments_patient" FOREIGN KEY ("patient_id") REFERENCES "patients"("id"), CONSTRAINT "FK_appointments_doctor" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id"), CONSTRAINT "FK_appointments_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "queue_entries" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "appointment_id" uuid NOT NULL, "doctor_id" uuid NOT NULL, "branch_id" uuid NOT NULL, "queue_date" date NOT NULL, "serial_number" integer NOT NULL, "status" "public"."queue_entries_status_enum" NOT NULL DEFAULT 'WAITING', "called_at" TIMESTAMP, "completed_at" TIMESTAMP, CONSTRAINT "UQ_queue_entries_appointment" UNIQUE ("appointment_id"), CONSTRAINT "PK_queue_entries" PRIMARY KEY ("id"), CONSTRAINT "FK_queue_appointment" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id"), CONSTRAINT "FK_queue_doctor" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id"), CONSTRAINT "FK_queue_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "lab_orders" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tracking_id" character varying(40) NOT NULL, "patient_id" uuid NOT NULL, "doctor_id" uuid, "branch_id" uuid NOT NULL, "test_name" character varying(150) NOT NULL, "price" numeric(10,2) NOT NULL, "status" "public"."lab_orders_status_enum" NOT NULL DEFAULT 'ORDERED', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_lab_orders_tracking_id" UNIQUE ("tracking_id"), CONSTRAINT "PK_lab_orders" PRIMARY KEY ("id"), CONSTRAINT "FK_lab_orders_patient" FOREIGN KEY ("patient_id") REFERENCES "patients"("id"), CONSTRAINT "FK_lab_orders_doctor" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id"), CONSTRAINT "FK_lab_orders_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "lab_reports" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "lab_order_id" uuid NOT NULL, "version" integer NOT NULL DEFAULT 1, "result_data" jsonb NOT NULL, "summary_notes" text, "approved_by" uuid, "approved_at" TIMESTAMP, "revision_reason" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_lab_reports_order_version" UNIQUE ("lab_order_id", "version"), CONSTRAINT "PK_lab_reports" PRIMARY KEY ("id"), CONSTRAINT "FK_lab_reports_order" FOREIGN KEY ("lab_order_id") REFERENCES "lab_orders"("id"), CONSTRAINT "FK_lab_reports_approver" FOREIGN KEY ("approved_by") REFERENCES "user"("id"))`,
      `CREATE TABLE "invoices" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "patient_id" uuid NOT NULL, "branch_id" uuid NOT NULL, "total_amount" numeric(10,2) NOT NULL, "status" "public"."invoices_status_enum" NOT NULL DEFAULT 'UNPAID', "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_invoices" PRIMARY KEY ("id"), CONSTRAINT "FK_invoices_patient" FOREIGN KEY ("patient_id") REFERENCES "patients"("id"), CONSTRAINT "FK_invoices_branch" FOREIGN KEY ("branch_id") REFERENCES "branches"("id"))`,
      `CREATE TABLE "transactions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "invoice_id" uuid NOT NULL, "type" "public"."transactions_type_enum" NOT NULL, "amount" numeric(10,2) NOT NULL, "payment_method" character varying(40) NOT NULL, "recorded_by" uuid NOT NULL, "notes" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_transactions" PRIMARY KEY ("id"), CONSTRAINT "FK_transactions_invoice" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id"), CONSTRAINT "FK_transactions_recorder" FOREIGN KEY ("recorded_by") REFERENCES "user"("id"))`,
      `CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "title" character varying(160) NOT NULL, "message" text NOT NULL, "type" "public"."notifications_type_enum" NOT NULL, "is_read" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_notifications" PRIMARY KEY ("id"), CONSTRAINT "FK_notifications_user" FOREIGN KEY ("user_id") REFERENCES "user"("id"))`,
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid, "action" character varying(80) NOT NULL, "entity_type" character varying(80) NOT NULL, "entity_id" character varying(120) NOT NULL, "old_value" jsonb, "new_value" jsonb, "ip_address" character varying(64), "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id"), CONSTRAINT "FK_audit_logs_user" FOREIGN KEY ("user_id") REFERENCES "user"("id"))`,
      // Indexes: final database-level guarantee against double-booking
      // (one active appointment per doctor/date/slot; cancelled slots can
      // be rebooked) and idempotency-key uniqueness.
      `CREATE UNIQUE INDEX "uq_appointments_active_slot" ON "appointments" ("doctor_id", "appointment_date", "slot_time") WHERE "status" <> 'CANCELLED'`,
      `CREATE UNIQUE INDEX "uq_appointments_idempotency_key" ON "appointments" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL`,
      `CREATE INDEX "IDX_appointments_doctor_date_slot" ON "appointments" ("doctor_id", "appointment_date", "slot_time")`,
      `CREATE INDEX "IDX_audit_logs_entity" ON "audit_logs" ("entity_type", "entity_id", "created_at")`,
    ];
    for (const statement of statements) {
      await queryRunner.query(statement);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const statements = [
      `DROP INDEX "IDX_audit_logs_entity"`,
      `DROP INDEX "IDX_appointments_doctor_date_slot"`,
      `DROP INDEX "uq_appointments_idempotency_key"`,
      `DROP INDEX "uq_appointments_active_slot"`,
      `DROP TABLE "audit_logs"`,
      `DROP TABLE "notifications"`,
      `DROP TABLE "transactions"`,
      `DROP TABLE "invoices"`,
      `DROP TABLE "lab_reports"`,
      `DROP TABLE "lab_orders"`,
      `DROP TABLE "queue_entries"`,
      `DROP TABLE "appointments"`,
      `DROP TABLE "doctor_schedules"`,
      `DROP TABLE "doctors"`,
      `DROP TABLE "patients"`,
      `DROP TABLE "users"`,
      `DROP TABLE "branches"`,
      `DROP TYPE "public"."notifications_type_enum"`,
      `DROP TYPE "public"."transactions_type_enum"`,
      `DROP TYPE "public"."invoices_status_enum"`,
      `DROP TYPE "public"."lab_orders_status_enum"`,
      `DROP TYPE "public"."queue_entries_status_enum"`,
      `DROP TYPE "public"."appointments_status_enum"`,
      `DROP TYPE "public"."users_role_enum"`,
      `DROP INDEX "verification_identifier_idx"`,
      `DROP INDEX "account_userId_idx"`,
      `DROP INDEX "session_userId_idx"`,
      `DROP TABLE "verification"`,
      `DROP TABLE "account"`,
      `DROP TABLE "session"`,
      `DROP TABLE "user"`,
    ];
    for (const statement of statements) {
      await queryRunner.query(statement);
    }
  }
}
