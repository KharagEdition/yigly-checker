// The date Settings shows as "Updated …" (YYYY-MM-DD), fixed when the app is built (vite.config.ts
// injects it as __BUILD_DATE__). Never the user's clock at run time.

import { execFileSync } from "node:child_process";

const DAY = /^\d{4}-\d{2}-\d{2}/;

/**
 * YIGLY_BUILD_DATE if set (YYYY-MM-DD), else the date of the commit being built (the committer's own
 * day, so the same commit always shows the same date), else today when there is no git (a source zip).
 * `git` can be replaced for tests.
 */
export function buildDate(env = process.env, git = gitCommitDate) {
  const given = env.YIGLY_BUILD_DATE?.trim();
  if (given && /^\d{4}-\d{2}-\d{2}$/.test(given)) return given;
  try {
    const iso = git();
    if (DAY.test(iso)) return iso.slice(0, 10);
  } catch {
    // no git: fall through
  }
  return new Date().toISOString().slice(0, 10);
}

function gitCommitDate() {
  return execFileSync("git", ["log", "-1", "--format=%cI"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}
