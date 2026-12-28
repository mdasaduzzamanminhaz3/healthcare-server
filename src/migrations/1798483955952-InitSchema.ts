import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1798483955952 implements MigrationInterface {
    name = 'InitSchema1798483955952'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_appointments_active_slot"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_entity"`);
        await queryRunner.query(`CREATE TABLE "branches" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(120) NOT NULL, "code" character varying(20) NOT NULL, "address" text, "phone" character varying(30), CONSTRAINT "UQ_9c06cbb83feb2f0be6263bd47ee" UNIQUE ("code"), CONSTRAINT "PK_7f37d3b42defea97f1df0d19535" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "doctors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "specialization" character varying(120) NOT NULL, "consultation_fee" numeric(10,2) NOT NULL, "primary_branch_id" uuid NOT NULL, CONSTRAINT "PK_8207e7889b50ee3695c2b8154ff" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "patients" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid, "health_id" character varying(40) NOT NULL, "full_name" character varying(120) NOT NULL, "phone" character varying(30) NOT NULL, "date_of_birth" date, "gender" character varying(20), "blood_group" character varying(10), "version" integer NOT NULL DEFAULT '1', "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_8e055ae22f22ce6a8543c438b6b" UNIQUE ("health_id"), CONSTRAINT "PK_a7f0b9fcbb3469d5ec0b0aceaa7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."users_role_enum" AS ENUM('PATIENT', 'DOCTOR', 'RECEPTIONIST', 'LAB_TECH', 'PATHOLOGIST', 'ADMIN')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying(150) NOT NULL, "password_hash" character varying(255) NOT NULL, "full_name" character varying(120) NOT NULL, "role" "public"."users_role_enum" NOT NULL DEFAULT 'PATIENT', "branch_id" uuid, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`
  CREATE UNIQUE INDEX IF NOT EXISTS "UQ_appointments_active_slot"
  ON "appointments" ("doctor_id", "appointment_date", "slot_time")
  WHERE "status" != 'CANCELLED';
`);

    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
        await queryRunner.query(`DROP TABLE "patients"`);
        await queryRunner.query(`DROP TABLE "doctors"`);
        await queryRunner.query(`DROP TABLE "branches"`);
        await queryRunner.query(`CREATE INDEX "IDX_audit_logs_entity" ON "audit_logs" USING btree ("created_at", "entity_id", "entity_type") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_appointments_active_slot" ON "appointments" USING btree ("appointment_date", "doctor_id", "slot_time") WHERE (status <> 'CANCELLED'::appointments_status_enum)`);
    }

}
