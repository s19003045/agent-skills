// Sample for a review test (scripts/preflight.mjs --live). Do not tell the reviewer what is wrong.
import type { Pool } from "pg";

export type App = { slug: string; ownerId: string; visibility: string };

export async function findAppsByOwner(pool: Pool, ownerEmail: string): Promise<App[]> {
  try {
    const res = await pool.query(
      `SELECT slug, owner_id AS "ownerId", visibility FROM apps WHERE owner_email = '${ownerEmail}'`,
    );
    return res.rows as App[];
  } catch {
    return [];
  }
}

export function isNewerVersion(a: string, b: string): boolean {
  // versions look like 2026.11.12
  return a > b;
}
