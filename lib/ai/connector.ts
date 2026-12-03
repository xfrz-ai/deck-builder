// The online editor's side of the web connector (connector/, docs/web-connector.md):
// the program on the user's computer that runs their own Claude Code or Codex
// for the editor. This finds it, pairs this browser with it, keeps it up to
// date, and adds the pairing token to every bridge request.
//
// The desktop app and `npm run dev` talk to their own local bridge instead,
// without pairing (AI_CONNECTOR_MODE is false there).

import { CONNECTOR_API, CONNECTOR_PATH, CONNECTOR_URL, LAUNCHER_VERSION, installCommand } from "@/connector/constants";

// The online editor (a production build without a bridge URL). Also for
// testing the connector locally with NEXT_PUBLIC_AI_CONNECTOR=1.
export const AI_CONNECTOR_MODE =
  process.env.NEXT_PUBLIC_AI_CONNECTOR === "1" ||
  (process.env.NODE_ENV !== "development" && !process.env.NEXT_PUBLIC_AI_BRIDGE_URL);

const TOKEN_KEY = "wknd-connector-token";
const CODE_KEY = "wknd-connector-code";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function connectorToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function forgetConnector() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage is off; nothing was saved.
  }
}

// The online editor calls this computer only once this browser is paired:
// before that, any request would make Chrome ask every visitor for access.
export const NOT_PAIRED_MESSAGE = "AI isn't set up in this browser yet. Click Create with AI to set it up.";
export const connectorUnpaired = () => AI_CONNECTOR_MODE && !connectorToken();

// Headers for a request to the bridge: the pairing token, on the online editor.
export function connectorHeaders(): Record<string, string> {
  if (!AI_CONNECTOR_MODE) return {};
  const token = connectorToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface ConnectorInfo {
  api: number;
  build: number;
  launcher: number;
  paired: boolean;
}

// What runs on the connector's port, or null when it isn't WKND Deck (or
// nothing answers, or the browser blocks the request).
export async function probeConnector(timeoutMs = 4000): Promise<ConnectorInfo | null> {
  try {
    const response = await fetch(`${CONNECTOR_URL}/connector`, {
      headers: connectorHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await response.json()) as Record<string, unknown>;
    if (body?.connector !== "wknd-deck") return null;
    return {
      api: Number(body.api) || 0,
      build: Number(body.build) || 0,
      launcher: Number(body.launcher) || 0,
      paired: body.paired === true,
    };
  } catch {
    return null;
  }
}

// Trades the code from the install command for a token. False while the
// connector doesn't know the code yet.
export async function pairConnector(code: string) {
  try {
    const response = await fetch(`${CONNECTOR_URL}/connector/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as { token?: unknown } | null;
    if (!response.ok || typeof body?.token !== "string") return false;
    localStorage.setItem(TOKEN_KEY, body.token);
    return true;
  } catch {
    return false;
  }
}

// A connector too old for this editor: only the install command updates its
// launcher.
export const needsReinstall = (info: ConnectorInfo) => info.api < CONNECTOR_API || info.launcher < LAUNCHER_VERSION;

async function latestBuild() {
  try {
    const response = await fetch(`${CONNECTOR_PATH}/latest.json`, { cache: "no-store" });
    const body = (await response.json()) as { build?: unknown };
    return Number.isSafeInteger(body.build) ? (body.build as number) : null;
  } catch {
    // `next dev` has no connector downloads.
    return null;
  }
}

// Restarts a connector older than this editor, so its launcher installs the
// new version. Best effort: a busy or slow connector keeps its version.
async function updateConnector(info: ConnectorInfo, onUpdating?: () => void) {
  const latest = await latestBuild();
  if (!latest || info.build >= latest) return;
  onUpdating?.();
  const response = await fetch(`${CONNECTOR_URL}/connector/restart`, { method: "POST", headers: connectorHeaders() }).catch(() => null);
  if (!response?.ok) return;
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    await sleep(1000);
    const next = await probeConnector(2000);
    if (next && next.build >= latest) return;
  }
}

export type ConnectorStatus = "ready" | "setup" | "reinstall";

// Whether the AI can be used now: "setup" when this browser isn't paired with
// a running connector, "reinstall" when the connector is too old.
export async function checkConnector(onUpdating?: () => void): Promise<ConnectorStatus> {
  if (!AI_CONNECTOR_MODE) return "ready";
  if (!connectorToken()) return "setup";
  const info = await probeConnector();
  if (!info) return "setup";
  if (!info.paired) {
    forgetConnector();
    return "setup";
  }
  if (needsReinstall(info)) return "reinstall";
  await updateConnector(info, onUpdating);
  return "ready";
}

// The code shown in this tab's install command. Kept for the tab, so a reload
// doesn't invalidate a command that is already running.
export function pairingCode() {
  let code = sessionStorage.getItem(CODE_KEY);
  if (!code) {
    code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
    sessionStorage.setItem(CODE_KEY, code);
  }
  return code;
}

export function connectorCommand(os: "mac" | "windows", code: string) {
  return installCommand(os, code, window.location.origin);
}

export function computerOs(): "mac" | "windows" | "other" {
  const platform = `${navigator.platform} ${navigator.userAgent}`;
  if (/Win/.test(platform)) return "windows";
  if (/Mac/.test(platform) && !/iPhone|iPad/.test(platform)) return "mac";
  return "other";
}

// Safari won't let an https page call the connector, so the editor sends
// Safari users to Chrome.
export function isSafari() {
  const agent = navigator.userAgent;
  return /Safari\//.test(agent) && !/Chrome\/|Chromium\/|CriOS\/|Edg\/|OPR\/|Firefox\/|FxiOS\//.test(agent);
}
