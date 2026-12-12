#!/usr/bin/env bash
# Tests for .github/scripts/release-assets.sh. A fake `gh` records every call; nothing talks to GitHub.
# Run: bash .github/scripts/tests/release-assets.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../release-assets.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
SHA=1234567890abcdef1234567890abcdef12345678

mkdir -p "$WORK/bin"
# gh api repos/o/r/git/ref/tags/NAME --jq .object.sha → the sha in $CASE_DIR/tag (missing file: 404)
# gh release view TAG ...                              → succeeds when $CASE_DIR/release exists
# gh release create|upload|edit ...                    → logged to $CASE_DIR/calls.log (notes file copied)
cat > "$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
case "$1 $2" in
  "api "*) [ -f "$CASE_DIR/tag" ] && { cat "$CASE_DIR/tag"; exit 0; }; echo 'HTTP 404' >&2; exit 1 ;;
  "release view") [ -f "$CASE_DIR/release" ] && exit 0; exit 1 ;;
  "release "*)
    echo "$*" >> "$CASE_DIR/calls.log"
    prev=""; for a in "$@"; do [ "$prev" = --notes-file ] && cp "$a" "$CASE_DIR/notes.md"; prev=$a; done
    exit 0 ;;
esac
exit 3
GH
chmod +x "$WORK/bin/gh"

printf 'dmg bytes' > "$WORK/Yigly-1.3.0-universal.dmg"
printf 'zip bytes' > "$WORK/yigly-extension-1.5.0-chrome.zip"
DMG="$WORK/Yigly-1.3.0-universal.dmg"; ZIP="$WORK/yigly-extension-1.5.0-chrome.zip"
if command -v sha256sum >/dev/null; then DMG_SHA=$(sha256sum "$DMG" | cut -d' ' -f1); else DMG_SHA=$(shasum -a 256 "$DMG" | cut -d' ' -f1); fi

PASS=0 FAILN=0
case_dir() { CASE_DIR="$WORK/$1"; mkdir -p "$CASE_DIR"; : > "$CASE_DIR/calls.log"; rm -f "$CASE_DIR/notes.md"; }
run() { OUT=$(env PATH="$WORK/bin:$PATH" CASE_DIR="$CASE_DIR" GH_TOKEN=x REPO=o/r SHA=$SHA bash "$SCRIPT" "$@" 2>&1); CODE=$?; }
calls() { sed -E "s|$WORK/||g; s|--notes-file [^ ]+|--notes-file N|" "$CASE_DIR/calls.log"; }
expect() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"; else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; [ -n "${OUT:-}" ] && echo "$OUT" | sed 's/^/       | /'; fi; }

printf 'x' > "$DMG.sha256"
case_dir macdraft; echo "$SHA" > "$CASE_DIR/tag"; run mac 1.3.0 draft "$DMG" "$DMG.sha256"
expect "a Mac draft creates a draft release on the existing tag, not Latest" \
  "release create mac/v1.3.0 Yigly-1.3.0-universal.dmg Yigly-1.3.0-universal.dmg.sha256 -R o/r --verify-tag --title Yigly for Mac 1.3.0 --notes-file N --latest=false --draft" "$(calls)"
expect "  ...and its notes carry the DMG's SHA-256" "1" "$(grep -c "| \`Yigly-1.3.0-universal.dmg\` | \`$DMG_SHA\` |" "$CASE_DIR/notes.md")"

case_dir macpub; echo "$SHA" > "$CASE_DIR/tag"; run mac 1.3.0 publish "$DMG"
expect "a Mac publish creates a published release that becomes Latest" "release create mac/v1.3.0 Yigly-1.3.0-universal.dmg -R o/r --verify-tag --title Yigly for Mac 1.3.0 --notes-file N --latest" "$(calls)"

case_dir extdraft; echo "$SHA" > "$CASE_DIR/tag"; run extension 1.5.0 draft "$ZIP"
expect "an extension draft is a draft release, never Latest" "release create extension/v1.5.0 yigly-extension-1.5.0-chrome.zip -R o/r --verify-tag --title Yigly Checker extension 1.5.0 --notes-file N --latest=false --draft" "$(calls)"
expect "  ...and says the store upload is a draft" "1" "$(grep -c 'uploaded to the Chrome Web Store as a draft' "$CASE_DIR/notes.md")"

case_dir extsubmit; echo "$SHA" > "$CASE_DIR/tag"; run extension 1.5.0 publish "$ZIP"
expect "an extension submit publishes its release, still not Latest" "release create extension/v1.5.0 yigly-extension-1.5.0-chrome.zip -R o/r --verify-tag --title Yigly Checker extension 1.5.0 --notes-file N --latest=false" "$(calls)"
expect "  ...and says it went to review" "1" "$(grep -c 'submitted to the Chrome Web Store for review' "$CASE_DIR/notes.md")"

case_dir rerun; echo "$SHA" > "$CASE_DIR/tag"; : > "$CASE_DIR/release"; run mac 1.3.0 publish "$DMG"
expect "a re-run uploads again (--clobber) and publishes the earlier draft" \
  "release upload mac/v1.3.0 Yigly-1.3.0-universal.dmg -R o/r --clobber|release edit mac/v1.3.0 -R o/r --draft=false --latest --notes-file N" "$(calls | paste -sd'|' -)"

case_dir notag; run mac 1.3.0 draft "$DMG"
expect "no tag → fails, nothing created" "1 0" "$CODE $(wc -l < "$CASE_DIR/calls.log" | tr -d ' ')"

case_dir othertag; echo ffffffffffffffffffffffffffffffffffffffff > "$CASE_DIR/tag"; run mac 1.3.0 draft "$DMG"
expect "a tag on another commit (two runs took the same version) → fails, nothing attached" "1 0" "$CODE $(wc -l < "$CASE_DIR/calls.log" | tr -d ' ')"
expect "  ...and says why" "1" "$(grep -c 'belongs to commit fffffff, not 1234567' <<<"$OUT")"

case_dir bad; echo "$SHA" > "$CASE_DIR/tag"
run ios 1.3 draft "$DMG";               expect "an unknown area is refused" "2" "$CODE"
run mac '1.3.0;x' draft "$DMG";         expect "a version with shell characters is refused" "2" "$CODE"
run mac 2.0.0 draft "$DMG";             expect "a version outside 1.<n>.0 is refused" "2" "$CODE"
run mac 1.3.0 submit "$DMG";            expect "an unknown mode is refused" "2" "$CODE"
run mac 1.3.0 draft "$WORK/missing.dmg"; expect "a missing file is refused" "2" "$CODE"
expect "  ...and nothing was created" "0" "$(wc -l < "$CASE_DIR/calls.log" | tr -d ' ')"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
