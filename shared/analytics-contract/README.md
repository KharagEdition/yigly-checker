# Analytics API contract

The typed contract between the backend's staff analytics endpoints (`/v1/admin/analytics/*`, plan
§10 steps 11–12) and the staff dashboard in `Analytics/` (steps 13–15). Types only: no runtime code,
no dependencies.

- **Owner:** the backend. The canonical file is `backend/src/modules/analytics-admin/contract.ts`
  (PR #305), because the backend compiles only `backend/src`. `index.ts` here is a byte-for-byte copy
  so the dashboard PRs build before #305 merges. Once it merges, this file becomes
  `export * from "../../backend/src/modules/analytics-admin/contract";` (follow-up PR).
- **Rules** (also in the file header): rates are 0..1, money is USD, times are UTC ISO strings, no
  typed text except `RevealedText` (owner/admin, audited), no `uid` for users without analytics
  consent, raw IPs only in the owner/admin user drill-down (aggregates carry the IP hash).
- The dashboard computes A/B verdicts, retention percentages and other display maths from the counts
  (tested in `Analytics/src/lib/`), so the server sends counts, not derived figures.

Plan: `docs/analytics/ANALYTICS-PLAN.md` §6 (views) and §7 (dashboard).
