import assert from "node:assert/strict";
import { test } from "node:test";

import { pathKey, prependPath, resolveCommand } from "../scripts/agent-command.mjs";
import { wkndDeckCmdShim, wkndDeckShim } from "../scripts/wknd-deck-command.mjs";

// npm's wrapper for `codex`, as npm writes it on Windows.
const NPM_WRAPPER = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0",
  "",
  "IF EXIST \"%dp0%\\node.exe\" (",
  "  SET \"_prog=%dp0%\\node.exe\"",
  ") ELSE (",
  "  SET \"_prog=node\"",
  "  SET PATHEXT=%PATHEXT:;.JS;=;%",
  ")",
  "",
  "endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js\" %*",
].join("\r\n");

test("agent commands: Windows wrappers run their script with Node, native installs as they are, other systems unchanged", () => {
  const files = new Map<string, string>([
    ["C:\\Users\\ana\\AppData\\Roaming\\npm\\codex.cmd", NPM_WRAPPER],
    ["C:\\Program Files\\nodejs\\node.exe", ""],
    ["C:\\Users\\ana\\.local\\bin\\claude.exe", ""],
    ["C:\\tools\\odd.cmd", "@echo off\r\nsomething.exe %*"],
  ]);
  const windows = {
    platform: "win32",
    env: { Path: "C:\\Users\\ana\\.local\\bin;\"C:\\Users\\ana\\AppData\\Roaming\\npm\";C:\\Program Files\\nodejs;C:\\tools", PATHEXT: ".COM;.EXE;.BAT;.CMD;.VBS;.JS" },
    exists: (file: string) => files.has(file),
    read: (file: string) => files.get(file) ?? "",
  } as unknown as NonNullable<Parameters<typeof resolveCommand>[1]>;

  // npm's wrapper: its script, with the node.exe on PATH.
  assert.deepEqual(resolveCommand("codex", windows), {
    command: "C:\\Program Files\\nodejs\\node.exe",
    args: ["C:\\Users\\ana\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js"],
    env: {},
    shell: false,
  });
  // Claude Code's own installer: the .exe itself.
  assert.deepEqual(resolveCommand("claude", windows), { command: "C:\\Users\\ana\\.local\\bin\\claude.exe", args: [], env: {}, shell: false });
  // A wrapper that runs no script goes through cmd.exe.
  assert.equal(resolveCommand("odd", windows).shell, true);
  // Not installed: left as it is, so spawn reports ENOENT.
  assert.deepEqual(resolveCommand("missing", windows), { command: "missing", args: [], env: {}, shell: false });
  // macOS and Linux: spawn finds it on PATH itself.
  assert.deepEqual(resolveCommand("codex", { ...windows, platform: "darwin" as NodeJS.Platform }), { command: "codex", args: [], env: {}, shell: false });
});

test("agent commands: PATH keeps one entry whatever its case, and the shims fit their shell", () => {
  assert.equal(pathKey({ Path: "a" }), "Path");
  assert.deepEqual(prependPath({ Path: "C:\\a", PATH: "C:\\stale", HOME: "x" }, ["C:\\bin"], ";"), { Path: "C:\\bin;C:\\a", HOME: "x" });
  assert.deepEqual(prependPath({ PATH: "/usr/bin" }, ["/tmp/bin"], ":"), { PATH: "/tmp/bin:/usr/bin" });

  const cli = { command: "C:\\Program Files\\WKND Deck\\WKND Deck.exe", args: ["C:\\Program Files\\WKND Deck\\resources\\bundle\\wknd-deck.mjs"], env: { ELECTRON_RUN_AS_NODE: "1" } };
  const sh = wkndDeckShim(cli, "C:\\Users\\ana\\AppData\\Roaming\\WKND Deck\\deck-service", "win32");
  assert.match(sh, /^#!\/bin\/sh\n/);
  assert.match(sh, /export DECK_DATA_DIR='C:\/Users\/ana\/AppData\/Roaming\/WKND Deck\/deck-service'/);
  assert.match(sh, /exec 'C:\/Program Files\/WKND Deck\/WKND Deck.exe' 'C:\/Program Files\/WKND Deck\/resources\/bundle\/wknd-deck.mjs' "\$@"/);
  // On macOS the paths stay as they are.
  assert.match(wkndDeckShim({ ...cli, command: "/Applications/WKND Deck.app/x" }, "/data", "darwin"), /exec '\/Applications\/WKND Deck.app\/x'/);

  const cmd = wkndDeckCmdShim(cli, "C:\\Users\\ana\\100%\\decks");
  assert.equal(cmd.split("\r\n")[0], "@echo off");
  assert.match(cmd, /set "DECK_DATA_DIR=C:\\Users\\ana\\100%%\\decks"/);
  assert.match(cmd, /"C:\\Program Files\\WKND Deck\\WKND Deck.exe" "C:\\Program Files\\WKND Deck\\resources\\bundle\\wknd-deck.mjs" %\*/);
});
