#!/usr/bin/env bash
# Installs the WKND Deck connector on a Mac. It lets the online editor at
# https://deck-builder.xfrz-ai.workers.dev use the Claude Code or Codex that
# is installed and logged in on this computer.
#
#   curl -fsSL https://deck-builder.xfrz-ai.workers.dev/connector/install.sh | bash -s -- <CODE>
#   curl -fsSL https://deck-builder.xfrz-ai.workers.dev/connector/install.sh | bash -s -- uninstall
#
# It puts Node.js and the connector in ~/.wknd-deck/connector, starts the
# connector now and at every login, and pairs the browser that showed <CODE>.
# How it works: docs/web-connector.md in the project.

set -euo pipefail

ORIGIN="https://deck-builder.xfrz-ai.workers.dev"
# Only for testing against a local editor.
if [ "${WKND_CONNECTOR_DEV:-}" = "1" ] && [ -n "${WKND_CONNECTOR_ORIGIN:-}" ]; then
  ORIGIN="$WKND_CONNECTOR_ORIGIN"
fi
DIR="${WKND_CONNECTOR_HOME:-$HOME/.wknd-deck/connector}"
NODE_VERSION="v24.23.0"
ARG="${1:-}"

fail() {
  echo "WKND Deck: $*" >&2
  exit 1
}

NODE="$DIR/runtime/bin/node"

if [ "$ARG" = "uninstall" ]; then
  [ -x "$NODE" ] && [ -f "$DIR/launcher.cjs" ] || fail "WKND Deck is not installed on this Mac."
  exec "$NODE" "$DIR/launcher.cjs" uninstall
fi
[[ "$ARG" =~ ^[A-Za-z0-9]{6,12}$ ]] || fail "The pairing code is missing. Copy the command from the browser again."

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) PLATFORM="darwin-arm64"; NODE_SHA256="fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6" ;;
  Darwin-x86_64) PLATFORM="darwin-x64"; NODE_SHA256="fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666" ;;
  *) fail "This installer is for Mac. On Windows, use the PowerShell command shown in the browser." ;;
esac

mkdir -p "$DIR"

# Node.js for the connector only, so nothing else on the Mac changes.
if [ ! -x "$NODE" ] || [ "$("$NODE" --version 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  echo "Downloading Node.js $NODE_VERSION for WKND Deck…"
  TMP="$(mktemp -d)"
  ARCHIVE="node-$NODE_VERSION-$PLATFORM.tar.gz"
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/$ARCHIVE" -o "$TMP/$ARCHIVE"
  if ! echo "$NODE_SHA256  $TMP/$ARCHIVE" | shasum -a 256 -c - >/dev/null 2>&1; then
    rm -rf "$TMP"
    fail "The Node.js download is damaged. Run the command again."
  fi
  tar -xzf "$TMP/$ARCHIVE" -C "$TMP"
  rm -rf "$DIR/runtime"
  mv "$TMP/node-$NODE_VERSION-$PLATFORM" "$DIR/runtime"
  rm -rf "$TMP"
fi

curl -fsSL "$ORIGIN/connector/launcher.cjs" -o "$DIR/launcher.cjs.download"
mv "$DIR/launcher.cjs.download" "$DIR/launcher.cjs"

exec "$NODE" "$DIR/launcher.cjs" install "$ARG"
