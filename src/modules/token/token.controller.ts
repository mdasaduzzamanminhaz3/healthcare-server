import { Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../config/auth.js";
import { AppDataSource } from "../../config/data-source.js";
import { AuthRequest } from "../../middlewares/auth.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../(auth)/jwt.js";

interface BridgeUser {
  id: string;
  email: string;
  role: string | null;
  branchId: string | null;
  isActive: boolean | null;
}

function issueTokens(user: BridgeUser) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role || "PATIENT",
    branchId: user.branchId ?? null,
  };
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken(payload),
    user: payload,
  };
}

// Reads the Better Auth session cookie and issues JWT access + refresh tokens.
export async function issueToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session?.user) {
      return res
        .status(401)
        .json({ success: false, message: "No active session. Sign in first." });
    }

    const user = session.user as unknown as BridgeUser;
    if (user.isActive === false) {
      return res
        .status(403)
        .json({ success: false, message: "Account is inactive" });
    }

    return res.status(200).json({ success: true, data: issueTokens(user) });
  } catch (err) {
    return next(err);
  }
}

// POST /api/auth/refresh  { refreshToken }
export async function refreshToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const token = req.body?.refreshToken;
    if (!token) {
      return res
        .status(400)
        .json({ success: false, message: "refreshToken is required" });
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired refresh token" });
    }

    const rows = await AppDataSource.query(
      `SELECT "id", "email", "role", "branchId", "isActive" FROM "user" WHERE "id" = $1`,
      [payload.sub]
    );
    const user = rows[0] as BridgeUser | undefined;

    if (!user || user.isActive === false) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired refresh token" });
    }

    return res.status(200).json({ success: true, data: issueTokens(user) });
  } catch (err) {
    return next(err);
  }
}

// GET /api/auth/me  (Bearer access token required)
export async function me(req: AuthRequest, res: Response) {
  return res.status(200).json({ success: true, data: { user: req.user } });
}