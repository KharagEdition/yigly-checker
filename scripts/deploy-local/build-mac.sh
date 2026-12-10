#!/usr/bin/env bash
# Build Yigly Desktop for macOS on a Mac: one universal (Apple silicon + Intel) .app inside a .dmg.
# Optional: sign it with a Developer ID, notarize it with Apple and staple the ticket.
# Plan: docs/design/MAC-PARITY.md (D2, rows "Installer", "Universal binary", "Code signing").
# How to set up the Mac, sign, notarize, install and test: docs/desktop/MAC-BUILD.md
#
#   scripts/deploy-local/build-mac.sh                         # unsigned (ad-hoc) test build of this checkout
#   APPLE_SIGNING_IDENTITY="Developer ID Application: <Name> (<TEAMID>)" \
#     scripts/deploy-local/build-mac.sh                       # signed, hardened runtime, not notarized
#   APPLE_SIGNING_IDENTITY=... scripts/deploy-local/build-mac.sh --notarize
#                                                             # signed + notarized + stapled (origin/main only)
#   --internal      with --notarize: allow a commit that is not on origin/main (team testing only; the
#                   file name says "internal"; never publish it)
#   --skip-tests    skip `npm test` and `cargo test` (they run by default, on this Mac, before the build)
#
# Secrets never live in the repo, in this script, in chat or in an .env file. Notarization credentials
# come from a notarytool keychain profile (default name yigly-notary, override with
# YIGLY_NOTARY_PROFILE) or from App Store Connect API key variables already in the environment
# (APPLE_API_KEY_PATH, APPLE_API_KEY, APPLE_API_ISSUER). Nothing secret is printed.
# Optional pin: YIGLY_APPLE_TEAM_ID=<TEAMID> makes the build fail if it is signed by another team
# (Accessibility permission is tied to the signature: a new Team ID makes every user grant it again).
#
# Works with the bash 3.2 that ships with macOS.
set -euo pipefail

NOTARIZE=0
INTERNAL=0
RUN_TESTS=1
for arg in "$@"; do
  case "$arg" in
    --notarize) NOTARIZE=1 ;;
    --internal) INTERNAL=1 ;;
    --skip-tests) RUN_TESTS=0 ;;
    -h | --help)
      sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (see --help)" >&2
      exit 2
      ;;
  esac
done

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
fail() {
  printf '\nERROR: %s\n' "$*" >&2
  exit 1
}

# ---- Where we are -----------------------------------------------------------------------------
[ "$(uname -s)" = "Darwin" ] || fail "This builds the macOS app and must run on a Mac (Windows: npx tauri build --ci in Desktop/)."
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel 2>/dev/null)" || fail "Run this from inside the yigly-checker repository."
DESKTOP="$ROOT/Desktop"
TAURI="$DESKTOP/src-tauri"
TARGET=universal-apple-darwin
SHA="$(git -C "$ROOT" rev-parse HEAD)"
SHORT="${SHA:0:8}"
VERSION="$(sed -n 's/^[[:space:]]*"version":[[:space:]]*"\([^"]*\)".*/\1/p' "$TAURI/tauri.conf.json" | head -n 1)"
[ -n "$VERSION" ] || fail "Cannot read the version from Desktop/src-tauri/tauri.conf.json."

# ---- Tools ------------------------------------------------------------------------------------
step "Checking tools"
xcode-select -p >/dev/null 2>&1 || fail "Xcode command-line tools are missing. Run: xcode-select --install (or install Xcode from the App Store)."
for tool in clang codesign hdiutil lipo; do
  xcrun --find "$tool" >/dev/null 2>&1 || command -v "$tool" >/dev/null 2>&1 || fail "$tool not found (Xcode command-line tools)."
done
command -v node >/dev/null 2>&1 || fail "Node.js is missing (20 or newer): https://nodejs.org or brew install node."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js $NODE_MAJOR is too old; Yigly Desktop needs 20 or newer."
command -v rustup >/dev/null 2>&1 || fail "rustup is missing: https://rustup.rs"
for t in aarch64-apple-darwin x86_64-apple-darwin; do
  if ! rustup target list --installed | grep -qx "$t"; then
    say "Adding Rust target $t (needed for the universal binary)"
    rustup target add "$t"
  fi
done
say "Xcode tools: $(xcode-select -p) | node $(node -v) | $(rustc --version)"

# ---- Signing mode ------------------------------------------------------------------------------
IDENTITY="${APPLE_SIGNING_IDENTITY:-}"
if [ -z "$IDENTITY" ] || [ "$IDENTITY" = "-" ]; then
  [ "$NOTARIZE" = 0 ] || fail "--notarize needs APPLE_SIGNING_IDENTITY set to your \"Developer ID Application: … (TEAMID)\" certificate."
  IDENTITY="-"
  say "No APPLE_SIGNING_IDENTITY: ad-hoc signed test build (runs on this Mac; other Macs need the Gatekeeper steps below)."
else
  security find-identity -v -p codesigning | grep -qF "\"$IDENTITY\"" ||
    fail "The signing identity in APPLE_SIGNING_IDENTITY is not in this Mac's keychain (security find-identity -v -p codesigning lists them)."
  if [ "$NOTARIZE" = 1 ]; then
    case "$IDENTITY" in
      "Developer ID Application:"*) ;;
      *) fail "Notarization needs a \"Developer ID Application\" certificate (an \"Apple Development\" one can only sign test builds)." ;;
    esac
  fi
  say "Signing with the identity from APPLE_SIGNING_IDENTITY (hardened runtime)."
fi

# Notarization credentials: a keychain profile, or API key variables. Checked now, not after a 15-minute build.
NOTARY_ARGS=()
if [ "$NOTARIZE" = 1 ]; then
  xcrun --find notarytool >/dev/null 2>&1 || fail "notarytool not found: install Xcode 13 or newer."
  xcrun --find stapler >/dev/null 2>&1 || fail "stapler not found (Xcode command-line tools)."
  if [ -n "${APPLE_API_KEY_PATH:-}" ] && [ -n "${APPLE_API_KEY:-}" ] && [ -n "${APPLE_API_ISSUER:-}" ]; then
    [ -f "$APPLE_API_KEY_PATH" ] || fail "APPLE_API_KEY_PATH does not point to a file (the AuthKey_<id>.p8 from App Store Connect)."
    NOTARY_ARGS=(--key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER")
    say "Notarizing with the App Store Connect API key from the environment."
  else
    PROFILE="${YIGLY_NOTARY_PROFILE:-yigly-notary}"
    xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1 ||
      fail "No working notarytool keychain profile \"$PROFILE\". Create it once (docs/desktop/MAC-BUILD.md): xcrun notarytool store-credentials $PROFILE --key <AuthKey.p8> --key-id <id> --issuer <issuer>"
    NOTARY_ARGS=(--keychain-profile "$PROFILE")
    say "Notarizing with the keychain profile \"$PROFILE\"."
  fi
  # Only merged code ships (AGENTS.md); --internal is for the team's own test builds.
  git -C "$ROOT" fetch origin main --quiet || fail "Cannot fetch origin/main."
  if ! git -C "$ROOT" merge-base --is-ancestor "$SHA" origin/main; then
    [ "$INTERNAL" = 1 ] || fail "$SHORT is not on origin/main. A notarized DMG can be passed around like a release: merge first, or add --internal for a team test build."
    say "WARNING: $SHORT is not on origin/main: internal test build, never publish it."
  fi
  [ -z "$(git -C "$ROOT" status --porcelain)" ] || fail "Uncommitted changes: a notarized build must be exactly commit $SHORT. Commit or stash them first."
fi
# From here on the Apple credentials are only in NOTARY_ARGS: npm install scripts, the tests and tauri
# never see them (tauri would otherwise notarize on its own; this script notarizes the .dmg below).
unset APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_PATH

# ---- Install + tests ---------------------------------------------------------------------------
step "Installing dependencies (npm ci)"
(cd "$DESKTOP" && npm ci --no-audit --no-fund)

if [ "$RUN_TESTS" = 1 ]; then
  step "Testing (npm test, cargo test) on this Mac"
  (cd "$DESKTOP" && npm test)
  (cd "$TAURI" && cargo test)
fi

# ---- Build -------------------------------------------------------------------------------------
# tauri build runs `npm run build` first (beforeBuildCommand), builds both architectures, joins them
# with lipo, makes Yigly.app, signs it (hardened runtime) and wraps it in a .dmg. --ci: no prompts,
# no Finder window styling. Tauri gets no notarization variables (unset above): this script notarizes
# the finished .dmg itself (below), so the ticket covers what people download.
step "Building $VERSION ($SHORT) for $TARGET"
BUNDLE="$TAURI/target/$TARGET/release/bundle"
rm -rf "$BUNDLE" # an older .app or .dmg left here must never be picked up below
(
  cd "$DESKTOP"
  APPLE_SIGNING_IDENTITY="$IDENTITY" npx tauri build --ci --target "$TARGET" --bundles app,dmg
)

APP="$(find "$BUNDLE/macos" -maxdepth 1 -name '*.app' -print | head -n 1)"
DMG="$(find "$BUNDLE/dmg" -maxdepth 1 -name '*.dmg' -print | head -n 1)"
[ -n "$APP" ] && [ -d "$APP" ] || fail "No .app under $BUNDLE/macos."
[ -n "$DMG" ] && [ -f "$DMG" ] || fail "No .dmg under $BUNDLE/dmg."

# ---- Check what was built ----------------------------------------------------------------------
step "Checking the app"
EXE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Contents/Info.plist")"
ARCHS="$(lipo -archs "$APP/Contents/MacOS/$EXE")"
case "$ARCHS" in
  *arm64*x86_64* | *x86_64*arm64*) say "Universal binary: $ARCHS" ;;
  *) fail "Not universal: $EXE has only '$ARCHS'." ;;
esac
codesign --verify --deep --strict "$APP" || fail "codesign could not verify $APP."
SIGN_INFO="$(codesign -dv --verbose=2 "$APP" 2>&1)"
TEAM="$(printf '%s\n' "$SIGN_INFO" | sed -n 's/^TeamIdentifier=//p')"
if [ "$IDENTITY" != "-" ]; then
  printf '%s\n' "$SIGN_INFO" | grep -q 'flags=.*runtime' || fail "The app is signed without the hardened runtime (notarization would refuse it)."
  if [ -n "${YIGLY_APPLE_TEAM_ID:-}" ] && [ "$TEAM" != "$YIGLY_APPLE_TEAM_ID" ]; then
    fail "Signed by team '$TEAM', expected YIGLY_APPLE_TEAM_ID '$YIGLY_APPLE_TEAM_ID'. Use the same Team ID forever (users would have to grant Accessibility again)."
  fi
  say "Signed: team $TEAM, hardened runtime."
else
  say "Ad-hoc signed (no team)."
fi

# ---- Notarize + staple -------------------------------------------------------------------------
if [ "$NOTARIZE" = 1 ]; then
  codesign --verify --strict "$DMG" 2>/dev/null || codesign --force --sign "$IDENTITY" --timestamp "$DMG"
  step "Notarizing $(basename "$DMG") (usually 2-15 minutes)"
  xcrun notarytool submit "$DMG" "${NOTARY_ARGS[@]}" --wait --output-format plist >"$BUNDLE/notary-result.plist" ||
    fail "notarytool submit failed (see $BUNDLE/notary-result.plist; for details: xcrun notarytool log <id> with the same credentials)."
  STATUS="$(/usr/libexec/PlistBuddy -c 'Print :status' "$BUNDLE/notary-result.plist" 2>/dev/null || true)"
  [ "$STATUS" = "Accepted" ] || fail "Apple did not accept the DMG (status: ${STATUS:-unknown}). Run: xcrun notarytool log <id from $BUNDLE/notary-result.plist> with the same credentials."
  xcrun stapler staple "$DMG"
  xcrun stapler validate "$DMG"
  spctl --assess --type open --context context:primary-signature -v "$DMG" || fail "Gatekeeper rejects the notarized DMG."
  say "Notarized and stapled."
fi

# ---- Hand over ---------------------------------------------------------------------------------
KIND="unsigned"
[ "$IDENTITY" = "-" ] || KIND="signed"
[ "$NOTARIZE" = 0 ] || KIND="notarized"
[ "$INTERNAL" = 0 ] || KIND="$KIND-internal"
OUT="$HOME/Downloads/yigly-desktop-$VERSION-$SHORT"
mkdir -p "$OUT"
FINAL="$OUT/Yigly-$VERSION-universal-$KIND.dmg"
cp -f "$DMG" "$FINAL"
HASH="$(shasum -a 256 "$FINAL" | cut -d ' ' -f 1)"
printf '%s  %s\n' "$HASH" "$(basename "$FINAL")" >"$FINAL.sha256"

say ""
say "OK: Yigly Desktop $VERSION ($SHORT), universal ($ARCHS), $KIND."
say "DMG:     $FINAL"
say "SHA-256: $HASH"
say "Size:    $(du -h "$FINAL" | cut -f 1)"
case "$KIND" in
  notarized)
    say "Ready to hand out: Gatekeeper opens it without warnings." ;;
  notarized-internal)
    say "Internal test build: opens without warnings, but it is not merged code. Never publish it." ;;
  signed*)
    say "Signed but not notarized: on another Mac Gatekeeper blocks the first open."
    say "Testers: right-click Yigly.app > Open (macOS 13-14), or System Settings > Privacy & Security > Open Anyway (macOS 15)." ;;
  *)
    say "Ad-hoc signed: fine on this Mac. On another Mac (AirDrop, download) Gatekeeper blocks it:"
    say "  macOS 13-14: right-click Yigly.app > Open > Open."
    say "  macOS 15+:   open it once, then System Settings > Privacy & Security > Open Anyway."
    say "Every new ad-hoc build is a new signature: remove Yigly from System Settings > Privacy & Security >"
    say "Accessibility (−) and allow it again, or the old grant silently does not apply." ;;
esac
say "Install: open the DMG, drag Yigly to Applications, open it from Applications (not from the DMG)."
