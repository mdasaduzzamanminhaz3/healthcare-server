import { Request, Response, NextFunction } from "express";
import { JwtPayload, verifyAccessToken } from "../modules/(auth)/jwt.js";

export interface AuthRequest extends Request {
  user?: JwtPayload;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Missing or invalid authorization token" });
  }

  try {
    const token = authHeader.slice(7);
    req.user = verifyAccessToken(token);
    return next();
  } catch {
    return res.status(401).json({ message: "Token expired or invalid" });
  }
}
