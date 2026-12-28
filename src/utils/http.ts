import { NextFunction, Response } from "express";
import { AuthRequest } from "../middlewares/auth.js";

// Wraps a controller so thrown errors go to the error handler.
// Controllers then need no try/catch of their own.
export function asyncHandler(
  handler: (req: AuthRequest, res: Response) => Promise<unknown>
) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

// Sends the standard success response: { success: true, message?, data }
export function ok(
  res: Response,
  data: unknown,
  options: { status?: number; message?: string } = {}
) {
  return res.status(options.status ?? 200).json({
    success: true,
    ...(options.message ? { message: options.message } : {}),
    data,
  });
}