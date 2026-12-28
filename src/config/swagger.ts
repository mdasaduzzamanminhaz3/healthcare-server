import swaggerUi from "swagger-ui-express";
import { Express } from "express";

// Helper to keep endpoint definitions short.
// Every new feature route must be added to `paths` below,
// otherwise it will not appear in Swagger UI.
function op(
  tag: string,
  summary: string,
  options: {
    security?: boolean;
    parameters?: unknown[];
    requestBody?: unknown;
    responses?: Record<string, { description: string }>;
  } = {}
) {
  return {
    tags: [tag],
    summary,
    ...(options.security ? { security: [{ bearerAuth: [] }] } : {}),
    ...(options.parameters ? { parameters: options.parameters } : {}),
    ...(options.requestBody
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: options.requestBody },
            },
          },
        }
      : {}),
    responses: options.responses || {
      "200": { description: "Success" },
    },
  };
}

const idParam = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};

const swaggerDocument = {
  openapi: "3.0.0",
  info: {
    title: "Healthcare & Diagnostic Center API",
    version: "1.0.0",
    description:
      "Multi-branch healthcare and diagnostic center management API. Authentication is handled by Better Auth (email/password + session), with JWT access/refresh tokens issued for role-based API access. Demo users (password Demo@1234): admin@demo.health, reception@demo.health, labtech@demo.health, pathologist@demo.health, doctor@demo.health, patient@demo.health.",
  },
  servers: [{ url: "http://localhost:5000", description: "Local development server" }],
  tags: [
    { name: "Health", description: "Server health check" },
    { name: "Auth", description: "Better Auth + JWT bridge endpoints" },
    { name: "Branches", description: "Diagnostic center branches" },
    { name: "Doctors", description: "Doctors, slots and schedules" },
    { name: "Patients", description: "Unified patient profile across branches" },
    { name: "Appointments", description: "Booking with double-booking prevention" },
    { name: "Queue", description: "Live queue (Socket.io room doctor:{doctorId}:{date}, event queue:updated)" },
    { name: "Notifications", description: "My notifications" },
    { name: "Lab", description: "Diagnostic lab orders and report approval workflow" },
    { name: "Billing", description: "Invoices and append-only transaction ledger" },
{ name: "Admin", description: "Analytics and audit logs (admin only)" },
],
  paths: {
    "/health": {
      get: op("Health", "Check server health"),
    },
    "/api/auth/sign-up/email": {
      post: op("Auth", "Register a new user (default role: PATIENT)", {
        requestBody: {
          type: "object",
          required: ["name", "email", "password"],
          properties: {
            name: { type: "string", example: "Test Patient" },
            email: { type: "string", format: "email", example: "patient@demo.health" },
            password: { type: "string", format: "password", example: "Demo@1234" },
          },
        },
      }),
    },
    "/api/auth/sign-in/email": {
      post: op("Auth", "Sign in with email and password (sets session cookie)", {
        requestBody: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email", example: "admin@demo.health" },
            password: { type: "string", format: "password", example: "Demo@1234" },
          },
        },
        responses: {
          "200": { description: "Signed in, session cookie set" },
          "401": { description: "Invalid email or password" },
        },
      }),
    },
    "/api/auth/token": {
      post: op("Auth", "Issue JWT access + refresh tokens from Better Auth session cookie", {
        responses: {
          "200": { description: "JWT token pair with user role and branchId" },
          "401": { description: "No active session" },
        },
      }),
    },
    "/api/auth/refresh": {
      post: op("Auth", "Refresh JWT token pair", {
        requestBody: {
          type: "object",
          required: ["refreshToken"],
          properties: { refreshToken: { type: "string" } },
        },
        responses: {
          "200": { description: "New JWT token pair" },
          "401": { description: "Invalid or expired refresh token" },
        },
      }),
    },
    "/api/auth/me": {
      get: op("Auth", "Get current user from Bearer access token", {
        security: true,
      }),
    },
    "/api/auth/get-session": {
      get: op("Auth", "Get current Better Auth session and user"),
    },
    "/api/auth/sign-out": {
      post: op("Auth", "Sign out current session"),
    },
    "/api/branches": {
      get: op("Branches", "List all branches (public)"),
    },
    "/api/doctors": {
      get: op("Doctors", "List doctors with specialization, fee and branch (public)"),
    },
    "/api/doctors/{id}/slots": {
      get: op("Doctors", "Get available appointment slots for a date (public)", {
        parameters: [
          idParam,
          {
            name: "date",
            in: "query",
            required: true,
            schema: { type: "string", example: "2026-12-29" },
          },
        ],
      }),
    },
    "/api/doctors/{id}/schedule": {
      patch: op(
        "Doctors",
        "Create/update doctor schedule (ADMIN, RECEPTIONIST, or the doctor). Setting isAvailable=false notifies affected confirmed patients.",
        {
          security: true,
          parameters: [idParam],
          requestBody: {
            type: "object",
            required: ["dayOfWeek", "startTime", "endTime"],
            properties: {
              dayOfWeek: {
                type: "string",
                enum: ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"],
                example: "TUESDAY",
              },
              startTime: { type: "string", example: "10:00" },
              endTime: { type: "string", example: "14:00" },
              slotDurationMins: { type: "integer", example: 15 },
              isAvailable: { type: "boolean", example: true },
              branchId: { type: "string", format: "uuid" },
            },
          },
        }
      ),
    },
    "/api/patients/search": {
      get: op("Patients", "Search patients by name, phone or Health ID (staff only)", {
        security: true,
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            schema: { type: "string", example: "karim" },
          },
        ],
      }),
    },
    "/api/patients/{id}/history": {
      get: op("Patients", "Patient history: appointments, lab orders, invoices", {
        security: true,
        parameters: [idParam],
      }),
    },
    "/api/patients/{id}": {
      patch: op(
        "Patients",
        "Update patient profile with optimistic locking (send current version; stale version returns 409)",
        {
          security: true,
          parameters: [idParam],
          requestBody: {
            type: "object",
            required: ["version"],
            properties: {
              version: { type: "integer", example: 1 },
              fullName: { type: "string" },
              phone: { type: "string", example: "+8801800000100" },
              dateOfBirth: { type: "string", format: "date" },
              gender: { type: "string", enum: ["MALE", "FEMALE", "OTHER"] },
              bloodGroup: {
                type: "string",
                enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
              },
            },
          },
          responses: {
            "200": { description: "Patient updated, version incremented" },
            "409": { description: "Record was updated by someone else, refresh first" },
          },
        }
      ),
    },
    "/api/appointments": {
      post: op(
        "Appointments",
        "Book an appointment (PATIENT books for self; RECEPTIONIST/ADMIN pass patientId). Send Idempotency-Key header to prevent duplicate booking on retry. Same slot booked twice returns 409.",
        {
          security: true,
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: false,
              schema: { type: "string", example: "booking-001" },
            },
          ],
          requestBody: {
            type: "object",
            required: ["doctorId", "appointmentDate", "slotTime"],
            properties: {
              patientId: { type: "string", format: "uuid" },
              doctorId: { type: "string", format: "uuid" },
              branchId: { type: "string", format: "uuid" },
              appointmentDate: { type: "string", example: "2027-01-05" },
              slotTime: { type: "string", example: "10:00" },
            },
          },
          responses: {
            "201": { description: "Appointment booked with serial number" },
            "409": { description: "This slot has just been booked" },
          },
        }
      ),
      get: op(
        "Appointments",
        "List appointments (patients see own, doctors see own; filter by date/doctorId/status)",
        {
          security: true,
          parameters: [
            { name: "date", in: "query", schema: { type: "string", example: "2027-01-05" } },
            { name: "doctorId", in: "query", schema: { type: "string", format: "uuid" } },
            { name: "status", in: "query", schema: { type: "string", example: "CONFIRMED" } },
          ],
        }
      ),
    },
    "/api/appointments/{id}/cancel": {
      patch: op("Appointments", "Cancel an appointment (frees the slot)", {
        security: true,
        parameters: [idParam],
      }),
    },
    "/api/queue/check-in/{appointmentId}": {
  post: op("Queue", "Reception check-in: confirmed appointment enters the live queue", {
    security: true,
    parameters: [
      { name: "appointmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    ],
  }),
},
"/api/queue/{doctorId}/{date}": {
  get: op("Queue", "Get live queue for a doctor and date (polling fallback for Socket.io)", {
    security: true,
    parameters: [
      { name: "doctorId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      { name: "date", in: "path", required: true, schema: { type: "string", example: "2027-01-05" } },
    ],
  }),
},
"/api/queue/{doctorId}/call-next": {
  post: op("Queue", "Doctor calls the next patient (broadcasts queue:updated via Socket.io, notifies the patient)", {
    security: true,
    parameters: [
      { name: "doctorId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    ],
    requestBody: {
      type: "object",
      properties: { date: { type: "string", example: "2027-01-05" } },
    },
  }),
},
"/api/queue/{id}/status": {
  patch: op("Queue", "Update queue entry status (WAITING, CALLED, IN_CONSULTATION, SKIPPED, DONE)", {
    security: true,
    parameters: [idParam],
    requestBody: {
      type: "object",
      required: ["status"],
      properties: {
        status: { type: "string", enum: ["WAITING", "CALLED", "IN_CONSULTATION", "SKIPPED", "DONE"] },
      },
    },
  }),
},
"/api/notifications": {
  get: op("Notifications", "My notifications with unread count", { security: true }),
},
"/api/notifications/{id}/read": {
  patch: op("Notifications", "Mark a notification as read", {
    security: true,
    parameters: [idParam],
  }),
    },
    "/api/lab/orders": {
  post: op("Lab", "Create a lab test order (reception/doctor/lab tech/admin)", {
    security: true,
    requestBody: {
      type: "object",
      required: ["patientId", "branchId", "testName", "price"],
      properties: {
        patientId: { type: "string", format: "uuid" },
        doctorId: { type: "string", format: "uuid" },
        branchId: { type: "string", format: "uuid" },
        testName: { type: "string", example: "Complete Blood Count (CBC)" },
        price: { type: "number", example: 600 },
      },
    },
    responses: { "201": { description: "Lab order created with tracking ID" } },
  }),
  get: op("Lab", "List lab orders (patients see own; filter by status/branchId)", {
    security: true,
    parameters: [
      { name: "status", in: "query", schema: { type: "string", example: "ORDERED" } },
      { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
    ],
  }),
},
"/api/lab/orders/{id}/status": {
  patch: op("Lab", "Move lab order forward (ORDERED -> SAMPLE_COLLECTED -> IN_LAB_PROCESSING, APPROVED -> DELIVERED). Skipped/backward transitions return 400.", {
    security: true,
    parameters: [idParam],
    requestBody: {
      type: "object",
      required: ["status"],
      properties: {
        status: { type: "string", enum: ["ORDERED", "SAMPLE_COLLECTED", "IN_LAB_PROCESSING", "PENDING_APPROVAL", "APPROVED", "DELIVERED"], example: "SAMPLE_COLLECTED" },
      },
    },
  }),
},
"/api/lab/orders/{id}/report": {
  post: op("Lab", "Lab tech submits report result (new version, moves order to PENDING_APPROVAL). Correcting an approved report requires revisionReason.", {
    security: true,
    parameters: [idParam],
    requestBody: {
      type: "object",
      required: ["resultData"],
      properties: {
        resultData: { type: "object", example: { hemoglobin: "13.5 g/dL", wbc: "7000 /cumm", platelet: "250000 /cumm" } },
        summaryNotes: { type: "string", example: "Within normal range" },
        revisionReason: { type: "string", example: "Corrected platelet count after re-check" },
      },
    },
  }),
  get: op("Lab", "Get lab report with all versions (patients only after approval, otherwise 403)", {
    security: true,
    parameters: [idParam],
  }),
},
"/api/lab/orders/{id}/approve": {
  post: op("Lab", "Approve report (PATHOLOGIST or DOCTOR only; patient/lab tech get 403). Notifies the patient.", {
    security: true,
    parameters: [idParam],
  }),
},
"/api/billing/invoices": {
  post: op("Billing", "Create an invoice (reception/admin)", {
    security: true,
    requestBody: {
      type: "object",
      required: ["patientId", "branchId", "totalAmount"],
      properties: {
        patientId: { type: "string", format: "uuid" },
        branchId: { type: "string", format: "uuid" },
        totalAmount: { type: "number", example: 1400 },
      },
    },
    responses: { "201": { description: "Invoice created (UNPAID)" } },
  }),
  get: op("Billing", "List invoices with paid/discount/refund/due (patients see own)", {
    security: true,
    parameters: [
      { name: "status", in: "query", schema: { type: "string", example: "PARTIAL" } },
      { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
    ],
  }),
},
"/api/billing/invoices/{id}": {
  get: op("Billing", "Invoice detail with full transaction ledger", {
    security: true,
    parameters: [idParam],
  }),
},
"/api/billing/invoices/{id}/transactions": {
  post: op("Billing", "Record PAYMENT, DISCOUNT or REFUND (append-only ledger, partial payments supported, overpayment returns 400)", {
    security: true,
    parameters: [idParam],
    requestBody: {
      type: "object",
      required: ["type", "amount", "paymentMethod"],
      properties: {
        type: { type: "string", enum: ["PAYMENT", "DISCOUNT", "REFUND"], example: "PAYMENT" },
        amount: { type: "number", example: 500 },
        paymentMethod: { type: "string", example: "CASH" },
        notes: { type: "string", example: "Partial payment at reception" },
      },
    },
  }),
},
"/api/billing/summary": {
  get: op("Billing", "Branch-wise billing summary: billed, collected, discount, due", {
    security: true,
  }),
},
"/api/admin/analytics": {
  get: op("Admin", "Admin dashboard analytics: patients, doctors, appointments, lab, queue, billing", {
    security: true,
  }),
},
"/api/audit-logs": {
  get: op("Admin", "Append-only audit logs (admin only, read-only). Filter by entityType/action.", {
    security: true,
    parameters: [
      { name: "entityType", in: "query", schema: { type: "string", example: "lab_reports" } },
      { name: "action", in: "query", schema: { type: "string", example: "LAB_REPORT_APPROVED" } },
      { name: "limit", in: "query", schema: { type: "integer", example: 50 } },
    ],
  }),
},
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
};

export function setupSwagger(app: Express) {
  app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument, {
      customSiteTitle: "Healthcare API Docs",
    })
  );
}