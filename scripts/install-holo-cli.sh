#!/usr/bin/env bash
# install-holo-cli.sh — put this repository's `holo` operator CLI on PATH.
#
# Usage:
#   bash scripts/install-holo-cli.sh
#
# Links this repository's bin/holo into the first of $HOME/.local/bin or
# $HOME/bin that is on PATH. Prints the linked path on stdout. Refuses to
# replace a file or link that does not already resolve to this repository's
# bin/holo. Safe to run twice: a second run changes nothing and exits 0.
set -euo pipefail

SELF="$(readlink -f "${BASH_SOURCE[0]}")"
ROOT="$(cd "$(dirname "$SELF")/.." && pwd)"
WRAPPER="$ROOT/bin/holo"

if [[ ! -f "$WRAPPER" ]]; then
  echo "error: bin/holo missing at $WRAPPER" >&2
  exit 1
fi

if [[ -z "${HOME:-}" ]]; then
  echo "error: HOME is not set; cannot choose an install directory" >&2
  exit 1
fi

DEST=""
for dir in "$HOME/.local/bin" "$HOME/bin"; do
  case ":$PATH:" in
    *":$dir:"*)
      DEST="$dir/holo"
      break
      ;;
  esac
done

if [[ -z "$DEST" ]]; then
  echo "error: neither $HOME/.local/bin nor $HOME/bin is on PATH" >&2
  echo "hint: add one of those directories to PATH, then re-run this installer" >&2
  exit 1
fi

# An existing destination is acceptable only when it already resolves to this
# repository's bin/holo. Anything else is a foreign file or link: refuse it.
if [[ -e "$DEST" || -L "$DEST" ]]; then
  if [[ -L "$DEST" ]] && [[ "$(readlink -f "$DEST")" == "$WRAPPER" ]]; then
    printf '%s\n' "$DEST"
    exit 0
  fi
  echo "error: refusing to replace $DEST" >&2
  echo "error: it is a different file or a link that does not resolve to $WRAPPER" >&2
  echo "hint: remove it yourself, then re-run this installer" >&2
  exit 1
fi

mkdir -p "$(dirname "$DEST")"
ln -s "$WRAPPER" "$DEST"
printf '%s\n' "$DEST"
