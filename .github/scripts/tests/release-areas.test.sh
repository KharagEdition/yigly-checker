#!/usr/bin/env bash
# Tests for .github/scripts/release-areas.sh: which areas a release ships, and in which mode (backend,
# web, android: true/false; ios, extension, mac: a mode or none). A throwaway git repository stands in
# for main; nothing talks to GitHub.
# Run: bash .github/scripts/tests/release-areas.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../release-areas.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

PASS=0 FAILN=0
ZERO=0000000000000000000000000000000000000000

R="$WORK/repo"
mkdir -p "$R" && cd "$R" || exit 2
git init -q . && git config user.email t@example.invalid && git config user.name test && git config core.autocrlf false
# Every commit gets a later timestamp than the one before. Commits made in the same second leave git's
# commit walk free to break ties either way, and `git describe` then picks a different tag from run
# to run, which made the SEC-4 case below pass or fail by chance.
tick() {
  local n; n=$(cat "$WORK/clock" 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > "$WORK/clock"
  export GIT_AUTHOR_DATE="@$((1700000000 + n * 60)) +0000" GIT_COMMITTER_DATE="@$((1700000000 + n * 60)) +0000"
}
commit() { # MESSAGE FILE... — change (or create) each file, commit, print the new sha
  local msg=$1 f; shift
  tick
  for f in "$@"; do mkdir -p "$(dirname "$f")"; echo "$msg $RANDOM" >> "$f"; done
  git add -A && git commit -qm "$msg" && git rev-parse HEAD
}
removal() { tick; git rm -q "$1" && git commit -qm "remove $1" && git rev-parse HEAD; }

# areas EVENT SHA BEFORE [VAR=VALUE...] → "backend=… web=… android=…" on one line
areas() {
  local event=$1 sha=$2 before=$3; shift 3
  env -u GITHUB_OUTPUT EVENT="$event" SHA="$sha" BEFORE="$before" "$@" bash "$SCRIPT" 2>/dev/null | grep -E '^(backend|web|android)=' | tr '\n' ' ' | sed 's/ $//'
}
# modes EVENT SHA BEFORE [VAR=VALUE...] → "ios=… extension=… mac=…" on one line
modes() {
  local event=$1 sha=$2 before=$3; shift 3
  env -u GITHUB_OUTPUT EVENT="$event" SHA="$sha" BEFORE="$before" "$@" bash "$SCRIPT" 2>/dev/null | grep -E '^(ios|extension|mac)=' | tr '\n' ' ' | sed 's/ $//'
}
# guard EVENT SHA BEFORE [VAR=VALUE...] → the guard=… value (does the deploy guard have to run?)
guard() {
  local event=$1 sha=$2 before=$3; shift 3
  env -u GITHUB_OUTPUT EVENT="$event" SHA="$sha" BEFORE="$before" "$@" bash "$SCRIPT" 2>/dev/null | sed -n 's/^guard=//p'
}
expect() { # NAME WANT GOT
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; fi
}

commit base README.md >/dev/null
commit seed backend/src/seed.ts Web/landing/seed.ts Android/YiglyChecker/seed.kt >/dev/null
seed=$(git rev-parse HEAD)

# ── manual runs ship exactly the ticked boxes, changed or not ──
expect "dispatch: web ticked, nothing changed" "backend=false web=true android=false" \
  "$(areas workflow_dispatch "$seed" "" IN_WEB=true)"
expect "dispatch: nothing ticked" "backend=false web=false android=false" \
  "$(areas workflow_dispatch "$seed" "")"
expect "dispatch: all three ticked" "backend=true web=true android=true" \
  "$(areas workflow_dispatch "$seed" "" IN_BACKEND=true IN_WEB=true IN_ANDROID=true)"

# ── the deploy guard runs only when something can reach production ──
expect "dispatch: a website preview needs no guard" "false" "$(guard workflow_dispatch "$seed" "" IN_WEB=true)"
expect "dispatch: a website release to production needs the guard" "true" "$(guard workflow_dispatch "$seed" "" IN_WEB=true IN_PROD=true)"
expect "dispatch: a backend release needs the guard" "true" "$(guard workflow_dispatch "$seed" "" IN_BACKEND=true)"
expect "dispatch: an android release needs the guard" "true" "$(guard workflow_dispatch "$seed" "" IN_ANDROID=true)"
expect "dispatch: ticking prod alone releases nothing, so no guard" "false" "$(guard workflow_dispatch "$seed" "" IN_PROD=true)"

# ── pushes with no release tag yet compare with the push's own parent ──
b=$(commit "backend only" backend/src/routes.ts)
expect "backend file → backend only" "backend=true web=false android=false" "$(areas push "$b" "$seed")"

w=$(commit "web only" Web/landing/page.tsx)
expect "website file → web only" "backend=false web=true android=false" "$(areas push "$w" "$b")"

a=$(commit "android only" Android/YiglyChecker/app/Main.kt)
expect "android file → android only" "backend=false web=false android=true" "$(areas push "$a" "$w")"

d=$(commit "docs and markdown" docs/notes.md Android/YiglyChecker/README.md backend/README.md Web/landing/README.md)
expect "Markdown and docs/ release nothing, even inside an app folder" "backend=false web=false android=false" "$(areas push "$d" "$a")"

i=$(commit "IDE settings" Android/YiglyChecker/.idea/misc.xml Android/YiglyChecker/app/app.iml Web/landing/.vscode/settings.json backend/.gitignore)
expect "IDE settings and .gitignore release nothing" "backend=false web=false android=false" "$(areas push "$i" "$d")"

c=$(commit "pipeline only" .github/workflows/x.yml)
expect "a .github-only change releases nothing" "backend=false web=false android=false" "$(areas push "$c" "$i")"
expect "a push with nothing to release needs no guard" "false" "$(guard push "$c" "$i")"
expect "a push that releases something needs the guard" "true" "$(guard push "$b" "$seed")"

t=$(commit "shared tibetan engine" backend/src/utils/tibetan/engine.ts)
expect "the shared Tibetan engine releases backend, web and android" "backend=true web=true android=true" "$(areas push "$t" "$c")"

x=$(removal backend/src/routes.ts)
expect "deleting a backend file still releases the backend" "backend=true web=false android=false" "$(areas push "$x" "$t")"

# ── the push compares with the parent when BEFORE is useless (new branch, force-push) ──
n=$(commit "after force push" Web/landing/other.tsx)
expect "BEFORE all zeros → compare with the commit's first parent" "backend=false web=true android=false" "$(areas push "$n" "$ZERO")"
expect "BEFORE a commit this clone does not have → first parent" "backend=false web=true android=false" \
  "$(areas push "$n" 1234567890123456789012345678901234567890)"

# ── a merge of a promotion branch: everything it brings counts ──
git checkout -q -b promo "$n"
commit "promo backend" backend/src/promo.ts >/dev/null
commit "promo android" Android/YiglyChecker/app/Promo.kt >/dev/null
git checkout -q -
commit "main moves on" docs/more.md >/dev/null
pre=$(git rev-parse HEAD)
tick; git merge -q --no-ff promo -m "Merge develop" && m=$(git rev-parse HEAD)
expect "a merge commit releases every area its branch touched" "backend=true web=false android=true" "$(areas push "$m" "$pre")"

# ── release tags: an area is released only for what changed since ITS last release ──
git tag backend/aaaaaaa "$m"
y=$(commit "web after backend release" Web/landing/later.tsx)
expect "backend tagged at its last release → false; web changed since → true; android (no tag) falls back to this push → false" \
  "backend=false web=true android=false" "$(areas push "$y" "$m")"

git tag android/v1.1 "$seed"      # the last Android release was long ago
git tag web/2026-12-01-bbbbbbb "$seed"
git tag backend/old "$seed"
git tag -d backend/aaaaaaa >/dev/null
# Everything since $seed was never released (the deploys failed or were blocked): the next push must ship it.
z=$(commit "docs only afterwards" docs/last.md)
expect "a release that never happened is retried by the next push, even a docs-only one" \
  "backend=true web=true android=true" "$(areas push "$z" "$y")"

# Now every area is released at HEAD.
git tag backend/ccccccc "$z"; git tag web/2026-12-09-ddddddd "$z"; git tag android/v1.9 "$z"
expect "tags at the released commit → nothing to release" "backend=false web=false android=false" "$(areas push "$z" "$y")"
q=$(commit "one more backend change" backend/src/q.ts)
expect "only the area changed since its tag releases" "backend=true web=false android=false" "$(areas push "$q" "$z")"

# ── a tag on the develop side of a merge must not hide a release (security review SEC-4, 2026-12-09) ──
git checkout -q -b promo2 "$q"
p2=$(commit "develop backend change" backend/src/dev.ts)
git tag backend/deadbee "$p2"
git checkout -q -
pre2=$(git rev-parse HEAD)
tick; git merge -q --no-ff promo2 -m "Merge develop again" && m2=$(git rev-parse HEAD)
expect "a release tag on the develop side of a merge does not hide a release" "backend=true web=false android=false" "$(areas push "$m2" "$pre2")"

# ── iOS, extension and Mac: a push ships them to testers or drafts only, a manual run picks the mode ──
expect "dispatch: no store area chosen → none" "ios=none extension=none mac=none" "$(modes workflow_dispatch "$q" "")"
expect "dispatch: the chosen modes pass through" "ios=submit extension=submit mac=publish" \
  "$(modes workflow_dispatch "$q" "" IN_IOS=submit IN_EXTENSION=submit IN_MAC=publish)"
expect "dispatch: testflight / draft / draft" "ios=testflight extension=draft mac=draft" \
  "$(modes workflow_dispatch "$q" "" IN_IOS=testflight IN_EXTENSION=draft IN_MAC=draft)"
expect "dispatch: an iOS submit needs the guard" "true" "$(guard workflow_dispatch "$q" "" IN_IOS=submit)"
expect "dispatch: an extension draft needs the guard (it holds store secrets)" "true" "$(guard workflow_dispatch "$q" "" IN_EXTENSION=draft)"
expect "dispatch: a Mac draft needs the guard" "true" "$(guard workflow_dispatch "$q" "" IN_MAC=draft)"
expect "dispatch: none everywhere needs no guard" "false" "$(guard workflow_dispatch "$q" "" IN_IOS=none IN_EXTENSION=none IN_MAC=none)"
env -u GITHUB_OUTPUT EVENT=workflow_dispatch SHA="$q" IN_IOS=production bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "dispatch: an iOS mode that is not on the list is refused" "2" "$code"
env -u GITHUB_OUTPUT EVENT=workflow_dispatch SHA="$q" IN_MAC=submit bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "dispatch: another area's mode is refused (mac has no submit)" "2" "$code"
env -u GITHUB_OUTPUT EVENT=workflow_dispatch SHA="$q" 'IN_EXTENSION=draft
guard=false' bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "dispatch: a value with a newline (a forged output line) is refused" "2" "$code"
env -u GITHUB_OUTPUT EVENT=workflow_dispatch SHA="$q" IN_BACKEND=yes bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "dispatch: a box that is neither true nor false is refused" "2" "$code"

# backend, web and android are released at HEAD, so the cases below only move the store areas.
git tag backend/eeeeeee HEAD; git tag web/2026-12-10-eeeeeee HEAD; git tag android/v1.10 HEAD
io=$(commit "iOS app" iOS/App/Main.swift)
expect "an iOS file → TestFlight only" "ios=testflight extension=none mac=none" "$(modes push "$io" "$q")"
expect "  ...and no other area" "backend=false web=false android=false" "$(areas push "$io" "$q")"
ex=$(commit "extension" Extension/src/content.ts)
expect "an extension file → a Web Store draft only" "ios=none extension=draft mac=none" "$(modes push "$ex" "$io")"
dk=$(commit "desktop" Desktop/src-tauri/src/main.rs)
expect "a Desktop file → a Mac draft (the gate calls the area desktop, the tag says mac)" "ios=none extension=none mac=draft" "$(modes push "$dk" "$ex")"
sh=$(commit "shared fixture" shared/keyboard-fixtures/keys.json)
expect "shared/ → Android and iOS (the gate's catch-all)" "ios=testflight extension=none mac=none" "$(modes push "$sh" "$dk")"
expect "a push that only changes iOS needs the guard" "true" "$(guard push "$io" "$q")"

# The store areas compare with their own tags: ios/v1.<build>, extension/v1.<n>.0, mac/v1.<n>.0.
git tag ios/v1.7 "$sh"; git tag extension/v1.2.0 "$sh"; git tag mac/v1.3.0 "$sh"
expect "store areas tagged at HEAD → none" "ios=none extension=none mac=none" "$(modes push "$sh" "$dk")"
git tag -d ios/v1.7 extension/v1.2.0 mac/v1.3.0 >/dev/null
git tag ios/v1.6 "$q"; git tag extension/v1.1.0 "$q"; git tag mac/v1.2.0 "$q"
dd=$(commit "docs only" docs/notes2.md)
expect "an iOS, extension and Mac release that never happened is retried by the next push" "ios=testflight extension=draft mac=draft" "$(modes push "$dd" "$sh")"
git tag desktop/v9.9.9 "$dd"
expect "a desktop/* tag is not a Mac release (the tag prefix is mac/)" "mac=draft" "$(modes push "$dd" "$sh" | grep -o 'mac=[a-z]*')"

# ── misuse ──
env -u GITHUB_OUTPUT EVENT=schedule SHA="$q" bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "an unknown event is refused" "2" "$code"
env -u GITHUB_OUTPUT EVENT=push SHA=nonexistent BEFORE="$z" bash "$SCRIPT" >/dev/null 2>&1; code=$?
expect "a commit the checkout does not have is refused (shallow clone)" "2" "$code"

# ── $GITHUB_OUTPUT gets one line per area plus guard, and nothing else ──
env EVENT=push SHA="$q" BEFORE="$z" GITHUB_OUTPUT="$WORK/out.txt" bash "$SCRIPT" >/dev/null 2>&1
expect "GITHUB_OUTPUT carries exactly the six areas and guard" "backend=true web=false android=false ios=none extension=none mac=none guard=true" "$(tr '\n' ' ' < "$WORK/out.txt" | sed 's/ $//')"
env EVENT=workflow_dispatch SHA="$q" IN_IOS=submit GITHUB_OUTPUT="$WORK/out2.txt" bash "$SCRIPT" >/dev/null 2>&1
expect "GITHUB_OUTPUT on a manual run" "backend=false web=false android=false ios=submit extension=none mac=none guard=true" "$(tr '\n' ' ' < "$WORK/out2.txt" | sed 's/ $//')"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
