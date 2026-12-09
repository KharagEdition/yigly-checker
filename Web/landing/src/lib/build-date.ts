// ============================================
// "Last updated" date: the date of the commit that was built, fixed at build time (next.config.ts
// puts it in NEXT_PUBLIC_BUILD_DATE). Never the visitor's clock: every visitor sees the same date,
// and it changes only when a new version is deployed.
// ============================================

/** Runs `git log -1 --format=%cI` (next.config.ts passes execFileSync); throws when git is missing. */
export type GitCommitDate = () => string;

/**
 * The build's date as an ISO string: YIGLY_BUILD_DATE when set (a deploy without git), else the
 * last commit's date, else the time of the build. "" never: the footer always has a date.
 */
export function resolveBuildDate(env: Record<string, string | undefined>, gitCommitDate: GitCommitDate, now: () => Date = () => new Date()): string {
  const valid = (s: string | undefined) => !!s && !Number.isNaN(new Date(s).getTime());
  if (valid(env.YIGLY_BUILD_DATE)) return new Date(env.YIGLY_BUILD_DATE!).toISOString();
  try {
    const out = gitCommitDate().trim();
    if (valid(out)) return new Date(out).toISOString();
  } catch {
    /* no git (a tarball build): the build time */
  }
  return now().toISOString();
}

/** The date injected at build time ("" in tests and the dev harness). */
export const BUILD_DATE: string = process.env.NEXT_PUBLIC_BUILD_DATE ?? "";
