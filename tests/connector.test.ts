// The web connector (connector/, docs/web-connector.md): the online editor may
// use this computer's AI bridge only after the user ran the install command
// with the code the editor shows, and only from the editor's own origin.

import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { assetCache } from "../connector/service";
import { installCommand } from "../connector/constants";
import { appOrigin, readConnection } from "../lib/deck-service/connection";
import { renderPageUrl } from "../lib/deck-service/render-contract";
import { createPairing, normalizeCode } from "../scripts/connector-pairing.mjs";

const EDITOR = "https://editor.example";

async function tempDir(t: { after: (fn: () => unknown) => void }) {
  const dir = await mkdtemp(join(tmpdir(), "web-connector-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("pairing trades a code from the terminal for a token tied to one origin", async (t) => {
  const dir = await tempDir(t);
  const file = join(dir, "web-tokens.json");
  let time = 1_000_000;
  const pairing = createPairing({ file, now: () => time });

  assert.equal(normalizeCode(" abcd2345 "), "ABCD2345");
  assert.equal(normalizeCode("ab"), null);
  assert.equal(pairing.addCode("no spaces!"), false);
  assert.equal(await pairing.pair("ABCD2345", EDITOR), null, "a code nobody added");

  assert.equal(pairing.addCode("ABCD2345"), true);
  const token = await pairing.pair("abcd2345", EDITOR);
  assert.match(token ?? "", /^[a-f0-9]{64}$/);
  assert.equal(await pairing.pair("ABCD2345", EDITOR), null, "a code works once");

  assert.equal(await pairing.verify(token, EDITOR), true);
  assert.equal(await pairing.verify(token, "https://other.example"), false);
  assert.equal(await pairing.verify("0".repeat(64), EDITOR), false);

  // Only the hash is stored, readable by the user alone, and it survives a restart.
  const saved = await readFile(file, "utf8");
  assert.ok(!saved.includes(token!));
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(await createPairing({ file }).verify(token, EDITOR), true);

  // Codes run out after 15 minutes.
  pairing.addCode("WXYZ6789");
  time += 15 * 60_000;
  assert.equal(await pairing.pair("WXYZ6789", EDITOR), null);

  await pairing.revoke(token);
  assert.equal(await pairing.verify(token, EDITOR), false);
});

interface Bridge {
  process: ChildProcess;
  url: string;
  port: number;
  exit: Promise<number | null>;
}

async function startBridge(t: { after: (fn: () => unknown) => void }, env: Record<string, string>): Promise<Bridge> {
  const port = await freePort();
  const child = spawn(process.execPath, ["scripts/ai-bridge.mjs"], {
    env: { ...process.env, AI_BRIDGE_PORT: String(port), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exit = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  t.after(() => {
    if (child.exitCode === null) child.kill();
  });
  let output = "";
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The bridge did not start:\n${output}`)), 15_000);
    const read = (chunk: Buffer) => {
      output += String(chunk);
      if (output.includes("AI bridge ready")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    void exit.then(() => reject(new Error(`The bridge exited:\n${output}`)));
  });
  return { process: child, url: `http://127.0.0.1:${port}`, port, exit };
}

const connectorEnv = (dataDir: string) => ({
  AI_BRIDGE_WEB_ORIGINS: EDITOR,
  DECK_DATA_DIR: dataDir,
  WKND_CONNECTOR_BUILD: "42",
  WKND_CONNECTOR_LAUNCHER: "1",
});

async function call(bridge: Bridge, path: string, options: { method?: string; origin?: string; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (options.origin) headers.Origin = options.origin;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${bridge.url}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Empty (a preflight) or not JSON.
  }
  return { status: response.status, headers: response.headers, body };
}

// A request with another Host header, as a DNS-rebinding page would send.
function callWithHost(port: number, host: string, path: string, headers: Record<string, string>) {
  return new Promise<number>((resolve, reject) => {
    const request = httpRequest({ host: "127.0.0.1", port, path, headers: { ...headers, Host: host } }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.on("error", reject);
    request.end();
  });
}

test("the bridge in connector mode serves only a paired browser of the editor", async (t) => {
  const dataDir = await tempDir(t);
  const bridge = await startBridge(t, connectorEnv(dataDir));
  const editor = { origin: EDITOR };

  const info = await call(bridge, "/connector", editor);
  assert.equal(info.status, 200);
  assert.deepEqual(info.body, { connector: "wknd-deck", api: 1, build: 42, launcher: 1, paired: false });
  assert.equal(info.headers.get("access-control-allow-origin"), EDITOR);

  assert.equal((await call(bridge, "/connector", { origin: "https://other.example" })).status, 403, "another site");

  const preflight = await call(bridge, "/api/deck-agent/status", { ...editor, method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-headers") ?? "", /Authorization/);

  // Before pairing nothing else answers.
  const unpaired = await call(bridge, "/api/deck-agent/status", editor);
  assert.equal(unpaired.status, 401);
  assert.equal(unpaired.body?.code, "NOT_PAIRED");
  assert.equal((await call(bridge, "/api/slide-chat", { ...editor, method: "POST", body: {} })).status, 401);

  // Only the terminal adds codes: a page always sends an Origin.
  assert.equal((await call(bridge, "/connector/codes", { ...editor, method: "POST", body: { code: "ABCD2345" } })).status, 403);
  assert.equal((await call(bridge, "/connector/codes", { method: "POST", body: { code: "ABCD2345" } })).status, 200);

  const wrong = await call(bridge, "/connector/pair", { ...editor, method: "POST", body: { code: "ZZZZ9999" } });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body?.code, "PAIRING_CODE");
  assert.equal((await call(bridge, "/connector/pair", { method: "POST", body: { code: "ABCD2345" } })).status, 403, "pairing needs a browser");

  const paired = await call(bridge, "/connector/pair", { ...editor, method: "POST", body: { code: "abcd2345" } });
  assert.equal(paired.status, 200);
  const token = String(paired.body?.token);
  assert.equal((await call(bridge, "/connector/pair", { ...editor, method: "POST", body: { code: "ABCD2345" } })).status, 403, "a code works once");

  assert.equal((await call(bridge, "/connector", { ...editor, token })).body?.paired, true);
  assert.equal((await call(bridge, "/api/deck-agent/status", { ...editor, token })).status, 200);
  assert.equal((await call(bridge, "/api/deck-agent/status", { token })).status, 401, "a token without the editor's origin");
  assert.equal(await callWithHost(bridge.port, `attacker.example:${bridge.port}`, "/connector", { Origin: EDITOR, Authorization: `Bearer ${token}` }), 403);

  // A restart for an update ends the bridge with the restart code; the token
  // keeps working afterwards.
  const restart = await call(bridge, "/connector/restart", { ...editor, method: "POST", token });
  assert.equal(restart.status, 200);
  assert.equal(await bridge.exit, 75);

  const next = await startBridge(t, connectorEnv(dataDir));
  assert.equal((await call(next, "/api/deck-agent/status", { ...editor, token })).status, 200);
  assert.equal((await call(next, "/connector/unpair", { ...editor, method: "POST", token })).status, 200);
  assert.equal((await call(next, "/api/deck-agent/status", { ...editor, token })).status, 401);
});

test("the bridge without web origins works as before, for local pages only", async (t) => {
  const dataDir = await tempDir(t);
  const bridge = await startBridge(t, { DECK_DATA_DIR: dataDir, AI_BRIDGE_WEB_ORIGINS: "" });
  assert.equal((await call(bridge, "/api/deck-agent/status", { origin: "http://localhost:3000" })).status, 200);
  assert.equal((await call(bridge, "/api/deck-agent/status", { origin: EDITOR })).status, 403);
  assert.equal((await call(bridge, "/connector", { origin: "http://localhost:3000" })).status, 404);
});

test("the deck service accepts the editor's https origin and a separate render site", async (t) => {
  assert.equal(appOrigin("https://deck-builder.example/"), "https://deck-builder.example");
  assert.equal(appOrigin("http://127.0.0.1:3000"), "http://127.0.0.1:3000");
  assert.throws(() => appOrigin("http://deck-builder.example"));
  assert.throws(() => appOrigin("https://deck-builder.example/editor"));

  const dir = await tempDir(t);
  await writeFile(join(dir, "connection.json"), JSON.stringify({
    url: "http://127.0.0.1:8796", token: "secret", appUrl: EDITOR, renderUrl: "http://127.0.0.1:8797",
  }));
  const connection = await readConnection(dir);
  assert.equal(connection.appUrl, EDITOR);
  assert.equal(connection.renderUrl, "http://127.0.0.1:8797");
  assert.match(renderPageUrl(connection, "deck", "slide"), /^http:\/\/127\.0\.0\.1:8797\/render\?/);
  assert.match(renderPageUrl({ ...connection, renderUrl: undefined }, "deck", "slide"), /^https:\/\/editor\.example\/render\?/);
});

test("the render site fetches pictures from the editor once and keeps them", async (t) => {
  const cacheDir = await tempDir(t);
  let requests = 0;
  const site = createServer((request, response) => {
    requests += 1;
    if (request.url === "/assets/team/photo.png") {
      response.end("picture");
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => site.close(resolve)));
  const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const missing = assetCache(origin, cacheDir);

  const file = await missing("/assets/team/photo.png");
  assert.ok(file?.startsWith(cacheDir));
  assert.equal(await readFile(file!, "utf8"), "picture");
  assert.equal(await missing("/assets/team/photo.png"), file);
  assert.equal(requests, 1, "kept after the first fetch");

  assert.equal(await missing("/assets/team/none.png"), null);
  assert.equal(await missing("/editor/index.html"), null, "only pictures");
  assert.equal(await missing("/assets/../../secret"), null);
  assert.equal(await missing("/assets/%2e%2e/%2e%2e/secret"), null);
  assert.equal(requests, 2);
});

test("the install command carries the code and, for testing, another editor", () => {
  assert.equal(
    installCommand("mac", "ABCD2345", "https://deck-builder.xfrz-ai.workers.dev"),
    "curl -fsSL https://deck-builder.xfrz-ai.workers.dev/connector/install.sh | bash -s -- ABCD2345",
  );
  assert.match(installCommand("mac", "ABCD2345", "http://localhost:3999"), /WKND_CONNECTOR_ORIGIN=http:\/\/localhost:3999 bash -s -- ABCD2345$/);
  assert.match(installCommand("windows", "ABCD2345", "https://deck-builder.xfrz-ai.workers.dev"), /\$env:WKND_CODE='ABCD2345'; irm https:\/\/deck-builder\.xfrz-ai\.workers\.dev\/connector\/install\.ps1 \| iex$/);
});
