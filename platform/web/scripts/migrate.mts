// Creates the app tables and the sign-in tables. Safe to run again.
import { readFileSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { pool } from "../src/lib/db";
import { auth } from "../src/lib/auth";

const FILES = ["schema.sql", "002_queue.sql"];

const db = pool();
await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
// Databases set up before this table existed already have the first file.
const legacy = await db.query("select to_regclass('public.workspaces') as t");
if (legacy.rows[0].t) await db.query("insert into schema_migrations (name) values ('schema.sql') on conflict do nothing");

for (const name of FILES) {
  const done = await db.query("select 1 from schema_migrations where name = $1", [name]);
  if (done.rowCount) continue;
  await db.query(readFileSync(new URL(`../../db/${name}`, import.meta.url), "utf8"));
  await db.query("insert into schema_migrations (name) values ($1)", [name]);
  console.log(`applied ${name}`);
}
const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
await runMigrations();
console.log(`sign-in tables: ${toBeCreated.length} created, ${toBeAdded.length} changed`);
await db.end();
