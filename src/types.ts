import { TransactionType } from "./entities/enums.js";

// All shared types live here, so service files contain only logic.
// (Like Django: models in entities/, input shapes here, logic in services.)

// The logged-in user, decoded from the JWT. Passed to services as `actor`.
export interface Actor {
  sub: string;
  role: string;
}

export interface BridgeUser {
  id: string;
  email: string;
  role: string | null;
  branchId: string | null;
  isActive: boolean | null;
}

export interface BookAppointmentInput {
  patientId?: string;
  doctorId: string;
  branchId?: string;
  appointmentDate: string;
  slotTime: string;
}

export interface ScheduleInput {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  slotDurationMins: number;
  isAvailable: boolean;
  branchId?: string;
}

export interface CreateLabOrderInput {
  patientId: string;
  doctorId?: string;
  branchId: string;
  testName: string;
  price: number;
}

export interface SubmitReportInput {
  resultData: Record<string, unknown>;
  summaryNotes?: string;
  revisionReason?: string;
}

export interface InvoiceTotals {
  totalAmount: number;
  paidAmount: number;
  discountAmount: number;
  refundedAmount: number;
  dueAmount: number;
}

export interface AddTransactionInput {
  type: TransactionType;
  amount: number;
  paymentMethod: string;
  notes?: string;
}

export interface AuditInput {
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ipAddress?: string | null;
}