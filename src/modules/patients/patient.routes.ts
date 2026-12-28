import { Router, Response, NextFunction } from "express";
import { ILike } from "typeorm";
import { z } from "zod";
import { AppDataSource } from "../../config/data-source.js";
import { Patient } from "../../entities/Patient.js";
import { Appointment } from "../../entities/Appointment.js";
import { LabOrder } from "../../entities/LabOrder.js";
import { Invoice } from "../../entities/Invoice.js";
import { UserRole } from "../../entities/enums.js";
import { AuthRequest, requireAuth } from "../../middlewares/auth.js";
import { requireRoles } from "../../middlewares/rbac.js";
import { validate } from "../../middlewares/validate.js";
import { writeAuditLog } from "../audit/audit.service.js";

const router = Router();

const STAFF_ROLES = [
  UserRole.ADMIN,
  UserRole.RECEPTIONIST,
  UserRole.DOCTOR,
  UserRole.LAB_TECH,
  UserRole.PATHOLOGIST,
];

// GET /api/patients/search?q=karim  (staff only, unified across branches)
router.get(
  "/search",
  requireAuth,
  requireRoles(...STAFF_ROLES),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const q = String(req.query.q || "").trim();
      if (!q) {
        return res
          .status(400)
          .json({ success: false, message: "q query is required" });
      }

      const patients = await AppDataSource.getRepository(Patient).find({
        where: [
          { fullName: ILike(`%${q}%`) },
          { phone: ILike(`%${q}%`) },
          { healthId: ILike(`%${q}%`) },
        ],
        order: { createdAt: "DESC" },
        take: 20,
      });

      return res.status(200).json({ success: true, data: patients });
    } catch (err) {
      return next(err);
    }
  }
);

// GET /api/patients/:id/history
router.get(
  "/:id/history",
  requireAuth,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const patient = await AppDataSource.getRepository(Patient).findOne({
        where: { id: String(req.params.id) },
      });
      if (!patient) {
        return res
          .status(404)
          .json({ success: false, message: "Patient not found" });
      }

      if (
        req.user!.role === UserRole.PATIENT &&
        patient.userId !== req.user!.sub
      ) {
        return res
          .status(403)
          .json({ success: false, message: "You can only view your own history" });
      }

      const [appointments, labOrders, invoices] = await Promise.all([
        AppDataSource.getRepository(Appointment).find({
          where: { patientId: patient.id },
          order: { createdAt: "DESC" },
        }),
        AppDataSource.getRepository(LabOrder).find({
          where: { patientId: patient.id },
          order: { createdAt: "DESC" },
        }),
        AppDataSource.getRepository(Invoice).find({
          where: { patientId: patient.id },
          order: { createdAt: "DESC" },
        }),
      ]);

      return res.status(200).json({
        success: true,
        data: { patient, appointments, labOrders, invoices },
      });
    } catch (err) {
      return next(err);
    }
  }
);

const updatePatientSchema = z.object({
  version: z.number().int().min(1),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  dateOfBirth: z.string().date().nullable().optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).nullable().optional(),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .nullable()
    .optional(),
});

// PATCH /api/patients/:id  (optimistic locking via version)
router.patch(
  "/:id",
  requireAuth,
  requireRoles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.PATIENT),
  validate(updatePatientSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const patientRepo = AppDataSource.getRepository(Patient);
      const patient = await patientRepo.findOne({
        where: { id: String(req.params.id) },
      });
      if (!patient) {
        return res
          .status(404)
          .json({ success: false, message: "Patient not found" });
      }

      if (
        req.user!.role === UserRole.PATIENT &&
        patient.userId !== req.user!.sub
      ) {
        return res
          .status(403)
          .json({ success: false, message: "You can only update your own profile" });
      }

      const { version, ...fields } = req.body;
      const result = await patientRepo
        .createQueryBuilder()
        .update(Patient)
        .set({ ...fields, version: version + 1 })
        .where("id = :id AND version = :version", {
          id: patient.id,
          version,
        })
        .execute();

      if (!result.affected) {
        return res.status(409).json({
          success: false,
          message:
            "This patient record was updated by someone else. Please refresh and review the latest data.",
        });
      }

      const updated = await patientRepo.findOne({ where: { id: patient.id } });

      await writeAuditLog({
        userId: req.user!.sub,
        action: "PATIENT_UPDATED",
        entityType: "patients",
        entityId: patient.id,
        oldValue: { ...patient },
        newValue: { ...updated },
        ipAddress: req.ip ?? null,
      });

      return res.status(200).json({ success: true, data: updated });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;