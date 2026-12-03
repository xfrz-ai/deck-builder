// The web connector's launcher: the one file the install command downloads
// besides Node (public/connector/install.sh and install.ps1). It installs the
// connector, starts it at login, keeps it running and up to date. The rest
// comes as a signed bundle from the online editor (scripts/build-connector.ts),
// checked against the same key as the desktop app's bundles.
//
//   node launcher.cjs install <CODE>   set up, start in the background, pair the browser showing <CODE>
//   node launcher.cjs serve            run the connector (what starts at login)
//   node launcher.cjs status
//   node launcher.cjs stop             stop until the next login
//   node launcher.cjs reset            forget every paired browser
//   node launcher.cjs uninstall        remove it, keeping the decks
//
// Folder (WKND_CONNECTOR_HOME, default ~/.wknd-deck/connector):
//   runtime/       Node, put there by the install script
//   launcher.cjs   this file
//   bundles/       verified bundles; state.json names the current one
//   data/          decks, AI settings and paired browsers (kept on uninstall)
//   cache/         images fetched from the online editor
//   logs/          connector.log
//
// For tests: WKND_CONNECTOR_DEV=1 with WKND_CONNECTOR_ORIGIN serves a local
// editor, and WKND_CONNECTOR_AUTOSTART=0 starts without the login item.

import { execFile, spawn, type ChildProcess } from "node:child_process";
import { appendFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

import publicKey from "@/electron/bundle-public-key.pem";
import { installBundle, readState, sha256, verifyBundleDir, writeState } from "@/electron/bundles";
import { CONNECTOR_BUNDLE_API, CONNECTOR_PATH, CONNECTOR_URL, CONNECTOR_WEB_ORIGIN, LAUNCHER_VERSION, RESTART_EXIT_CODE } from "./constants";

const HOME = resolve(process.env.WKND_CONNECTOR_HOME || join(homedir(), ".wknd-deck", "connector"));
const PATHS = {
  bundles: join(HOME, "bundles"),
  data: join(HOME, "data"),
  cache: join(HOME, "cache"),
  logs: join(HOME, "logs"),
  log: join(HOME, "logs", "connector.log"),
  pid: join(HOME, "connector.pid"),
  config: join(HOME, "config.json"),
  runtime: join(HOME, "runtime"),
  vbs: join(HOME, "start-hidden.vbs"),
};
const LABEL = "com.weekendinc.wknd-deck-connector";
const PLIST = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_VALUE = "WKND Deck Connector";
const MAX_LOG_BYTES = 5 * 1024 * 1024;
const BACKOFF_SECONDS = [2, 5, 15, 60];

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const say = (message: string) => console.log(message);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

class LauncherError extends Error {}

// ---------------------------------------------------------------------------
// Settings and log
// ---------------------------------------------------------------------------

// The online editor. A test install may point at a local editor instead.
function isAllowedOrigin(value: string) {
  const url = new URL(value);
  return url.origin === CONNECTOR_WEB_ORIGIN || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
}

async function webOrigin() {
  try {
    const config = JSON.parse(await readFile(PATHS.config, "utf8")) as { origin?: unknown };
    if (typeof config.origin === "string" && isAllowedOrigin(config.origin)) return new URL(config.origin).origin;
  } catch {
    // No test settings.
  }
  return CONNECTOR_WEB_ORIGIN;
}

async function log(message: string) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try {
    await mkdir(PATHS.logs, { recursive: true });
    try {
      if ((await stat(PATHS.log)).size > MAX_LOG_BYTES) await rename(PATHS.log, `${PATHS.log}.old`);
    } catch {
      // No log yet.
    }
    await appendFile(PATHS.log, line);
  } catch {
    // Logging must never stop the connector.
  }
}

function run(command: string, args: string[]) {
  return new Promise<string>((done, fail) => {
    execFile(command, args, { timeout: 30_000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) fail(new Error(`${command} ${args[0] ?? ""}: ${String(stderr || error.message).trim()}`));
      else done(String(stdout));
    });
  });
}

// ---------------------------------------------------------------------------
// Bundles
// ---------------------------------------------------------------------------

interface Latest { build: number; api: number; file: string; sha256: string }

async function fetchLatest(origin: string): Promise<Latest> {
  const response = await fetch(`${origin}${CONNECTOR_PATH}/latest.json`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`${origin} answered ${response.status}.`);
  const value = (await response.json()) as Partial<Latest>;
  if (!Number.isSafeInteger(value.build) || (value.build ?? 0) <= 0 || !Number.isSafeInteger(value.api)
    || typeof value.file !== "string" || !/^connector-\d+\.zip$/.test(value.file)
    || typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.sha256)) {
    throw new Error("The update information is not valid.");
  }
  return value as Latest;
}

// Downloads and installs a newer bundle. Without one installed, failing is an
// error; otherwise the current bundle keeps running.
async function update(origin: string, { required }: { required: boolean }) {
  const { current } = await readState(PATHS.bundles);
  let latest: Latest;
  try {
    latest = await fetchLatest(origin);
  } catch (error) {
    if (required && !current) throw new LauncherError(`Could not reach ${origin}: ${errorText(error)}`);
    await log(`Update check failed: ${errorText(error)}`);
    return;
  }
  if (current && latest.build <= current) return;
  if (latest.api > CONNECTOR_BUNDLE_API) {
    const message = "This version of WKND Deck needs a newer installer. Run the command from the browser again.";
    if (!current) throw new LauncherError(message);
    await log(message);
    return;
  }
  const response = await fetch(`${origin}${CONNECTOR_PATH}/${latest.file}`, { redirect: "error", signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new LauncherError(`Download failed (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (sha256(bytes) !== latest.sha256) throw new LauncherError("The download is damaged. Try again.");
  const manifest = await installBundle(bytes, { bundlesDir: PATHS.bundles, publicKey, newerThan: current ?? 0, maxApi: CONNECTOR_BUNDLE_API });
  await log(`Installed connector build ${manifest.build}.`);
}

// The current bundle, checked file by file. A damaged one is dropped so the
// next update downloads it again.
async function currentBundle() {
  const state = await readState(PATHS.bundles);
  if (!state.current) return null;
  const dir = join(PATHS.bundles, String(state.current));
  try {
    const manifest = await verifyBundleDir(dir, publicKey);
    if (manifest.build !== state.current) throw new Error("Bundle folder and manifest disagree.");
    return { dir, build: manifest.build };
  } catch (error) {
    await log(`Dropping bundle ${state.current}: ${errorText(error)}`);
    await rm(dir, { recursive: true, force: true });
    await writeState(PATHS.bundles, { bad: state.bad });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function runningPid() {
  try {
    const pid = Number(await readFile(PATHS.pid, "utf8"));
    return Number.isSafeInteger(pid) && pid > 0 && isAlive(pid) ? pid : null;
  } catch {
    return null;
  }
}

interface ConnectorInfo { connector?: string; build?: number; launcher?: number }

// What answers on the connector's port: ours, another program, or nothing.
async function probe(): Promise<{ state: "ours"; info: ConnectorInfo } | { state: "other" | "none" }> {
  try {
    const response = await fetch(`${CONNECTOR_URL}/connector`, { signal: AbortSignal.timeout(2000) });
    const info = (await response.json().catch(() => ({}))) as ConnectorInfo;
    return info.connector === "wknd-deck" ? { state: "ours", info } : { state: "other" };
  } catch {
    return { state: "none" };
  }
}

async function waitFor(check: () => Promise<boolean>, ms: number) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return true;
    await sleep(500);
  }
  return false;
}

// Runs the connector from the current bundle until stopped: restarts it when
// it asks to (after looking for an update) and, with a growing pause, when it
// crashes.
async function serve() {
  await mkdir(HOME, { recursive: true });
  const other = await runningPid();
  if (other && other !== process.pid) {
    await log(`Already running (pid ${other}).`);
    return;
  }
  await writeFile(PATHS.pid, String(process.pid));
  const origin = await webOrigin();
  let child: ChildProcess | null = null;
  let stopping = false;
  const stop = () => {
    stopping = true;
    child?.kill("SIGTERM");
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  await log(`Launcher ${LAUNCHER_VERSION} started for ${origin}.`);

  let failures = 0;
  while (!stopping) {
    await update(origin, { required: false }).catch((error) => log(`Update failed: ${errorText(error)}`));
    const bundle = await currentBundle();
    if (!bundle) {
      await log("No usable connector bundle. Trying again in a minute.");
      await sleep(60_000);
      continue;
    }
    const started = Date.now();
    const running: ChildProcess = spawn(process.execPath, [join(bundle.dir, "connector.cjs")], {
      env: {
        ...process.env,
        WKND_CONNECTOR_HOME: HOME,
        WKND_CONNECTOR_ORIGIN: origin,
        WKND_CONNECTOR_BUILD: String(bundle.build),
        WKND_CONNECTOR_LAUNCHER: String(LAUNCHER_VERSION),
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child = running;
    for (const stream of [running.stdout, running.stderr]) {
      if (stream) createInterface({ input: stream }).on("line", (line) => void log(line));
    }
    const code = await new Promise<number | null>((done) => {
      running.once("exit", (exitCode) => done(exitCode));
      running.once("error", (error) => {
        void log(`Could not start the connector: ${error.message}`);
        done(1);
      });
    });
    child = null;
    if (stopping) break;
    if (code === RESTART_EXIT_CODE) {
      failures = 0;
      continue;
    }
    failures = Date.now() - started > 60_000 ? 1 : failures + 1;
    const seconds = BACKOFF_SECONDS[Math.min(failures, BACKOFF_SECONDS.length) - 1];
    await log(`Connector stopped (exit ${code}). Starting again in ${seconds} s.`);
    await sleep(seconds * 1000);
  }
  if ((await readFile(PATHS.pid, "utf8").catch(() => "")) === String(process.pid)) await rm(PATHS.pid, { force: true });
  await log("Launcher stopped.");
}

// ---------------------------------------------------------------------------
// Starting at login
// ---------------------------------------------------------------------------

const autostart = () => process.env.WKND_CONNECTOR_AUTOSTART !== "0";
const launcherPath = () => resolve(process.argv[1]);
const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function launchAgentPlist() {
  const args = [process.execPath, launcherPath(), "serve"].map((arg) => `    <string>${xml(arg)}</string>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WKND_CONNECTOR_HOME</key>
    <string>${xml(HOME)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>StandardOutPath</key>
  <string>${xml(join(PATHS.logs, "launchd.log"))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(join(PATHS.logs, "launchd.log"))}</string>
</dict>
</plist>
`;
}

// A VBScript that starts the launcher without a console window.
function hiddenStartScript() {
  const quoted = (value: string) => `""${value.replace(/"/g, "")}""`;
  return `Set shell = CreateObject("WScript.Shell")\r\nshell.Environment("PROCESS")("WKND_CONNECTOR_HOME") = "${HOME.replace(/"/g, "")}"\r\nshell.Run "${quoted(process.execPath)} ${quoted(launcherPath())} serve", 0, False\r\n`;
}

async function startBackground() {
  await mkdir(PATHS.logs, { recursive: true });
  if (autostart() && process.platform === "darwin") {
    await mkdir(join(homedir(), "Library", "LaunchAgents"), { recursive: true });
    await writeFile(PLIST, launchAgentPlist());
    const domain = `gui/${process.getuid?.() ?? 501}`;
    await run("launchctl", ["bootout", `${domain}/${LABEL}`]).catch(() => undefined);
    // launchd may still be letting go of the old one.
    for (let attempt = 0; ; attempt += 1) {
      try {
        await run("launchctl", ["bootstrap", domain, PLIST]);
        break;
      } catch (error) {
        if (attempt >= 4) throw error;
        await sleep(1000);
      }
    }
    return;
  }
  if (autostart() && process.platform === "win32") {
    // UTF-16 with a byte order mark, so folder names outside ASCII survive.
    await writeFile(PATHS.vbs, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(hiddenStartScript(), "utf16le")]));
    await run("reg", ["add", RUN_KEY, "/v", RUN_VALUE, "/t", "REG_SZ", "/d", `wscript.exe "${PATHS.vbs}"`, "/f"]);
    spawn("wscript.exe", [PATHS.vbs], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    return;
  }
  // Other systems and tests: start now, but not at login.
  spawn(process.execPath, [launcherPath(), "serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env, WKND_CONNECTOR_HOME: HOME },
  }).unref();
}

async function stopBackground() {
  if (process.platform === "darwin") {
    await run("launchctl", ["bootout", `gui/${process.getuid?.() ?? 501}/${LABEL}`]).catch(() => undefined);
  }
  // Also a launcher started without launchd, or on Windows.
  const pid = await runningPid();
  if (pid && pid !== process.pid) {
    if (process.platform === "win32") await run("taskkill", ["/PID", String(pid), "/T", "/F"]).catch(() => undefined);
    else process.kill(pid, "SIGTERM");
  }
  await waitFor(async () => !(await runningPid()) && (await probe()).state === "none", 15_000);
}

async function removeAutostart() {
  if (process.platform === "darwin") await rm(PLIST, { force: true });
  if (process.platform === "win32") {
    await run("reg", ["delete", RUN_KEY, "/v", RUN_VALUE, "/f"]).catch(() => undefined);
    await rm(PATHS.vbs, { force: true });
  }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function addPairingCode(code: string) {
  const response = await fetch(`${CONNECTOR_URL}/connector/codes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new LauncherError("The connector did not take the pairing code. Copy the command from the browser again.");
}

async function install(code: string | undefined) {
  if (!code || !/^[A-Za-z0-9]{6,12}$/.test(code)) throw new LauncherError("The pairing code is missing. Copy the command from the browser again.");
  await mkdir(HOME, { recursive: true });
  if (process.env.WKND_CONNECTOR_DEV === "1" && process.env.WKND_CONNECTOR_ORIGIN) {
    if (!isAllowedOrigin(process.env.WKND_CONNECTOR_ORIGIN)) throw new LauncherError("WKND_CONNECTOR_ORIGIN must be the online editor or a local one.");
    await writeFile(PATHS.config, JSON.stringify({ origin: new URL(process.env.WKND_CONNECTOR_ORIGIN).origin }));
  }
  const origin = await webOrigin();

  say("Checking for the latest WKND Deck…");
  await update(origin, { required: true });
  const bundle = await currentBundle();
  if (!bundle) throw new LauncherError("The download could not be verified. Try again.");

  const found = await probe();
  if (found.state === "other") throw new LauncherError(`Port ${new URL(CONNECTOR_URL).port} is used by another program. Close it and run the command again.`);
  const upToDate = found.state === "ours" && found.info.build === bundle.build && found.info.launcher === LAUNCHER_VERSION;
  if (!upToDate) {
    if (found.state === "ours") say("Restarting WKND Deck…");
    await stopBackground();
    await startBackground();
  } else if (autostart() && process.platform === "darwin") {
    // Keep the login item pointing at this launcher.
    await writeFile(PLIST, launchAgentPlist());
  }

  say("Starting WKND Deck…");
  if (!(await waitFor(async () => (await probe()).state === "ours", 90_000))) {
    throw new LauncherError(`WKND Deck did not start. Details are in ${PATHS.log}`);
  }
  await addPairingCode(code);
  say("");
  say("WKND Deck is ready. Go back to the browser: it connects by itself.");
  say(autostart() && process.platform !== "linux" ? "It starts by itself when you log in, so you can close this window." : "");
}

async function status() {
  const found = await probe();
  const { current } = await readState(PATHS.bundles);
  let paired = 0;
  try {
    paired = (JSON.parse(await readFile(join(PATHS.data, "web-tokens.json"), "utf8")) as { tokens?: unknown[] }).tokens?.length ?? 0;
  } catch {
    // None paired yet.
  }
  say(`WKND Deck connector (${HOME})`);
  say(`  Running:          ${found.state === "ours" ? `yes, build ${found.info.build}` : found.state === "other" ? "no, another program uses its port" : "no"}`);
  say(`  Installed build:  ${current ?? "none"}`);
  say(`  Paired browsers:  ${paired}`);
  say(`  For:              ${await webOrigin()}`);
  say(`  Log:              ${PATHS.log}`);
}

async function reset() {
  await stopBackground();
  await rm(join(PATHS.data, "web-tokens.json"), { force: true });
  await startBackground();
  say("Every browser was unpaired. Run the command from the browser to pair one again.");
}

async function uninstall() {
  await stopBackground();
  await removeAutostart();
  for (const path of [PATHS.bundles, PATHS.cache, PATHS.pid, PATHS.config, PATHS.vbs]) await rm(path, { recursive: true, force: true });
  if (process.platform === "win32") {
    // Windows keeps the running node.exe locked, so remove it once this exits.
    const command = `ping 127.0.0.1 -n 3 > nul & rmdir /s /q "${PATHS.runtime}" & del /q "${launcherPath()}"`;
    spawn("cmd.exe", ["/c", command], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } else {
    await rm(PATHS.runtime, { recursive: true, force: true });
    await rm(launcherPath(), { force: true });
  }
  say("WKND Deck was removed from this computer.");
  say(`Decks made with AI are kept in ${PATHS.data}. Delete that folder to remove them too.`);
}

async function main() {
  const [command, argument] = process.argv.slice(2);
  switch (command) {
    case "install": return install(argument);
    case "serve": return serve();
    case "status": return status();
    case "stop":
      await stopBackground();
      say("WKND Deck stopped. It starts again when you log in, or when you run the command from the browser.");
      return;
    case "reset": return reset();
    case "uninstall": return uninstall();
    default:
      say("Usage: node launcher.cjs install <code> | serve | status | stop | reset | uninstall");
      process.exitCode = 1;
  }
}

main().catch(async (error) => {
  await log(`Error: ${errorText(error)}`);
  console.error(error instanceof LauncherError ? `WKND Deck: ${error.message}` : error);
  process.exit(1);
});
