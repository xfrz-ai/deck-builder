"use client";

// Setting up AI in the online editor: Create with AI and Ask AI run the user's
// own Claude Code or Codex through the WKND Deck connector on their computer
// (lib/ai/connector.ts). useConnectorGate() checks for it before an AI panel
// opens, and otherwise shows the command that installs it and pairs this
// browser, then waits until the connector answers.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getDeckAgentStatus } from "@/lib/ai/deck-agent-client";
import {
  AI_CONNECTOR_MODE,
  checkConnector,
  computerOs,
  connectorCommand,
  connectorToken,
  isSafari,
  needsReinstall,
  pairConnector,
  pairingCode,
  probeConnector,
} from "@/lib/ai/connector";
import { rememberConnection } from "@/lib/local-deck/client";

type DialogMode = "setup" | "reinstall" | "updating";

const HINT_AFTER_MS = 30_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Lists the decks the AI made on this computer in the Library.
export async function connectLibrary() {
  if (!AI_CONNECTOR_MODE || !connectorToken()) return;
  const status = await getDeckAgentStatus().catch(() => null);
  if (status?.connection) rememberConnection(status.connection.url, status.connection.token);
}

// gate(open): runs `open` once the AI can be used, after setting it up when
// needed. `checking` is true while the connector is being looked for.
export function useConnectorGate() {
  const [dialog, setDialog] = useState<{ mode: DialogMode; then: () => void } | null>(null);
  const [checking, setChecking] = useState(false);

  const gate = useCallback(async (then: () => void) => {
    if (!AI_CONNECTOR_MODE) {
      then();
      return;
    }
    if (isSafari()) {
      setDialog({ mode: "setup", then });
      return;
    }
    setChecking(true);
    try {
      const status = await checkConnector(() => setDialog({ mode: "updating", then }));
      if (status === "ready") {
        setDialog(null);
        void connectLibrary();
        then();
      } else {
        setDialog({ mode: status, then });
      }
    } finally {
      setChecking(false);
    }
  }, []);

  const element = dialog ? (
    <ConnectorDialog
      mode={dialog.mode}
      onCancel={() => setDialog(null)}
      onConnected={() => {
        const next = dialog.then;
        setDialog(null);
        void connectLibrary();
        next();
      }}
    />
  ) : null;
  return { gate, checking, dialog: element };
}

function ConnectorDialog({ mode, onConnected, onCancel }: { mode: DialogMode; onConnected: () => void; onCancel: () => void }) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [safari] = useState(() => isSafari());
  const [platform] = useState(() => computerOs());
  const [os, setOs] = useState<"mac" | "windows">(() => (platform === "windows" ? "windows" : "mac"));
  const [code] = useState(() => pairingCode());
  const [phase, setPhase] = useState<"waiting" | "updating">(mode === "updating" ? "updating" : "waiting");
  const [reinstall, setReinstall] = useState(mode === "reinstall");
  const [showHint, setShowHint] = useState(false);
  const [copied, setCopied] = useState<"command" | "link" | null>(null);
  const command = connectorCommand(os, code);
  // The latest callback, so a re-render of the page doesn't restart the wait.
  const connected = useRef(onConnected);
  useEffect(() => {
    connected.current = onConnected;
  });

  useEffect(() => {
    cancelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  // Waits for the connector the command installs, then pairs this browser.
  useEffect(() => {
    if (safari || mode === "updating") return;
    let cancelled = false;
    const hint = setTimeout(() => setShowHint(true), HINT_AFTER_MS);
    (async () => {
      while (!cancelled) {
        // Long, because Chrome holds the request while it asks for permission.
        const info = await probeConnector(60_000);
        if (cancelled) return;
        if (info) {
          setReinstall(needsReinstall(info));
          if (!needsReinstall(info) && ((info.paired && connectorToken()) || (await pairConnector(code)))) {
            if (cancelled) return;
            const status = await checkConnector(() => setPhase("updating"));
            if (cancelled) return;
            if (status === "ready") {
              connected.current();
              return;
            }
          }
        }
        await sleep(1500);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(hint);
    };
  }, [code, mode, safari]);

  async function copy(text: string, what: "command" | "link") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard blocked: the text can still be selected by hand.
    }
  }

  let title: string;
  let body: ReactNode;
  if (safari) {
    title = "Use Google Chrome for AI";
    body = (
      <>
        <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground" id={descriptionId}>
          Safari doesn&apos;t let websites connect to apps on your computer, so Create with AI and Ask AI need Google Chrome. Everything else works in Safari.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onCancel} ref={cancelRef} variant="outline">Close</Button>
          <Button onClick={() => void copy(window.location.href, "link")}>
            {copied === "link" ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copied === "link" ? "Copied" : "Copy link for Chrome"}
          </Button>
        </div>
      </>
    );
  } else if (phase === "updating") {
    title = "Updating WKND Deck";
    body = (
      <>
        <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground" id={descriptionId}>
          WKND Deck on this computer is getting the latest version. This takes a few seconds.
        </p>
        <Status>Updating…</Status>
        <div className="mt-5 flex justify-end">
          <Button onClick={onCancel} ref={cancelRef} variant="outline">Cancel</Button>
        </div>
      </>
    );
  } else {
    title = reinstall ? "Update WKND Deck on this computer" : "Set up AI on this computer";
    body = (
      <>
        <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground" id={descriptionId}>
          {reinstall
            ? "This version of the editor needs a newer WKND Deck. Run the command again to update it."
            : "Create with AI uses the Claude Code or Codex on your computer. Run this command once to connect this browser to it."}
        </p>
        {platform === "other" ? (
          <p className="mt-3 rounded-xl bg-surface-02 px-3 py-2.5 text-[13px] leading-5 text-primary">
            WKND Deck connects to the AI on a Mac or Windows computer. Open this page there.
          </p>
        ) : null}
        <div aria-label="Computer" className="mt-4 inline-flex gap-1 rounded-xl bg-surface-02 p-1" role="group">
          {(["mac", "windows"] as const).map((value) => (
            <button
              aria-pressed={os === value}
              className={`cursor-pointer rounded-lg px-3 py-1 text-[12px] font-semibold ${os === value ? "bg-surface-01 text-primary shadow-sm" : "text-muted-foreground"}`}
              key={value}
              onClick={() => setOs(value)}
              type="button"
            >
              {value === "mac" ? "Mac" : "Windows"}
            </button>
          ))}
        </div>
        <ol className="mt-3 flex list-decimal flex-col gap-2.5 pl-5 text-[13px] leading-5 text-primary">
          <li>
            Copy this command
            <div className="mt-1.5 flex items-stretch gap-2">
              <code className="editor-scrollbar min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl bg-[#1E1E1E] px-3 py-2.5 font-mono text-[12px] text-[#F2F2F2]" data-testid="connector-command">
                {command}
              </code>
              <Button onClick={() => void copy(command, "command")} size="sm" variant="outline">
                {copied === "command" ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
                {copied === "command" ? "Copied" : "Copy"}
              </Button>
            </div>
          </li>
          <li>
            {os === "mac"
              ? <>Open <b>Terminal</b> (press ⌘ Space and type Terminal), paste the command and press Return.</>
              : <>Open <b>PowerShell</b> (press Start and type PowerShell), paste the command and press Enter.</>}
          </li>
          <li>If the browser asks to access other apps on this device, click <b>Allow</b>.</li>
        </ol>
        <Status>Waiting for this computer…</Status>
        {showHint ? (
          <p className="mt-2 text-[12px] leading-5 text-muted-foreground">
            Nothing yet? Look for an error in the terminal window. If it says WKND Deck is ready but this page keeps waiting, this browser is blocking the connection: use Google Chrome.
          </p>
        ) : null}
        <p className="mt-3 text-[12px] leading-5 text-muted-foreground">
          You need Claude Code or Codex, installed and logged in. Decks made with AI are saved on this computer.
        </p>
        <div className="mt-5 flex justify-end">
          <Button onClick={onCancel} ref={cancelRef} variant="outline">Cancel</Button>
        </div>
      </>
    );
  }

  // On document.body, so the editor's panels don't stack above it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" data-testid="connector-dialog">
      <div aria-hidden="true" className="absolute inset-0 bg-[#121212]/20 backdrop-blur-[2px]" onMouseDown={onCancel} />
      <div
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className="relative w-full max-w-[520px] rounded-[1.25rem] border border-stroke-01 bg-surface-01 p-5 shadow-popover"
        role="dialog"
      >
        <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-primary" id={titleId}>{title}</h2>
        {body}
      </div>
    </div>,
    document.body,
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface-02 px-3 py-2.5 text-[13px] text-primary" role="status">
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" strokeWidth={1.9} />
      {children}
    </p>
  );
}
