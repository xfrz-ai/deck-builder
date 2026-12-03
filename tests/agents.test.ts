import assert from "node:assert/strict";
import { test } from "node:test";

import { codexArgs, isModelId, parseCodexModels } from "../scripts/agents.mjs";

test("parseCodexModels keeps the listed models in priority order", () => {
  const catalog = JSON.stringify({
    models: [
      { slug: "model-b", display_name: "Model B", visibility: "list", priority: 2 },
      { slug: "hidden", display_name: "Hidden", visibility: "hide", priority: 0 },
      { slug: "model-a", display_name: "Model A", visibility: "list", priority: 1 },
      { slug: "no-name", visibility: "list" },
      { slug: "bad slug", display_name: "Bad", visibility: "list", priority: 3 },
    ],
  });
  assert.deepEqual(parseCodexModels(catalog), [
    { id: "model-a", name: "Model A" },
    { id: "model-b", name: "Model B" },
    { id: "no-name", name: "no-name" },
  ]);
});

test("parseCodexModels returns no models for output it can't read", () => {
  assert.deepEqual(parseCodexModels(""), []);
  assert.deepEqual(parseCodexModels("error: unknown command"), []);
  assert.deepEqual(parseCodexModels(JSON.stringify({ models: "none" })), []);
});

test("isModelId accepts model names and refuses anything else on a command line", () => {
  for (const id of ["opus", "sonnet[1m]", "gpt-6.1-sol", "claude-opus-5-5"]) assert.equal(isModelId(id), true, id);
  for (const id of ["", "-p", "a b", "opus;rm", "x".repeat(101), null, 3]) assert.equal(isModelId(id), false, String(id));
});

test("codexArgs passes the model only when one is picked", () => {
  assert.equal(codexArgs({ instructions: "x" }).includes("--model"), false);
  const args = codexArgs({ instructions: "x", model: "gpt-6.1-sol" });
  assert.equal(args[args.indexOf("--model") + 1], "gpt-6.1-sol");
});
