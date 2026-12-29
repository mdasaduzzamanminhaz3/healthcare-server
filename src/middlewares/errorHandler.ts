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

  // Body-parser failures (malformed JSON) are client errors, not 500s.
  const bodyError = err as { type?: string; status?: number };
  if (
    err instanceof SyntaxError ||
    bodyError?.type === "entity.parse.failed"
  ) {
    return res
      .status(400)
      .json({ success: false, message: "Malformed JSON in request body" });
  }

  const pgError = err as { code?: string };
  // 22P02: invalid input syntax (e.g. a non-UUID id in the URL).
  if (pgError?.code === "22P02" || pgError?.code === "22007") {
    return res
      .status(400)
      .json({ success: false, message: "Invalid id or date format" });
  }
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
