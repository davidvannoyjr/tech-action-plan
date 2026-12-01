// Creates the app tables and the sign-in tables. Safe to run again.
import { readFileSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { pool } from "../src/lib/db";
import { auth } from "../src/lib/auth";

const db = pool();
const has = await db.query("select to_regclass('public.workspaces') as t");
if (!has.rows[0].t) {
  await db.query(readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8"));
  console.log("app tables created");
} else {
  console.log("app tables already present");
}
const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
await runMigrations();
console.log(`sign-in tables: ${toBeCreated.length} created, ${toBeAdded.length} changed`);
await db.end();
