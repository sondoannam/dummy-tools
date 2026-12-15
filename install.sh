#!/bin/sh
# Installs the standalone `dummie` binary (no Node.js needed).
#
#   curl -fsSL https://raw.githubusercontent.com/sondoannam/dummy-tools/main/install.sh | sh
#
# Environment:
#   DUMMIE_VERSION      release to install, e.g. 2.0.0 (default: the newest)
#   DUMMIE_INSTALL_DIR  where to put the binary (default: ~/.local/bin)
#   DUMMIE_RELEASE_URL  base URL or local folder holding the release files (for tests and mirrors)
set -eu

REPO="sondoannam/dummy-tools"
INSTALL_DIR="${DUMMIE_INSTALL_DIR:-$HOME/.local/bin}"

fail() {
  echo "dummie install: $*" >&2
  exit 1
}

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=darwin ;;
  MINGW* | MSYS* | CYGWIN*) fail "on Windows, use install.ps1 (see the README)" ;;
  *) fail "no binary for $(uname -s); install with npm instead: npm install -g dummie-tools" ;;
esac

case "$(uname -m)" in
  x86_64 | amd64) arch=x64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) fail "no binary for $(uname -m); install with npm instead: npm install -g dummie-tools" ;;
esac

# An x64 shell under Rosetta still runs on Apple Silicon: take the native build.
if [ "$os" = darwin ] && [ "$arch" = x64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then
  arch=arm64
fi

if [ "$os" = linux ] && { [ -f /etc/alpine-release ] || ldd --version 2>&1 | grep -qi musl; }; then
  fail "musl Linux (e.g. Alpine) is not supported by the binary yet; use: npm install -g dummie-tools"
fi

# The newest CLI release. The desktop app has releases of its own (desktop-v*), so
# take the newest v* tag rather than trust GitHub's "latest". Prints nothing when
# GitHub cannot be asked (offline, rate limited); the caller then uses "latest".
newest_tag() {
  api="https://api.github.com/repos/$REPO/releases?per_page=30"
  if command -v curl >/dev/null 2>&1; then
    json="$(curl -fsSL "$api" 2>/dev/null)" || return 0
  elif command -v wget >/dev/null 2>&1; then
    json="$(wget -qO- "$api" 2>/dev/null)" || return 0
  else
    return 0
  fi
  printf '%s\n' "$json" | sed -n 's/^ *"tag_name": *"\(v[0-9][^"]*\)".*/\1/p' | head -n 1
}

asset="dummie-$os-$arch.tar.gz"
if [ -n "${DUMMIE_RELEASE_URL:-}" ]; then
  base="$DUMMIE_RELEASE_URL"
elif [ -n "${DUMMIE_VERSION:-}" ]; then
  base="https://github.com/$REPO/releases/download/v${DUMMIE_VERSION#v}"
else
  tag="$(newest_tag)"
  if [ -n "$tag" ]; then
    base="https://github.com/$REPO/releases/download/$tag"
  else
    base="https://github.com/$REPO/releases/latest/download"
  fi
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT INT TERM

fetch() {
  if [ -d "$base" ]; then
    cp "$base/$1" "$tmp/$1" || fail "could not find $1 in $base"
  elif command -v curl >/dev/null 2>&1; then
    curl -fsSL "$base/$1" -o "$tmp/$1" || fail "could not download $base/$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$tmp/$1" "$base/$1" || fail "could not download $base/$1"
  else
    fail "needs curl or wget"
  fi
}

echo "Downloading $asset"
fetch "$asset"
fetch SHA256SUMS

expected="$(awk -v f="$asset" '$2 == f || $2 == "*"f { print $1 }' "$tmp/SHA256SUMS")"
[ -n "$expected" ] || fail "$asset is not listed in SHA256SUMS"
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$tmp/$asset" | awk '{ print $1 }')"
elif command -v shasum >/dev/null 2>&1; then
  actual="$(shasum -a 256 "$tmp/$asset" | awk '{ print $1 }')"
else
  fail "needs sha256sum or shasum to check the download"
fi
[ "$expected" = "$actual" ] || fail "checksum mismatch for $asset (expected $expected, got $actual)"

tar -xzf "$tmp/$asset" -C "$tmp"
mkdir -p "$INSTALL_DIR"
# Move into place so a running copy is replaced cleanly.
mv -f "$tmp/dummie" "$INSTALL_DIR/dummie"
chmod 755 "$INSTALL_DIR/dummie"

echo "Installed dummie $("$INSTALL_DIR/dummie" --version 2>/dev/null || true) to $INSTALL_DIR/dummie"
case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) echo "Add $INSTALL_DIR to your PATH to run \`dummie\` from anywhere." ;;
esac
