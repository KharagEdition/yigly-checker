# Selection assist: browser harness

The website's selection assist (docs/engineering/SELECTION-ASSIST.md, phase 2) on a page of its own,
for end-to-end checks in a real browser without signing in and without any production service.

- `main.tsx` mounts the real pieces: TipTap with the editor's extensions, `useSelectionAssist`,
  `SelectionAssistView`, `editor.css`, and the real `api-client` (which sends `fetch` requests).
- Firebase and `next/link` are replaced by stubs (`stubs/`); a fixed token per plan is put in
  `sessionStorage`.
- `mock-api.mjs` answers on `http://127.0.0.1:4010` (loopback only) and logs every request (path, selection range,
  plan). A ranged grammar check follows the server contract; a ranged check with the Free token
  gets `403 PREMIUM_REQUIRED`.

Run from `Web/landing` (after `npm ci`), in two terminals:

```
node e2e/selection-assist/mock-api.mjs
npx vite --config e2e/selection-assist/vite.config.mts
```

Then open:

- `http://localhost:5178/?plan=premium` — Premium.
- `http://localhost:5178/?plan=free` — Free/Starter: crown on the button, upgrade view, no request.
- `http://localhost:5178/?plan=premium&token=free` — the plan changed without the page knowing:
  the server's 403 shows the upgrade view.

The checkbox in the header is the "Close when I click outside" preference (the real switch is on the
profile page). Below 768 px wide there is no button.
