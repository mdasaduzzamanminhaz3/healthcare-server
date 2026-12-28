import { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/AppError.js";

export function notFoundHandler(_req: Request, res: Response) {
  return res.status(404).json({ success: false, message: "Route not found" });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return res
      .status(err.statusCode)
      .json({ success: false, message: err.message });
  }

  const pgError = err as { code?: string };
  if (pgError?.code === "23505") {
    return res
      .status(409)
      .json({ success: false, message: "Resource already exists" });
  }

  console.error(err);
  return res
    .status(500)
    .json({ success: false, message: "Internal server error" });
}
