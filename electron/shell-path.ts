// Apps opened from Finder or the Dock don't get the PATH of the user's shell,
// so `claude` and `codex` (installed by npm, Homebrew or their own installers)
// would not be found. Ask the login shell for its PATH once at startup.

import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const MARKER = "__WKND_DECK_PATH__";

function loginShellPath() {
  return new Promise<string | null>((resolve) => {
    const shell = process.env.SHELL || (process.platform === "darwin" ? "/bin/zsh" : "/bin/bash");
    execFile(shell, ["-ilc", `printf "${MARKER}%s${MARKER}" "$PATH"`], { timeout: 5000 }, (_error, stdout) => {
      const match = new RegExp(`${MARKER}(.*)${MARKER}`).exec(String(stdout ?? ""));
      resolve(match?.[1] || null);
    });
  });
}

export async function fixPath() {
  const home = homedir();
  if (process.platform === "win32") {
    // Windows apps get the PATH saved for the user, but a CLI installed since
    // they logged in is only on it after the next login, so the usual install
    // folders are added: Claude Code's own installer and npm's global folder.
    const key = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "Path";
    const known = [
      join(home, ".local", "bin"),
      ...(process.env.APPDATA ? [join(process.env.APPDATA, "npm")] : []),
    ];
    const current = (process.env[key] ?? "").split(delimiter);
    process.env[key] = [...new Set([...current, ...known])].filter(Boolean).join(delimiter);
    return;
  }
  // Common install locations, in case the shell can't be asked.
  const known = [
    join(home, ".local", "bin"),
    join(home, ".claude", "local"),
    join(home, ".npm-global", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ];
  const fromShell = (await loginShellPath())?.split(delimiter) ?? [];
  const current = (process.env.PATH ?? "").split(delimiter);
  process.env.PATH = [...new Set([...fromShell, ...current, ...known])].filter(Boolean).join(delimiter);
}
