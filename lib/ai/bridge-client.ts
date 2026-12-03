import { CONNECTOR_URL } from "@/connector/constants";
import { AI_CONNECTOR_MODE, connectorHeaders, connectorUnpaired, forgetConnector, NOT_PAIRED_MESSAGE } from "@/lib/ai/connector";

// The local bridge (scripts/ai-bridge.mjs) that runs the user's AI agent
// (Claude Code or Codex) headless: the desktop app's, `npm run ai-bridge` in
// development, or the web connector's for the online editor, which needs this
// browser to be paired first (lib/ai/connector.ts).
export const AI_BRIDGE_URL = AI_CONNECTOR_MODE
  ? CONNECTOR_URL
  : process.env.NEXT_PUBLIC_AI_BRIDGE_URL ?? "http://127.0.0.1:8787";

// What to tell the user when the bridge can't be reached.
export const BRIDGE_DOWN_MESSAGE = AI_CONNECTOR_MODE
  ? "WKND Deck isn't running on this computer. Use Create with AI to set it up again."
  : "The AI bridge isn't running. Start it with `npm run ai-bridge` in a separate terminal.";
export const BRIDGE_OUTDATED_MESSAGE = AI_CONNECTOR_MODE
  ? "WKND Deck on this computer is out of date. Use Create with AI to update it."
  : "The AI bridge is out of date. Restart it with `npm run ai-bridge`.";

export type SlideChatKind = "team" | "agenda" | "timeline";

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface SlideChatRequest {
  kind: SlideChatKind;
  instruction: string;
  history: ChatTurn[];
  // The slide content the AI may change, in the shape its prompt describes.
  data: unknown;
  // Set on a retry: what the AI proposed last time and why it didn't fit.
  previousAttempt?: unknown;
  errors?: string[];
}

export interface SlideChatResponse {
  reply: string;
  // The proposed content, or null when the AI answered without changes.
  data: unknown | null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// Turns validation errors keyed by "<id>.<field>" into lines the AI can act
// on, naming the item each problem belongs to.
export function describeErrors(labels: ReadonlyMap<string, string>, errors: Record<string, string>) {
  return Object.entries(errors).map(([key, message]) => {
    const dot = key.lastIndexOf(".");
    const owner = dot === -1 ? key : key.slice(0, dot);
    const field = dot === -1 ? "" : ` ${key.slice(dot + 1)}`;
    return `${labels.get(owner) ?? owner}${field}: ${message}`;
  });
}

async function postToBridge(path: string, body: unknown, signal?: AbortSignal) {
  if (connectorUnpaired()) throw new Error(NOT_PAIRED_MESSAGE);
  let response: Response;
  try {
    response = await fetch(`${AI_BRIDGE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...connectorHeaders() },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(BRIDGE_DOWN_MESSAGE);
  }
  const result = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (response.status === 404) {
    throw new Error(BRIDGE_OUTDATED_MESSAGE);
  }
  if (result?.code === "NOT_PAIRED") {
    forgetConnector();
    throw new Error(NOT_PAIRED_MESSAGE);
  }
  if (!response.ok || !result) {
    throw new Error(typeof result?.error === "string" ? result.error : `AI bridge error (${response.status}).`);
  }
  return result;
}

export async function requestSlideEdit(
  request: SlideChatRequest,
  signal?: AbortSignal,
): Promise<SlideChatResponse> {
  const body = await postToBridge("/api/slide-chat", request, signal);
  return {
    reply: typeof body.reply === "string" ? body.reply : "",
    data: body.data ?? null,
  };
}
