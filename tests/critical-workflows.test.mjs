import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import app from "../dist/app.js";
import { AppDataSource } from "../dist/config/data-source.js";
import { signAccessToken } from "../dist/modules/(auth)/jwt.js";

// Integration tests against the seeded demo database.
// Run `npm run seed` once before `npm test`.

let adminToken;
let patientToken;
let labTechToken;
let pathologistToken;
let doctorId;
let patientId;
let branchId;
let labOrderId;
let bookedAppointmentId;

function tokenFor(user) {
  return signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    branchId: user.branchId,
  });
}

function futureTuesday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 21);
  while (date.getUTCDay() !== 2) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

before(async () => {
  await AppDataSource.initialize();

  const users = await AppDataSource.query(
    `SELECT "id", "email", "role", "branchId" FROM "user"
     WHERE "email" IN ($1, $2, $3, $4)`,
    [
      "admin@demo.health",
      "patient@demo.health",
      "labtech@demo.health",
      "pathologist@demo.health",
    ]
  );
  const byEmail = Object.fromEntries(users.map((u) => [u.email, u]));
  assert.ok(byEmail["admin@demo.health"], "seed demo users first: npm run seed");

  adminToken = tokenFor(byEmail["admin@demo.health"]);
  patientToken = tokenFor(byEmail["patient@demo.health"]);
  labTechToken = tokenFor(byEmail["labtech@demo.health"]);
  pathologistToken = tokenFor(byEmail["pathologist@demo.health"]);

  const [doctor] = await AppDataSource.query(
    `SELECT "id" FROM "doctors" LIMIT 1`
  );
  const [patient] = await AppDataSource.query(
    `SELECT "id" FROM "patients" WHERE "health_id" = 'PT-2026-0001'`
  );
  const [branch] = await AppDataSource.query(
    `SELECT "id" FROM "branches" WHERE "code" = 'DHM'`
  );
  doctorId = doctor.id;
  patientId = patient.id;
  branchId = branch.id;
});

after(async () => {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
});

test("concurrent booking of the same slot: exactly one 201 and one 409", async () => {
  const payload = {
    patientId,
    doctorId,
    branchId,
    appointmentDate: futureTuesday(),
    slotTime: "13:45",
  };

  const [first, second] = await Promise.all([
    request(app)
      .post("/api/appointments")
      .set("Authorization", `Bearer ${adminToken}`)
      .set("Idempotency-Key", `test-concurrent-a-${Date.now()}`)
      .send(payload),
    request(app)
      .post("/api/appointments")
      .set("Authorization", `Bearer ${adminToken}`)
      .set("Idempotency-Key", `test-concurrent-b-${Date.now()}`)
      .send(payload),
  ]);

  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const winner = first.status === 201 ? first : second;
  bookedAppointmentId = winner.body.data.id;
});

test("cancelling an appointment writes an audit log row", async () => {
  const res = await request(app)
    .patch(`/api/appointments/${bookedAppointmentId}/cancel`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({});
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, "CANCELLED");

  const rows = await AppDataSource.query(
    `SELECT "id" FROM "audit_logs"
     WHERE "action" = 'APPOINTMENT_CANCELLED' AND "entity_id" = $1`,
    [bookedAppointmentId]
  );
  assert.equal(rows.length, 1);
});

test("lab order cannot jump ORDERED -> APPROVED (400)", async () => {
  const created = await request(app)
    .post("/api/lab/orders")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      patientId,
      doctorId,
      branchId,
      testName: "Automated Test CBC",
      price: 600,
    });
  assert.equal(created.status, 201);
  labOrderId = created.body.data.id;

  const jump = await request(app)
    .patch(`/api/lab/orders/${labOrderId}/status`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ status: "APPROVED" });
  assert.equal(jump.status, 400);
});

test("patient and lab tech cannot approve a report (403)", async () => {
  const asPatient = await request(app)
    .post(`/api/lab/orders/${labOrderId}/approve`)
    .set("Authorization", `Bearer ${patientToken}`)
    .send({});
  assert.equal(asPatient.status, 403);

  const asLabTech = await request(app)
    .post(`/api/lab/orders/${labOrderId}/approve`)
    .set("Authorization", `Bearer ${labTechToken}`)
    .send({});
  assert.equal(asLabTech.status, 403);
});

test("report approval gate: patient blocked before, allowed after pathologist approval", async () => {
  for (const status of ["SAMPLE_COLLECTED", "IN_LAB_PROCESSING"]) {
    const res = await request(app)
      .patch(`/api/lab/orders/${labOrderId}/status`)
      .set("Authorization", `Bearer ${labTechToken}`)
      .send({ status });
    assert.equal(res.status, 200);
  }

  const submitted = await request(app)
    .post(`/api/lab/orders/${labOrderId}/report`)
    .set("Authorization", `Bearer ${labTechToken}`)
    .send({
      resultData: { hemoglobin: "13.5 g/dL" },
      summaryNotes: "Automated test report",
    });
  assert.equal(submitted.status, 201);

  const blocked = await request(app)
    .get(`/api/lab/orders/${labOrderId}/report`)
    .set("Authorization", `Bearer ${patientToken}`);
  assert.equal(blocked.status, 403);

  const approved = await request(app)
    .post(`/api/lab/orders/${labOrderId}/approve`)
    .set("Authorization", `Bearer ${pathologistToken}`)
    .send({});
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.order.status, "APPROVED");

  const visible = await request(app)
    .get(`/api/lab/orders/${labOrderId}/report`)
    .set("Authorization", `Bearer ${patientToken}`);
  assert.equal(visible.status, 200);
  assert.equal(
    visible.body.data.latestReport.resultData.hemoglobin,
    "13.5 g/dL"
  );

  const rows = await AppDataSource.query(
    `SELECT "id" FROM "audit_logs" WHERE "action" = 'LAB_REPORT_APPROVED'
     AND "new_value"->>'labOrderId' = $1`,
    [labOrderId]
  );
  assert.equal(rows.length, 1);
});