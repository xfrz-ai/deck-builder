#!/usr/bin/env node
// Local-only bridge between the deck editor's AI features and the user's own
// AI agent: Claude Code or Codex, whichever is turned on (scripts/agents.mjs).
// The agent runs headless with its own login, so no API key is needed.
// Listens on 127.0.0.1 only; never deploy this.
// The Library's "Create with AI" chat lives in ./deck-agent-chat.mjs.
//
//   npm run ai-bridge
//
// Optional env: AI_BRIDGE_PORT (default 8787), AI_BRIDGE_MODEL (Claude Code
// model, e.g. "opus", used while the Create with AI panel's model is Default).
//
// Web connector mode (connector/service.ts sets AI_BRIDGE_WEB_ORIGINS): only
// the online editor's origins may call the bridge, and only from a browser
// paired through ./connector-pairing.mjs. Local pages are refused.

import { createServer } from "node:http";
import { join } from "node:path";

import { runAgentOnce } from "./agents.mjs";
import { bearerToken, createPairing } from "./connector-pairing.mjs";
import { handleDeckAgentRequest, hasActiveTurns } from "./deck-agent-chat.mjs";

const PORT = Number(process.env.AI_BRIDGE_PORT ?? 8787);
const TIMEOUT_MS = 180_000;
const MAX_BODY_BYTES = 2_000_000;
const ALLOWED_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const WEB_ORIGINS = (process.env.AI_BRIDGE_WEB_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
const CONNECTOR = WEB_ORIGINS.length > 0;
if (CONNECTOR && !process.env.DECK_DATA_DIR) throw new Error("The web connector needs DECK_DATA_DIR.");
const pairing = CONNECTOR ? createPairing({ file: join(process.env.DECK_DATA_DIR, "web-tokens.json") }) : null;
// Exit code that asks the connector to restart, after looking for an update.
// This and `api` below mirror RESTART_EXIT_CODE and CONNECTOR_API in
// connector/constants.ts, which this plain-Node script can't import.
const RESTART_EXIT_CODE = 75;
// What the editor reads before pairing: which connector this is.
const CONNECTOR_INFO = {
  connector: "wknd-deck",
  api: 1,
  build: Number(process.env.WKND_CONNECTOR_BUILD) || 0,
  launcher: Number(process.env.WKND_CONNECTOR_LAUNCHER) || 0,
};
let oneShots = 0;

const SHARED_RULES = `The layout is drawn by the editor from this data, so you only change text, structure and the listed fields.

General rules:
- Keep the id of every item that still exists. Give new items "id": null.
- Respect the limits in the data. If the instruction would break a limit, return "data": null, explain the limit in reply and suggest an alternative.
- Only change what the instruction asks for. Keep everything else exactly as it is.
- If the instruction is a question or unclear, answer or ask in reply and return "data": null.
- Write reply in the same language as the user, in one or two short sentences.
- When errors from a previous attempt are given, fix exactly those problems.
- Respond with only one JSON object, no markdown fences: {"reply": string, "data": null | <content>}`;

const PROMPTS = {
  team: `You edit the content of one "Our Team" slide in a presentation editor.

Team rules:
- At most limits.groups groups and limits.membersPerGroup members per group, at least one of each.
- Text must fit small cards: group names 1-3 words, descriptions under ~40 characters, roles under ~28 characters.
- When the user does not give names, use "Full Name" as the member name and a sensible role.
- Only org and tree variants have a leader; otherwise leader is null.

<content> shape:
{"leader": {"name": string, "role": string, "badge": string} | null, "groups": [{"id": string | null, "name": string, "description": string, "members": [{"id": string | null, "name": string, "role": string}]}]}

${SHARED_RULES}`,

  agenda: `You edit the content of one Agenda slide in a presentation editor.

Agenda rules:
- 1 to maxItems items.
- Which fields show depends on variant:
  - schedule: title (may use "\\n" for a second line), durationMinutes (whole minutes), kind ("session" or "break"); plus date (YYYY-MM-DD), location and startTime (HH:MM, 24h). All sessions must end before midnight. Short sessions only fit short titles.
  - chapters: title (one line) and page (page number as text, or "").
  - cards: title and description (one line each, description under ~40 characters).
  - spotlight: title and description; exactly one item has highlighted true.
- Keep fields the variant does not show as they are; for new items use description "", page "", durationMinutes 30, kind "session", highlighted false unless asked.

<content> shape:
{"date": string, "location": string, "startTime": string, "items": [{"id": string | null, "title": string, "description": string, "page": string, "durationMinutes": number, "kind": "session" | "break", "highlighted": boolean}]}

${SHARED_RULES}`,

  timeline: `You edit the content of one Timeline in a presentation editor.

Timeline rules:
- 1 to maxPhases phases, in chronological order.
- start and end are dates as YYYY-MM-DD, end on or after start.
- Which fields show depends on variant: bars shows only title and the dates; road, steps and roadmap show title (short, 1-3 words), a period label and description (fits two short lines, under ~60 characters).
- periodFormat ("weeks", "dates" or "months") controls the period label; only change it when asked.
- When moving or adding phases, keep the dates consistent with neighbouring phases.

<content> shape:
{"periodFormat": "weeks" | "dates" | "months", "phases": [{"id": string | null, "title": string, "description": string, "start": string, "end": string}]}

${SHARED_RULES}`,
};

function buildPrompt({ instruction, history, data, previousAttempt, errors }) {
  const parts = [`<current_content>\n${JSON.stringify(data, null, 2)}\n</current_content>`];
  if (Array.isArray(history) && history.length > 0) {
    const lines = history.slice(-6).map((turn) => `${turn.role}: ${turn.text}`);
    parts.push(`<conversation>\n${lines.join("\n")}\n</conversation>`);
  }
  parts.push(`<instruction>\n${instruction}\n</instruction>`);
  if (previousAttempt && Array.isArray(errors) && errors.length > 0) {
    parts.push(
      `<previous_attempt>\n${JSON.stringify(previousAttempt, null, 2)}\n</previous_attempt>`,
      `<errors>\nThe editor rejected your previous attempt:\n${errors.map((error) => `- ${error}`).join("\n")}\n</errors>`,
    );
  }
  return parts.join("\n\n");
}

// The model is asked for bare JSON, but tolerate fences or stray text.
function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("The AI did not return JSON.");
  return JSON.parse(text.slice(start, end + 1));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function send(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

const isLocalHost = (request) => [`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(request.headers.host ?? "");

// /connector routes of the web connector. Before pairing the editor may only
// ask what runs here and trade a code for a token.
async function handleConnectorRequest(request, response, origin, path) {
  if (request.method === "GET" && path === "/connector") {
    const paired = origin ? await pairing.verify(bearerToken(request), origin) : false;
    send(response, 200, { ...CONNECTOR_INFO, paired });
    return;
  }
  if (request.method === "POST" && (path === "/connector/pair" || path === "/connector/codes")) {
    let code;
    try {
      code = JSON.parse(await readBody(request))?.code;
    } catch {
      send(response, 400, { error: "Request body must be JSON with a code." });
      return;
    }
    if (path === "/connector/codes") {
      // From the terminal on this computer: browsers always send an Origin on POST.
      if (origin) {
        send(response, 403, { error: "Pairing codes are added from the terminal." });
        return;
      }
      send(response, pairing.addCode(code) ? 200 : 400, { ok: true });
      return;
    }
    if (!origin) {
      send(response, 403, { error: "Pairing needs a browser." });
      return;
    }
    const token = await pairing.pair(code, origin);
    if (!token) {
      send(response, 403, { error: "This code is not waiting here. Run the command shown in the browser.", code: "PAIRING_CODE" });
      return;
    }
    console.log(`Paired a browser of ${origin}.`);
    send(response, 200, { token });
    return;
  }

  // The rest needs a paired browser.
  if (!origin || !(await pairing.verify(bearerToken(request), origin))) {
    send(response, 401, { error: "Pair this browser with the WKND Deck connector first.", code: "NOT_PAIRED" });
    return;
  }
  if (request.method === "POST" && path === "/connector/unpair") {
    await pairing.revoke(bearerToken(request));
    send(response, 200, { ok: true });
    return;
  }
  // Restart to pick up an update, unless the AI is still working.
  if (request.method === "POST" && path === "/connector/restart") {
    if (oneShots > 0 || hasActiveTurns()) {
      send(response, 409, { error: "The AI is still working. Try again when it is done.", code: "BUSY" });
      return;
    }
    send(response, 200, { ok: true });
    console.log("Restarting for an update.");
    response.on("finish", () => setTimeout(() => process.exit(RESTART_EXIT_CODE), 50));
    return;
  }
  send(response, 404, { error: "Not found." });
}

const server = createServer(async (request, response) => {
  const origin = request.headers.origin;
  const allowed = origin && (CONNECTOR ? WEB_ORIGINS.includes(origin) : ALLOWED_ORIGIN.test(origin));
  if (allowed) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", CONNECTOR ? "Content-Type, Authorization" : "Content-Type");
    if (CONNECTOR) response.setHeader("Access-Control-Max-Age", "600");
  } else if (origin) {
    send(response, 403, { error: "Origin not allowed." });
    return;
  }

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (CONNECTOR) {
    // Refuse pages that reach this port under another host name (DNS rebinding).
    if (!isLocalHost(request)) {
      send(response, 403, { error: "Local Host header required." });
      return;
    }
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (path === "/connector" || path.startsWith("/connector/")) {
      try {
        await handleConnectorRequest(request, response, origin, path);
      } catch (error) {
        console.error(`  ✗ ${error.message}`);
        if (!response.headersSent) send(response, 500, { error: error.message });
      }
      return;
    }
    if (!origin || !(await pairing.verify(bearerToken(request), origin))) {
      send(response, 401, { error: "Pair this browser with the WKND Deck connector first.", code: "NOT_PAIRED" });
      return;
    }
  }
  if (request.url?.startsWith("/api/deck-agent/")) {
    // The deck agent can build decks, so refuse pages that reach this port
    // under another host name (DNS rebinding).
    if (!isLocalHost(request)) {
      send(response, 403, { error: "Local Host header required." });
      return;
    }
    try {
      if (await handleDeckAgentRequest(request, response, readBody)) return;
    } catch (error) {
      console.error(`  ✗ ${error.message}`);
      if (!response.headersSent) send(response, 500, { error: error.message });
      return;
    }
  }
  if (request.method !== "POST" || request.url !== "/api/slide-chat") {
    send(response, 404, { error: "Not found." });
    return;
  }

  oneShots += 1;
  try {
    const payload = JSON.parse(await readBody(request));
    const systemPrompt = PROMPTS[payload.kind];
    if (!systemPrompt || typeof payload.instruction !== "string" || !payload.instruction.trim() || typeof payload.data !== "object") {
      send(response, 400, { error: "kind, instruction and data are required." });
      return;
    }
    console.log(`→ [${payload.kind}] ${payload.instruction.slice(0, 80)}${payload.errors ? " (retry)" : ""}`);
    const result = extractJson(await runAgentOnce(systemPrompt, buildPrompt(payload), TIMEOUT_MS));
    send(response, 200, {
      reply: typeof result.reply === "string" ? result.reply : "",
      data: result.data ?? null,
    });
  } catch (error) {
    console.error(`  ✗ ${error.message}`);
    send(response, 500, { error: error.message });
  } finally {
    oneShots -= 1;
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`AI bridge ready on http://127.0.0.1:${PORT} (Claude Code or Codex, headless)${CONNECTOR ? ` for ${WEB_ORIGINS.join(", ")}` : ""}`);
});
