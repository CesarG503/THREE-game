// Runs tests/platform*.test.mjs a few at a time, each on its own copy of the platform test database.
// Prepare it once: node --env-file=.env scripts/platform-test-db.mjs
// Then: node --env-file=.env scripts/platform-tests.mjs [filter] (PLATFORM_TEST_JOBS=3 by default).
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import pg from "pg";

const base = new URL(process.env.DATABASE_URL);
const template = `${decodeURIComponent(base.pathname.slice(1))}_platform_test`;
const files = readdirSync("tests").filter((f) => /^platform.*\.test\.mjs$/.test(f) && f.includes(process.argv[2] ?? ""));
const admin = new pg.Client({ connectionString: base.toString() });
await admin.connect();
let failed = 0;

async function run(file) {
  const name = `${template.replace(/_platform_test$/, "")}_${file.replace(/\W+/g, "_").toLowerCase()}_platform_test`;
  const url = new URL(base);
  url.pathname = `/${name}`;
  const started = Date.now();
  const output = [];
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, ["--test", `tests/${file}`], { env: { ...process.env, DATABASE_URL: url.toString() }, timeout: 120_000 });
    child.stdout.on("data", (d) => output.push(d));
    child.stderr.on("data", (d) => output.push(d));
    child.on("close", (c) => resolve(c ?? 1));
  });
  const text = Buffer.concat(output).toString();
  const count = (word) => Number(new RegExp(`^# ${word} (\\d+)`, "m").exec(text)?.[1] ?? 0);
  const ok = code === 0 && count("fail") === 0 && count("skipped") === 0;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${file} pass=${count("pass")} fail=${count("fail")} skipped=${count("skipped")} ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (!ok) console.log(text.replace(/base64,[\w+\/=]+/g, "…"));
}

try {
  // Copying a database needs exclusive access to the template, so the copies are made one by one first.
  for (const file of files) {
    const name = `${template.replace(/_platform_test$/, "")}_${file.replace(/\W+/g, "_").toLowerCase()}_platform_test`;
    await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
  }
  const queue = [...files];
  const jobs = Math.max(1, Number(process.env.PLATFORM_TEST_JOBS ?? 3));
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await run(queue.shift()); }));
} finally {
  await admin.end();
}
process.exit(failed ? 1 : 0);
