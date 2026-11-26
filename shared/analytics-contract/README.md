# Analytics API contract (draft)

`index.ts` is the typed contract between the backend's staff analytics endpoints
(`/v1/admin/analytics/*`, plan §10 step 11–12) and the staff dashboard in `Analytics/` (steps 13–15).
Types only: no runtime code, no dependencies.

- **Status:** draft written by the dashboard PR, on sample data. The backend PR aligns it and owns the
  final version. Change shapes here, in one place; bump `ANALYTICS_CONTRACT_VERSION` on a breaking change.
- **Rules** (also in the file header): rates are 0..1, money is USD, times are UTC ISO strings, no
  typed text except `RevealedText` (owner/admin, audited), no `uid` for users without analytics consent.
- The dashboard computes A/B verdicts, retention percentages and other display maths from the counts
  here (tested in `Analytics/src/lib/`), so the server sends counts, not derived figures.

Plan: `docs/analytics/ANALYTICS-PLAN.md` §6 (views) and §7 (dashboard).
