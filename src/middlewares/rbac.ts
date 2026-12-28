import { Response, NextFunction } from "express";
import { AuthRequest } from "./auth.js";
import { UserRole } from "../entities/enums.js";

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthenticated" });
    }
    if (!allowedRoles.includes(req.user.role as UserRole)) {
      return res.status(403).json({ message: "Forbidden: insufficient role permissions" });
    }
    return next();
  };
}
