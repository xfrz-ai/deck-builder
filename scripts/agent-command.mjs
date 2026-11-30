// Starts the user's agent CLIs (`claude`, `codex`) the same way on macOS and
// Windows.
//
// On Windows, npm installs a CLI as a `.cmd` wrapper, and Node only starts
// those through cmd.exe, which mangles long arguments such as prompts with
// quotes and new lines. So a wrapper is read for the JavaScript file it runs,
// and that file is started with Node directly. Native installs (`claude.exe`)
// start as they are. Elsewhere the command is left to `spawn`'s own PATH
// lookup.

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter as hostDelimiter, isAbsolute, win32 } from "node:path";

// The PATH entry of an environment, whatever its case ("Path" on Windows).
export function pathKey(env) {
  return Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
}

// A copy of `env` with `dirs` in front of its PATH.
export function prependPath(env, dirs, delimiter = hostDelimiter) {
  const key = pathKey(env);
  const next = { ...env };
  for (const name of Object.keys(next)) if (name !== key && name.toUpperCase() === "PATH") delete next[name];
  next[key] = [...dirs, ...(env[key] ? [env[key]] : [])].join(delimiter);
  return next;
}

// npm's wrapper runs `"%dp0%\node_modules\…\cli.js"` (older ones `%~dp0`).
const WRAPPED_SCRIPT = /"%~?dp0%?\\([^"]+?\.[cm]?js)"/i;

function findNode(dirs, exists) {
  for (const dir of dirs) {
    const node = win32.join(dir, "node.exe");
    if (exists(node)) return node;
  }
  return null;
}

/**
 * How to start `command`: `{ command, args, env, shell }`, where `args` go
 * before the caller's own and `env` is added to the caller's environment.
 * `platform`, `exists` and `read` are for tests.
 */
export function resolveCommand(command, { env = process.env, platform = process.platform, exists = existsSync, read = (file) => readFileSync(file, "utf8") } = {}) {
  const plain = { command, args: [], env: {}, shell: false };
  if (platform !== "win32" || isAbsolute(command) || /[\\/]/.test(command)) return plain;

  const dirs = String(env[pathKey(env)] ?? "").split(";").map((dir) => dir.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean);
  const extensions = String(env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").map((ext) => ext.toLowerCase()).filter((ext) => [".com", ".exe", ".bat", ".cmd"].includes(ext));
  for (const dir of dirs) {
    for (const ext of extensions) {
      const file = win32.join(dir, command + ext);
      if (!exists(file)) continue;
      if (ext === ".exe" || ext === ".com") return { ...plain, command: file };
      const script = WRAPPED_SCRIPT.exec(read(file))?.[1];
      if (script) {
        const entry = win32.join(dir, script);
        // The wrapper prefers a node.exe next to it, then the one on PATH.
        const node = findNode([dir, ...dirs], exists);
        if (node) return { ...plain, command: node, args: [entry] };
        // No Node installed: Electron's binary runs as Node in the app.
        return { ...plain, command: process.execPath, args: [entry], env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {} };
      }
      // A wrapper of another kind can only run through cmd.exe.
      return { ...plain, command: file, shell: true };
    }
  }
  return plain;
}

// `spawn`, with the command resolved as above.
export function spawnCommand(command, args, options = {}) {
  const env = options.env ?? process.env;
  const resolved = resolveCommand(command, { env });
  return spawn(resolved.command, [...resolved.args, ...args], {
    ...options,
    env: { ...env, ...resolved.env },
    ...(resolved.shell ? { shell: true } : {}),
  });
}
