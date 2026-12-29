import { Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../config/auth.js";
import { AppDataSource } from "../../config/data-source.js";
import { AuthUser } from "../../entities/AuthUser.js";
import { AuthRequest } from "../../middlewares/auth.js";
import { BridgeUser } from "../../types.js";
import { ensurePatientProfile } from "../patients/patient-profile.js";
import { asyncHandler, ok } from "../../utils/http.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../(auth)/jwt.js";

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
    user: { ...payload, id: user.id, name: user.name ?? user.email },
  };
}

// Reads the Better Auth session cookie and issues JWT access + refresh tokens.
export const issueToken = asyncHandler(async (req, res) => {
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

  return ok(res, issueTokens(user));
});

// POST /api/auth/refresh  { refreshToken }
export const refreshToken = asyncHandler(async (req, res) => {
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

  const user = await AppDataSource.getRepository(AuthUser).findOne({
    where: { id: payload.sub },
  });

  if (!user || user.isActive === false) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid or expired refresh token" });
  }

  return ok(res, issueTokens(user));
});

// GET /api/auth/me  (Bearer access token required)
export async function me(req: AuthRequest, res: Response) {
  const claims = req.user!;
  try {
    const user = await AppDataSource.getRepository(AuthUser).findOne({
      where: { id: claims.sub },
    });
    if (!user) {
      return ok(res, { user: { ...claims, id: claims.sub } });
    }
    // Heal self-registered patients who have no profile yet, and let
    // the frontend show their Health ID.
    const patient =
      user.role === "PATIENT"
        ? await ensurePatientProfile({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
          }).catch(() => null)
        : null;
    return ok(res, {
      user: {
        ...claims,
        id: user.id,
        name: user.name ?? user.email,
        email: user.email,
        role: user.role,
        branchId: user.branchId ?? null,
        patientId: patient?.id ?? null,
        healthId: patient?.healthId ?? null,
      },
    });
  } catch {
    return ok(res, { user: { ...claims, id: claims.sub } });
  }
}