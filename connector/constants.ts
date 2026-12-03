// Shared by the web connector (this folder) and the online editor that talks
// to it (lib/ai/connector.ts). No Node or browser imports.

// Loopback ports, next to the desktop app's 4790, 8790 and 8787, so both can
// run at the same time.
export const CONNECTOR_PORTS = {
  // The AI bridge: the online editor's way in, for paired browsers only.
  bridge: 8795,
  // The deck service: decks made with AI, kept on this computer.
  deckService: 8796,
  // A local copy of the web app that slide pictures are taken from.
  renderSite: 8797,
} as const;

export const CONNECTOR_URL = `http://127.0.0.1:${CONNECTOR_PORTS.bridge}`;

// The online editor: the only site the connector serves, and where it gets
// its updates from.
export const CONNECTOR_WEB_ORIGIN = "https://deck-builder.xfrz-ai.workers.dev";

// Where the online editor serves the install scripts, the launcher and the
// connector bundles (scripts/build-connector.ts).
export const CONNECTOR_PATH = "/connector";

// What the bridge offers the editor (the /connector routes and pairing).
// Raise it when the editor starts to need something new from the bridge.
export const CONNECTOR_API = 1;

// The contract between the launcher and the bundles it runs (files and env).
// A bundle needing a newer launcher waits until the user runs the install
// command again.
export const CONNECTOR_BUNDLE_API = 1;

// The launcher, which only the install command updates.
export const LAUNCHER_VERSION = 1;

// Exit code of the bridge and the service: restart, after looking for an update.
export const RESTART_EXIT_CODE = 75;

// The command that installs the connector and pairs the browser showing `code`.
export function installCommand(os: "mac" | "windows", code: string, origin: string = CONNECTOR_WEB_ORIGIN) {
  // A local editor (testing the connector) has to tell the installer where it is.
  const dev = origin !== CONNECTOR_WEB_ORIGIN;
  if (os === "windows") {
    return `${dev ? `$env:WKND_CONNECTOR_DEV='1'; $env:WKND_CONNECTOR_ORIGIN='${origin}'; ` : ""}$env:WKND_CODE='${code}'; irm ${origin}${CONNECTOR_PATH}/install.ps1 | iex`;
  }
  return `curl -fsSL ${origin}${CONNECTOR_PATH}/install.sh | ${dev ? `WKND_CONNECTOR_DEV=1 WKND_CONNECTOR_ORIGIN=${origin} ` : ""}bash -s -- ${code}`;
}
