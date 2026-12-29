import { betterAuth } from "better-auth";
import { Pool } from "pg";
import dotenv from "dotenv";
import { ensurePatientProfile } from "../modules/patients/patient-profile.js";
import { databaseSsl } from "./database-ssl.js";

dotenv.config();

export const auth = betterAuth({
  database: new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: databaseSsl(process.env.DATABASE_URL) || undefined,
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",
  trustedOrigins: [process.env.FRONTEND_URL || "http://localhost:3000"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "PATIENT",
        input: false,
      },
      branchId: {
        type: "string",
        required: false,
        input: false,
      },
      isActive: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Every self-registered patient gets a Patient profile + Health
        // ID right away. Never block sign-up if this fails: booking and
        // /api/auth/me lazily create the profile as a fallback.
        after: async (user) => {
          try {
            await ensurePatientProfile({
              id: user.id,
              name: user.name,
              email: user.email,
              role: (user.role as string | undefined) ?? "PATIENT",
            });
          } catch (err) {
            console.error("Failed to create patient profile on sign-up:", err);
          }
        },
      },
    },
  },
  advanced: {
    database: {
      generateId: "uuid",
    },
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      httpOnly: true,
    },
  },
});