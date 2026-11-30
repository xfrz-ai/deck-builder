// How the AI bridge runs the `wknd-deck` CLI for the "claude-cli" agent, and
// where that agent's skill comes from.
//
// In a checkout of the project the CLI runs from source through tsx. Inside
// the desktop app (electron/) there is no tsx and no source: WKND_DECK_CLI_BUNDLE
// points at the prebuilt CLI and WKND_DECK_SKILL_DIR at the bundled skill, and
// Electron's own binary runs the CLI as Node, like the deck MCP server.

import { existsSync } from "node:fs";
import { resolve } from "node:path";

// `{ command, args, env }` for the CLI, or null when this install has none.
export function wkndDeckCommand(root) {
  const bundle = process.env.WKND_DECK_CLI_BUNDLE;
  if (bundle) {
    if (!existsSync(bundle)) return null;
    return {
      command: process.execPath,
      args: [bundle],
      env: {
        ELECTRON_RUN_AS_NODE: "1",
        WKND_DECK_SKILL_DIR: wkndDeckSkillDir(root),
        ...(process.env.DECK_PLAYBOOK_PATH ? { DECK_PLAYBOOK_PATH: process.env.DECK_PLAYBOOK_PATH } : {}),
      },
    };
  }
  const source = resolve(root, "scripts/wknd-deck.ts");
  if (!existsSync(source)) return null;
  return {
    command: process.execPath,
    args: ["--import", resolve(root, "node_modules/tsx/dist/loader.mjs"), source],
    env: { TSX_TSCONFIG_PATH: resolve(root, "tsconfig.json") },
  };
}

// A shell script that runs the CLI against the decks in `dataDir`. The agent
// calls it as `wknd-deck`, from a bin folder on its PATH. On Windows, Claude
// Code runs it in Git Bash, which takes Windows paths with forward slashes.
export function wkndDeckShim(cli, dataDir, platform = process.platform) {
  const path = (value) => (platform === "win32" ? String(value).replaceAll("\\", "/") : String(value));
  const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
  return [
    "#!/bin/sh",
    `export DECK_DATA_DIR=${quote(path(dataDir))}`,
    ...Object.entries(cli.env).map(([name, value]) => `export ${name}=${quote(path(value))}`),
    `exec ${[cli.command, ...cli.args].map((value) => quote(path(value))).join(" ")} "$@"`,
    "",
  ].join("\n");
}

// The same for cmd.exe and PowerShell on Windows (`wknd-deck.cmd`), where
// Codex runs its commands.
export function wkndDeckCmdShim(cli, dataDir) {
  // In a .cmd file "%" starts a variable, so a literal one is doubled.
  const value = (text) => String(text).replaceAll("%", "%%");
  return [
    "@echo off",
    "setlocal",
    `set "DECK_DATA_DIR=${value(dataDir)}"`,
    ...Object.entries(cli.env).map(([name, text]) => `set "${name}=${value(text)}"`),
    `${[cli.command, ...cli.args].map((part) => `"${value(part)}"`).join(" ")} %*`,
    "",
  ].join("\r\n");
}

export function wkndDeckSkillDir(root) {
  return process.env.WKND_DECK_SKILL_DIR ?? resolve(root, "skills/wknd-deck");
}
