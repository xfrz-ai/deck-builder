// Pairing for the web connector (connector/): which browsers of the online
// editor may use this computer's AI bridge and deck service.
//
// The editor shows a one-time code inside the command the user runs in a
// terminal. The command hands the code to the bridge (POST /connector/codes,
// only possible from this computer), and the editor trades it for a token
// (POST /connector/pair). Running the command is the user's consent.
//
// Tokens are stored as SHA-256 hashes, each tied to the origin that paired,
// so they survive restarts and a copied token can't be used by another site.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const PAIRING_CODE = /^[A-Z0-9]{6,12}$/;
const CODE_TTL_MS = 15 * 60_000;
const MAX_CODES = 10;
const MAX_TOKENS = 50;
const TOKEN = /^[a-f0-9]{64}$/;

const digest = (value) => createHash("sha256").update(value).digest("hex");

function sameText(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function normalizeCode(value) {
  const code = String(value ?? "").trim().toUpperCase();
  return PAIRING_CODE.test(code) ? code : null;
}

const isRecord = (item) => item !== null && typeof item === "object";
const isStoredToken = (item) => isRecord(item) && typeof item.hash === "string" && TOKEN.test(item.hash) && typeof item.origin === "string";

/**
 * @param {{ file: string, now?: () => number }} options
 */
export function createPairing({ file, now = Date.now }) {
  /** @type {Map<string, number>} code → expiry time */
  const codes = new Map();
  /** @type {{ hash: string, origin: string, createdAt: string }[] | null} */
  let tokens = null;
  let writes = Promise.resolve();

  async function load() {
    if (tokens) return tokens;
    try {
      const value = JSON.parse(await readFile(file, "utf8"));
      tokens = Array.isArray(value?.tokens) ? value.tokens.filter(isStoredToken) : [];
    } catch {
      tokens = [];
    }
    return tokens;
  }

  function save() {
    const snapshot = JSON.stringify({ tokens });
    const next = writes.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temporary = join(dirname(file), `.web-tokens.${randomUUID()}.tmp`);
      await writeFile(temporary, snapshot, { mode: 0o600 });
      await rename(temporary, file);
    });
    writes = next.catch(() => undefined);
    return next;
  }

  function dropExpired() {
    const time = now();
    for (const [code, expires] of codes) if (expires <= time) codes.delete(code);
  }

  return {
    // A code from the terminal, valid for 15 minutes and for one browser.
    addCode(value) {
      const code = normalizeCode(value);
      if (!code) return false;
      dropExpired();
      codes.delete(code);
      while (codes.size >= MAX_CODES) codes.delete(codes.keys().next().value);
      codes.set(code, now() + CODE_TTL_MS);
      return true;
    },

    // The token for a browser that shows a waiting code, or null.
    async pair(value, origin) {
      const code = normalizeCode(value);
      if (!code) return null;
      dropExpired();
      const match = [...codes.keys()].find((waiting) => sameText(waiting, code));
      if (!match) return null;
      codes.delete(match);
      const token = randomBytes(32).toString("hex");
      const list = await load();
      list.push({ hash: digest(token), origin, createdAt: new Date(now()).toISOString() });
      tokens = list.slice(-MAX_TOKENS);
      await save();
      return token;
    },

    async verify(token, origin) {
      if (typeof token !== "string" || !TOKEN.test(token) || !origin) return false;
      const hash = digest(token);
      return (await load()).some((item) => item.origin === origin && sameText(item.hash, hash));
    },

    async revoke(token) {
      if (typeof token !== "string" || !TOKEN.test(token)) return;
      const hash = digest(token);
      tokens = (await load()).filter((item) => !sameText(item.hash, hash));
      await save();
    },

    // Forgets every paired browser.
    async reset() {
      tokens = [];
      await save();
    },
  };
}

// "Bearer <token>" → "<token>"
export function bearerToken(request) {
  const header = request.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}
