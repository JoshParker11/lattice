#!/bin/bash
# Konda launcher for macOS. Double-click this file in Finder (keep the Terminal window open while studying).
cd "$(dirname "$0")" || exit 1

pause_and_exit() {
  echo
  read -r -p "Press Return to close this window." _
  exit "${1:-1}"
}

# Prefer a native Node 20+ already on this Mac (e.g. from nodejs.org or Homebrew);
# otherwise use the bundled one (Intel build; runs on Apple Silicon through Rosetta 2).
NODE=""
for cand in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -n "$cand" ] && [ -x "$cand" ]; then
    major="$("$cand" -p 'process.versions.node.split(".")[0]' 2>/dev/null)"
    if [ -n "$major" ] && [ "$major" -ge 20 ] 2>/dev/null; then NODE="$cand"; break; fi
  fi
done

if [ -z "$NODE" ]; then
  NODE="./runtime/node"
  if [ ! -f "$NODE" ]; then
    echo "The bundled runtime (runtime/node) is missing. Re-extract the whole ZIP, or install Node from nodejs.org."
    pause_and_exit 1
  fi
  chmod +x "$NODE" 2>/dev/null
  # Files from a downloaded ZIP are quarantined; the runtime is signed by the Node.js Foundation, so clearing it is safe.
  xattr -d com.apple.quarantine "$NODE" 2>/dev/null
  if [ "$(uname -m)" = "arm64" ] && ! arch -x86_64 /usr/bin/true 2>/dev/null; then
    echo "This Mac has Apple Silicon and the bundled runtime needs Rosetta 2, which isn't installed yet."
    echo "Install it by running this in Terminal (takes a minute):"
    echo
    echo "    softwareupdate --install-rosetta --agree-to-license"
    echo
    echo "Or install Node from https://nodejs.org (it runs natively), then double-click start.command again."
    pause_and_exit 1
  fi
fi

echo "Using Node $("$NODE" --version) at $NODE"
"$NODE" serve.mjs 5183 --open
status=$?
if [ $status -ne 0 ]; then
  echo
  echo "Konda stopped (exit $status). If it says the address is in use, another Konda is already running on port 5183: close that window first."
  pause_and_exit $status
fi
