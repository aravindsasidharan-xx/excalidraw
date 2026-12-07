#!/usr/bin/env node
// PreToolUse guard (matcher: Read|Bash). Exit 2 blocks the tool call.
// Fails closed: invalid JSON or any unexpected error also exits 2.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LOG_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "hooks.log",
);
const HOME = os.homedir();
const SSH_DIR = path.join(HOME, ".ssh");

const block = (tool, guard, reason = `blocked (${guard})`) => {
  try {
    fs.appendFileSync(
      LOG_FILE,
      `${new Date().toISOString()} tool=${tool} guard=${guard}\n`,
    );
  } catch {
    // logging must never stop the block
  }
  fs.writeSync(2, `guard-secrets: ${reason}.\n`);
  process.exit(2);
};

const isEnvFile = (p) => /^\.env(\..+)?$/.test(path.basename(p));

const isUnderSsh = (p) => {
  const abs = path.resolve(p.startsWith("~") ? path.join(HOME, p.slice(1)) : p);
  let real = abs;
  try {
    real = fs.realpathSync(abs); // follow symlinks into ~/.ssh when the file exists
  } catch {
    // path may not exist; the lexical check below still applies
  }
  return [abs, real].some(
    (c) => c === SSH_DIR || c.startsWith(SSH_DIR + path.sep),
  );
};

// A `.env` or `.env.<suffix>` token anywhere in a command (not `.envrc`).
const BASH_ENV_FILE = /(^|[\s"'=:/\\<>])\.env(\.[\w.-]+)?(?=$|[\s"';|&<>)])/;
// ~/.ssh, $HOME/.ssh, ${HOME}/.ssh or the literal home path.
const BASH_SSH = new RegExp(
  `(~|\\$\\{?HOME\\}?|${HOME.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&",
  )})/\\.ssh(?=$|[/\\s"';|&<>)])`,
);
// `env` / `printenv` as a command (optionally after VAR=x prefixes or a path).
const BASH_ENV_DUMP =
  /(^|[;&|(\n`]|\$\()\s*(?:\w+=\S*\s+)*(?:\S*\/)?(?:env|printenv)(?=\s|$|[;&|)])/;
// echo of a variable named *_KEY / *_TOKEN / *_SECRET.
const BASH_ECHO_SECRET =
  /(^|[;&|(\n`]|\$\()\s*(?:\w+=\S*\s+)*echo\b[^\n]*\$\{?\w*_(?:KEY|TOKEN|SECRET)(?![A-Za-z0-9_])/i;

let tool = "unknown";
try {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  tool = typeof input?.tool_name === "string" ? input.tool_name : "unknown";
  const args = input?.tool_input;
  if (tool === "unknown" || typeof args !== "object" || args === null) {
    throw new Error("unexpected hook payload");
  }

  if (tool === "Read") {
    const p = args.file_path;
    if (typeof p !== "string") {
      throw new Error("missing file_path");
    }
    if (isEnvFile(p)) {
      block(tool, "env-file");
    }
    if (isUnderSsh(p)) {
      block(tool, "ssh");
    }
  } else if (tool === "Bash") {
    const cmd = args.command;
    if (typeof cmd !== "string") {
      throw new Error("missing command");
    }
    if (BASH_ENV_FILE.test(cmd)) {
      block(tool, "env-file");
    }
    if (BASH_SSH.test(cmd)) {
      block(tool, "ssh");
    }
    if (BASH_ENV_DUMP.test(cmd) || BASH_ECHO_SECRET.test(cmd)) {
      block(tool, "env-dump");
    }
  }
  process.exit(0);
} catch {
  block(tool, "error", "blocked (invalid input or internal error)");
}
