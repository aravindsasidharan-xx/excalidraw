#!/usr/bin/env node
// Feeds sample hook payloads to guard-secrets.mjs on stdin (so the live hook
// never sees them) and checks the exit code. Also runs the older one-file
// samples in this folder, which must all exit 2.
// Usage: node .claude/hooks/tests/run-tests.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "guard-secrets.mjs");
const root = path.resolve(here, "..", "..", "..");

// A throwaway fake dotenv file plus a symlink to it. No real secret involved.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guard-test-"));
fs.writeFileSync(path.join(tmp, ".env"), "FAKE=not-a-real-value\n");
fs.symlinkSync(path.join(tmp, ".env"), path.join(tmp, "link.txt"));

const fill = (v) =>
  typeof v === "string"
    ? v.replaceAll("{ROOT}", root).replaceAll("{TMP}", tmp)
    : Array.isArray(v)
    ? v.map(fill)
    : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))
    : v;

const run = (stdin) =>
  spawnSync("node", [script], { input: stdin, encoding: "utf8" }).status;

const cases = JSON.parse(
  fs.readFileSync(path.join(here, "cases.json"), "utf8"),
).map((c) => ({
  name: c.name,
  exit: c.exit,
  stdin:
    c.raw !== undefined
      ? c.raw
      : JSON.stringify({
          tool_name: c.tool,
          tool_input: fill(c.input),
          cwd: root,
        }),
}));

for (const f of fs.readdirSync(here)) {
  if (f !== "cases.json" && !f.endsWith(".mjs")) {
    cases.push({
      name: `file: ${f}`,
      exit: 2,
      stdin: fs.readFileSync(path.join(here, f), "utf8"),
    });
  }
}

let failed = 0;
for (const c of cases) {
  const got = run(c.stdin);
  if (got !== c.exit) {
    failed++;
    console.log(`FAIL  ${c.name}: expected exit ${c.exit}, got ${got}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
