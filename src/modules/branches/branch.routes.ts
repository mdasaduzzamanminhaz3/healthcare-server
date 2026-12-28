import { Router } from "express";
import { listBranches } from "./branch.controller.js";

const router = Router();

// GET /api/branches  (public: patients need branch list before booking)
router.get("/", listBranches);

export default router;