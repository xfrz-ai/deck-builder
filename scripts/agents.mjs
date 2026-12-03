// The AI agents the bridge can run: the user's own Claude Code or Codex CLI,
// each with its own login, so no API keys are involved. At most one agent is
// active; the choice, and the model picked for each agent, are stored next to
// the decks (agent-settings.json) and apply to every AI feature (Create with
// AI, slide chat, document import).

import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { spawnCommand } from "./agent-command.mjs";
import { wkndDeckCommand } from "./wknd-deck-command.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = resolve(process.env.DECK_DATA_DIR ?? join(ROOT, ".deck-builder"));
const SETTINGS_FILE = join(DATA_DIR, "agent-settings.json");
const DETECT_TTL_MS = 30_000;
const DETECT_TIMEOUT_MS = 15_000;
const ONE_SHOT_TIMEOUT_MS = 180_000;

// One-shot answers run in an empty folder, so the agent never sees a project.
const WORK_DIR = mkdtempSync(join(tmpdir(), "deck-ai-"));

// Listed, and picked by default, in this order.
export const AGENTS = {
  // Claude Code driving the deck through the wknd-deck CLI and its skill
  // instead of the MCP tools. It comes first, so it is the default. Offered
  // wherever the CLI can run: from source in a checkout, or prebuilt in the
  // desktop bundle (see ./wknd-deck-command.mjs).
  ...(wkndDeckCommand(ROOT) ? {
    "claude-cli": {
      id: "claude-cli",
      name: "Claude Code · CLI (beta)",
      command: "claude",
      installHint: "Install Claude Code, then run `claude` in Terminal to log in.",
      loginHint: "Run `claude` in Terminal and log in.",
    },
  } : {}),
  claude: {
    id: "claude",
    name: "Claude Code",
    command: "claude",
    installHint: "Install Claude Code, then run `claude` in Terminal to log in.",
    loginHint: "Run `claude` in Terminal and log in.",
  },
  codex: {
    id: "codex",
    name: "Codex",
    command: "codex",
    installHint: "Install the Codex CLI, then run `codex login` in Terminal.",
    loginHint: "Run `codex login` in Terminal.",
  },
};

export const isAgentId = (value) => typeof value === "string" && Object.hasOwn(AGENTS, value);

// Claude Code's aliases for the latest model of each family (`claude --model`),
// so the list doesn't go stale when a new version ships.
const CLAUDE_MODELS = [
  { id: "fable", name: "Fable" },
  { id: "opus", name: "Opus" },
  { id: "sonnet", name: "Sonnet" },
  { id: "haiku", name: "Haiku" },
];

// A model id goes on the command line, so it is kept to plain characters.
export const isModelId = (value) => typeof value === "string" && /^[A-Za-z0-9][\w.:[\]-]{0,99}$/.test(value);

// `codex debug models` prints the catalog of the installed Codex; the models
// its own picker offers have visibility "list", in order of priority.
export function parseCodexModels(text) {
  let catalog;
  try {
    catalog = JSON.parse(text);
  } catch {
    return [];
  }
  const rank = (model) => (typeof model.priority === "number" ? model.priority : Number.MAX_SAFE_INTEGER);
  return (Array.isArray(catalog?.models) ? catalog.models : [])
    .filter((model) => model?.visibility === "list" && isModelId(model.slug))
    .sort((a, b) => rank(a) - rank(b))
    .map((model) => ({ id: model.slug, name: typeof model.display_name === "string" && model.display_name.trim() ? model.display_name.trim() : model.slug }));
}

export const NO_AGENT_MESSAGE = "No AI agent is turned on. Turn on Claude Code or Codex in the Library's Create with AI panel.";

export class AgentError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

export function agentEnv() {
  const env = { ...process.env };
  // Allow starting the bridge from a terminal inside Claude Code.
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  // Set by the desktop app to run this bridge on Electron's binary; the MCP
  // server config sets it again where it is needed.
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

// ---------------------------------------------------------------------------
// Detection: installed, version and login of each agent
// ---------------------------------------------------------------------------

function run(command, args) {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ stdout, stderr, ...result });
    };
    let child;
    try {
      child = spawnCommand(command, args, { cwd: WORK_DIR, env: agentEnv(), stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      finish({ code: null, error });
      return;
    }
    timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish({ code: null, timedOut: true });
    }, DETECT_TIMEOUT_MS);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => finish({ code: null, error }));
    child.on("close", (code) => finish({ code }));
  });
}

async function loggedIn(agent) {
  if (agent.command === "claude") {
    const result = await run("claude", ["auth", "status"]);
    try {
      const status = JSON.parse(result.stdout);
      if (typeof status?.loggedIn === "boolean") return status.loggedIn;
    } catch {
      // Older versions have no `auth status`; the login is then unknown.
    }
    return /not logged in/i.test(result.stdout + result.stderr) ? false : null;
  }
  const result = await run("codex", ["login", "status"]);
  if (result.code === 0) return true;
  return /not logged in/i.test(result.stdout + result.stderr) ? false : null;
}

// The models the agent can be set to; an empty list leaves only its default.
async function listModels(agent) {
  if (agent.command === "claude") return CLAUDE_MODELS;
  return parseCodexModels((await run("codex", ["debug", "models"])).stdout);
}

async function detect(agent) {
  const base = { id: agent.id, name: agent.name };
  const version = await run(agent.command, ["--version"]);
  if (version.error?.code === "ENOENT") {
    return { ...base, installed: false, version: null, loggedIn: null, hint: agent.installHint, models: [] };
  }
  const [login, models] = await Promise.all([loggedIn(agent), listModels(agent)]);
  return {
    ...base,
    installed: true,
    version: /\d+\.\d+\.\d+[\w.-]*/.exec(version.stdout)?.[0] ?? null,
    loggedIn: login,
    hint: login === false ? agent.loginHint : null,
    models,
  };
}

let detection = { at: 0, promise: null };

export function detectAgents(refresh = false) {
  if (refresh || !detection.promise || Date.now() - detection.at > DETECT_TTL_MS) {
    detection = { at: Date.now(), promise: Promise.all(Object.values(AGENTS).map(detect)) };
  }
  return detection.promise;
}

const usable = (info) => info.installed && info.loggedIn !== false;

// ---------------------------------------------------------------------------
// Settings: which agent is active, and the model of each agent
// ---------------------------------------------------------------------------

// `active` is `undefined` while the user hasn't chosen and `null` when they
// turned AI off. `models` holds the model picked per agent; an agent without
// one runs on its own default.
async function readSettings() {
  try {
    const value = JSON.parse(await readFile(SETTINGS_FILE, "utf8"));
    const active = value?.active === null ? null : isAgentId(value?.active) ? value.active : undefined;
    const models = Object.fromEntries(Object.entries(value?.models ?? {}).filter(([agent, model]) => isAgentId(agent) && isModelId(model)));
    return { active, models };
  } catch {
    return { active: undefined, models: {} };
  }
}

let settingsQueue = Promise.resolve();

// Changes the settings one at a time, so two changes can't undo each other.
function updateSettings(change) {
  const next = settingsQueue.then(async () => {
    const settings = await readSettings();
    change(settings);
    await mkdir(DATA_DIR, { recursive: true });
    const temporary = join(DATA_DIR, `agent-settings.${randomUUID()}.tmp`);
    await writeFile(temporary, JSON.stringify(settings));
    await rename(temporary, SETTINGS_FILE);
  });
  settingsQueue = next.catch(() => undefined);
  return next;
}

// The agent used for new chats and one-shot answers. Until the user chooses,
// the first ready agent in AGENTS order (Claude Code · CLI, Claude Code, Codex).
export async function activeAgent() {
  const { active } = await readSettings();
  if (active !== undefined) return active;
  const agents = await detectAgents();
  return (agents.find(usable) ?? agents.find((info) => info.installed))?.id ?? null;
}

// The model an agent runs on, or null for its own default. AI_BRIDGE_MODEL is
// a developer's default for Claude Code when no model is picked.
export async function agentModel(agent) {
  const { models } = await readSettings();
  return models[agent] ?? (AGENTS[agent]?.command === "claude" ? process.env.AI_BRIDGE_MODEL || null : null);
}

export async function getAgentState({ refresh = false } = {}) {
  const [agents, { models }] = await Promise.all([detectAgents(refresh), readSettings()]);
  return {
    active: await activeAgent(),
    agents: agents.map((info) => ({ ...info, model: models[info.id] ?? null })),
  };
}

export async function setActiveAgent(active) {
  if (active !== null) {
    if (!isAgentId(active)) throw new AgentError("Unknown AI agent.", "AGENT_UNKNOWN");
    const info = (await detectAgents(true)).find((item) => item.id === active);
    if (!info.installed) throw new AgentError(`${info.name} isn't installed on this computer. ${info.hint}`, "AGENT_NOT_INSTALLED");
    if (info.loggedIn === false) throw new AgentError(`${info.name} isn't logged in. ${info.hint}`, "AGENT_NOT_LOGGED_IN");
  }
  await updateSettings((settings) => {
    settings.active = active;
  });
  return getAgentState();
}

// Picks one of the agent's models, or its own default with null. Takes effect
// from the next message, also in a chat that is already going.
export async function setAgentModel(agent, model) {
  if (!isAgentId(agent)) throw new AgentError("Unknown AI agent.", "AGENT_UNKNOWN");
  if (model !== null) {
    const info = (await detectAgents()).find((item) => item.id === agent);
    if (!info.models.some((item) => item.id === model)) throw new AgentError(`${info.name} has no model "${model}".`, "MODEL_UNKNOWN");
  }
  await updateSettings((settings) => {
    if (model === null) delete settings.models[agent];
    else settings.models[agent] = model;
  });
  return getAgentState();
}

// ---------------------------------------------------------------------------
// Codex: locked down to the tools we give it
// ---------------------------------------------------------------------------

// Codex features with their own tools, all off. Set through -c rather than
// --disable, so a Codex version without one of them ignores it instead of
// refusing to start.
const CODEX_FEATURES_OFF = ["shell_tool", "unified_exec", "apps", "plugins", "browser_use", "computer_use", "image_generation", "in_app_browser"];

/**
 * @param {{ instructions: string, mcpServer?: { command: string, args: string[], env?: Record<string, string> }, model?: string | null }} options
 */
export function codexArgs({ instructions, mcpServer, model }) {
  const args = [
    "--json",
    "--skip-git-repo-check",
    // The user's own config.toml may add MCP servers and tools; the login is
    // still read from CODEX_HOME.
    "--ignore-user-config",
    ...CODEX_FEATURES_OFF.flatMap((feature) => ["-c", `features.${feature}=false`]),
    "-c", 'web_search="disabled"',
    "-c", 'sandbox_mode="read-only"',
    "-c", 'approval_policy="never"',
    "-c", `developer_instructions=${JSON.stringify(instructions)}`,
  ];
  if (model) args.push("--model", model);
  if (mcpServer) {
    // Values are TOML; JSON strings and arrays are valid TOML.
    const key = "mcp_servers.deck_builder";
    args.push(
      "-c", `${key}.command=${JSON.stringify(mcpServer.command)}`,
      "-c", `${key}.args=${JSON.stringify(mcpServer.args)}`,
      ...Object.entries(mcpServer.env ?? {}).flatMap(([name, value]) => ["-c", `${key}.env.${name}=${JSON.stringify(value)}`]),
      "-c", `${key}.required=true`,
      // Deck tools run without asking; nothing else is available.
      "-c", `${key}.default_tools_approval_mode="approve"`,
    );
  }
  return args;
}

// ---------------------------------------------------------------------------
// One-shot answers (slide chat, document import)
// ---------------------------------------------------------------------------

function notInstalled(agent) {
  return new AgentError(`${agent.name} isn't installed on this computer. ${agent.installHint}`, "AGENT_NOT_INSTALLED");
}

function runClaudeOnce(systemPrompt, prompt, timeoutMs, model) {
  const args = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--system-prompt", systemPrompt];
  if (model) args.push("--model", model);

  return new Promise((resolvePromise, reject) => {
    const child = spawnCommand("claude", args, { cwd: WORK_DIR, env: agentEnv(), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Claude Code took too long to answer."));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error.code === "ENOENT" ? notInstalled(AGENTS.claude) : error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Claude Code exited with code ${code}: ${(stderr || stdout).trim().slice(0, 500)}`));
        return;
      }
      try {
        const envelope = JSON.parse(stdout);
        if (envelope.is_error) throw new Error(envelope.result || "Claude Code returned an error.");
        resolvePromise(String(envelope.result ?? ""));
      } catch (error) {
        reject(error);
      }
    });

    child.stdin.end(prompt);
  });
}

function runCodexOnce(systemPrompt, prompt, timeoutMs, model) {
  const args = ["exec", "--ephemeral", ...codexArgs({ instructions: systemPrompt, model }), "-"];

  return new Promise((resolvePromise, reject) => {
    const child = spawnCommand("codex", args, { cwd: WORK_DIR, env: agentEnv(), stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    let answer = "";
    let failure = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Codex took too long to answer."));
    }, timeoutMs);

    createInterface({ input: child.stdout }).on("line", (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (event.type === "item.completed" && event.item?.type === "agent_message") answer = String(event.item.text ?? "");
      else if (event.type === "turn.failed") failure = String(event.error?.message || "Codex returned an error.");
      else if (event.type === "error" && event.message) failure ||= String(event.message);
    });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error.code === "ENOENT" ? notInstalled(AGENTS.codex) : error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && answer) resolvePromise(answer);
      else reject(new Error(`Codex ${code === 0 ? "returned no answer" : `exited with code ${code}`}: ${(failure || stderr).trim().slice(0, 500) || "no output"}`));
    });

    child.stdin.end(prompt);
  });
}

// Runs one prompt on the active agent without tools and returns its answer.
export async function runAgentOnce(systemPrompt, prompt, timeoutMs = ONE_SHOT_TIMEOUT_MS) {
  const agent = await activeAgent();
  if (!agent) throw new AgentError(NO_AGENT_MESSAGE, "NO_AGENT");
  const model = await agentModel(agent);
  return agent === "codex" ? runCodexOnce(systemPrompt, prompt, timeoutMs, model) : runClaudeOnce(systemPrompt, prompt, timeoutMs, model);
}
