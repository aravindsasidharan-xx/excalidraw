#!/usr/bin/env node
// PreToolUse guard. Exit 2 blocks the tool call.
// Matcher (settings.json): Read|Bash|Grep|Glob|Edit|Write|NotebookEdit|mcp__.*
// Fails closed: invalid JSON or any unexpected error also exits 2.
//
// This is a best-effort tripwire, not a boundary. A shell command string
// cannot be fully analysed, so obfuscation through variables, `$(...)` or
// scripts the agent writes first can still get past the Bash checks. The real
// protection is keeping secrets out of the agent's reach (sandbox, OS file
// permissions, a scrubbed environment).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOK_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOG_FILE = path.join(HOOK_DIR, "hooks.log");
const PROJECT_ROOT = path.resolve(HOOK_DIR, "..", "..");
const HOME = os.homedir();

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

const lc = (s) => s.toLowerCase();
const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- paths ----

const SSH_DIRS = [path.join(HOME, ".ssh"), real(path.join(HOME, ".ssh"))]
  .filter(Boolean)
  .map(lc);

// Protected config: editing these would switch the guard off.
const PROTECTED_FILES = [
  path.join(PROJECT_ROOT, ".claude", "settings.json"),
  path.join(PROJECT_ROOT, ".claude", "settings.local.json"),
  path.join(HOME, ".claude", "settings.json"),
  path.join(HOME, ".claude", "settings.local.json"),
].map(lc);
const PROTECTED_DIRS = [path.join(PROJECT_ROOT, ".claude", "hooks")].map(lc);

// Every spelling of a path we should judge: lexical, and after symlinks.
const candidates = (p, cwd) => {
  const expanded = p === "~" || p.startsWith("~/") ? HOME + p.slice(1) : p;
  const abs = path.resolve(cwd, expanded);
  const out = [abs];
  const r = real(abs);
  if (r) {
    out.push(r);
  } else {
    const parent = real(path.dirname(abs));
    if (parent) {
      out.push(path.join(parent, path.basename(abs)));
    }
  }
  return out;
};

// `.env`, `.env.local`, `prod.env`, any case (APFS is case-insensitive).
const isEnvFile = (cands) =>
  cands.some((c) => /^\.env(\..+)?$|\.env$/i.test(path.basename(c)));

const isUnderSsh = (cands) =>
  cands.some((c) =>
    SSH_DIRS.some((d) => lc(c) === d || lc(c).startsWith(d + path.sep)),
  );

const isProtected = (cands) =>
  cands.some(
    (c) =>
      PROTECTED_FILES.includes(lc(c)) ||
      PROTECTED_DIRS.some((d) => lc(c).startsWith(d + path.sep)),
  );

// ----------------------------------------------------------------- text ----
// Lookbehind `(?<![\w])` keeps `process.env` and `foo.ssh` from matching.

const ENV_LITERAL = /(?<!\w)\.env(?!rc\b)/i;
// .e* .en? .* .[e]nv .{e,}nv
const ENV_GLOB = /(?<![\w])\.(?:en?)?[*?]|(?<![\w])\.[[{]/;
const SSH_LITERAL = /(?<!\w)\.ssh(?!\w)/i;
// .s* .ss? .ss[h]
const SSH_GLOB = /(?<!\w)\.s{1,2}[*?[{]/;
const SECRET_VAR =
  /\$\{?[!#]?\w*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|PRIVATE|AUTH|DATABASE_URL|DSN)\w*|\$\{!/i;
const PROC_ENVIRON = /\/proc\/[^\s]*\/environ/;

// Text that names a secret, for any tool (Bash, Grep glob, MCP strings...).
const secretText = (s) => {
  if (ENV_LITERAL.test(s) || ENV_GLOB.test(s)) {
    return "env-file";
  }
  if (SSH_LITERAL.test(s) || SSH_GLOB.test(s)) {
    return "ssh";
  }
  if (SECRET_VAR.test(s) || PROC_ENVIRON.test(s)) {
    return "env-dump";
  }
  return null;
};

// Shell-only checks.
const CMD_START =
  "(?:^|[;&|(){\\n`]|\\$\\(|-c\\s+|\\b(?:then|do|else|elif)\\s+)\\s*";
const CMD_PREFIX =
  "(?:\\w+=\\S*\\s+)*(?:(?:sudo|command|exec|time|xargs|nohup|builtin|nice|npx|pnpm\\s+exec)\\s+)*(?:\\S*\\/)?";
const SHELL_DUMP = new RegExp(
  `${CMD_START}${CMD_PREFIX}(?:env|printenv|compgen|(?:export|declare|typeset)\\s+-\\w*p\\w*|(?:export|declare|typeset|set)\\s*(?=$|[;&|)}\\n]))(?=\\s|$|[;&|)}])`,
);
const SHELL_EVAL = new RegExp(`${CMD_START}${CMD_PREFIX}eval\\b`);
const PIPE_TO_SHELL = /\|\s*(?:\S*\/)?(?:ba|z|da|k)?sh\b/;
// python -c, node -e, perl -e, ruby -e, php -r, `python -`: inline code can read anything.
const INLINE_CODE =
  /(?<![\w.-])(?:python[\d.]*|perl|ruby|node|deno|bun|php)\s+(?:-\w*[ceEpr]\w*\b|--eval\b|--print\b|-(?=\s|$))/;
// $'\x2eenv' style obfuscation.
const ANSI_C_ESCAPE = /\$'[^']*\\[xXuU0-7]/;
// Writes that touch the guard's own config.
const PROTECTED_REF = /\.claude\/|settings(?:\.local)?\.json|guard-secrets/;
const WRITE_VERB =
  /> *(?!\/dev\/null|&)|\btee\b|\bsed\b[^|;&]*\s-\w*i|\bperl\b[^|;&]*\s-\w*i|\b(?:mv|cp|rm|ln|chmod|truncate)\b/;

const bashCheck = (cmd) => {
  // Also judge the command with quotes and backslashes removed, so that
  // `".e""nv"` and `\env` read as `.env` and `env`.
  const flat = cmd.replace(/['"\\]/g, "");
  for (const c of [cmd, flat]) {
    const hit = secretText(c);
    if (hit) {
      return hit;
    }
    if (
      SHELL_DUMP.test(c) ||
      SHELL_EVAL.test(c) ||
      PIPE_TO_SHELL.test(c) ||
      INLINE_CODE.test(c) ||
      ANSI_C_ESCAPE.test(c)
    ) {
      return "env-dump";
    }
  }
  if (PROTECTED_REF.test(flat) && WRITE_VERB.test(flat)) {
    return "protected-config";
  }
  return null;
};

// ------------------------------------------------------------------ run ----

const strings = (v, out = []) => {
  if (typeof v === "string") {
    out.push(v);
  } else if (Array.isArray(v)) {
    v.forEach((x) => strings(x, out));
  } else if (v && typeof v === "object") {
    Object.values(v).forEach((x) => strings(x, out));
  }
  return out;
};

let tool = "unknown";
try {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  tool = typeof input?.tool_name === "string" ? input.tool_name : "unknown";
  const args = input?.tool_input;
  if (tool === "unknown" || typeof args !== "object" || args === null) {
    throw new Error("unexpected hook payload");
  }
  const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();

  const checkPath = (p, { write = false } = {}) => {
    if (typeof p !== "string") {
      throw new Error("missing path");
    }
    const cands = candidates(p, cwd);
    if (isEnvFile(cands)) {
      block(tool, "env-file");
    }
    if (isUnderSsh(cands)) {
      block(tool, "ssh");
    }
    if (write && isProtected(cands)) {
      block(tool, "protected-config");
    }
  };

  if (tool === "Read") {
    checkPath(args.file_path);
  } else if (tool === "Edit" || tool === "Write") {
    checkPath(args.file_path, { write: true });
  } else if (tool === "NotebookEdit") {
    checkPath(args.notebook_path, { write: true });
  } else if (tool === "Grep" || tool === "Glob") {
    if (args.path !== undefined) {
      checkPath(args.path);
    }
    for (const s of [args.glob, tool === "Glob" ? args.pattern : undefined]) {
      const hit = typeof s === "string" ? secretText(s) : null;
      if (hit) {
        block(tool, hit);
      }
    }
  } else if (tool === "Bash") {
    if (typeof args.command !== "string") {
      throw new Error("missing command");
    }
    const hit = bashCheck(args.command);
    if (hit) {
      block(tool, hit);
    }
  } else {
    // MCP and anything else: judge every string argument.
    for (const s of strings(args)) {
      const hit = secretText(s);
      if (hit) {
        block(tool, hit);
      }
    }
  }
  process.exit(0);
} catch {
  block(tool, "error", "blocked (invalid input or internal error)");
}
