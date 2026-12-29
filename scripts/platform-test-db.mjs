// Creates (or updates) the separate database used by tests/platform*.test.mjs. It never touches the one in .env.
import { spawnSync } from "node:child_process";
import pg from "pg";

const base = process.env.DATABASE_URL;
if (!base) throw new Error("Falta DATABASE_URL (usa node --env-file=.env).");
const target = new URL(base);
target.pathname += "_platform_test";
const name = decodeURIComponent(target.pathname.slice(1));
const client = new pg.Client({ connectionString: base });
await client.connect();
const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
if (!found.rowCount) await client.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
await client.end();
const push = spawnSync("npx", ["prisma", "db", "push"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: target.toString() } });
process.exit(push.status ?? 1);
