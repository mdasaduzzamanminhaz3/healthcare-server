/**
 * Cloud Postgres providers (Supabase, Render, Neon) require SSL, but a
 * plain local PostgreSQL usually has SSL disabled and rejects SSL
 * connections outright. Enable SSL only when the connection string asks
 * for it (sslmode=require) or points at a known cloud host, so the same
 * code works for local setup and production.
 */
export function databaseSsl(
  connectionString: string | undefined
): { rejectUnauthorized: boolean } | false {
  if (!connectionString) return false;
  if (process.env.DATABASE_SSL === "true") {
    return { rejectUnauthorized: false };
  }
  if (process.env.DATABASE_SSL === "false") return false;
  const needsSsl =
    /sslmode=(require|verify-ca|verify-full)/i.test(connectionString) ||
    /(supabase\.co|supabase\.com|render\.com|neon\.tech)/i.test(
      connectionString
    );
  return needsSsl ? { rejectUnauthorized: false } : false;
}
