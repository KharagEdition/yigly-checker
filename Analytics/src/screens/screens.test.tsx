// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "../App";
import { sampleProvider } from "../api/sample";
import { AuthProvider } from "../auth/AuthContext";
import { BotsScreen } from "./Ops";

afterEach(cleanup);

const SAMPLE = { ok: true as const, config: { dataSource: "sample" as const, apiBaseUrl: "", firebase: null } };

/** Every screen renders its data from the sample provider (catches wiring and shape mistakes). */
const CASES: [string, RegExp][] = [
  ["#/retention", /Week of/],
  ["#/rules?language=bo", /bo\.particle/],
  ["#/where", /Stated country vs IP country/],
  ["#/bots", /Many accounts on one IP/],
  ["#/usage", /Cost per user/],
  ["#/errors", /sign_in_failed/],
  ["#/payments", /purchase_failed/],
];

describe("screens", () => {
  for (const [hash, text] of CASES) {
    it(`${hash} shows its data`, async () => {
      location.hash = hash;
      render(<App config={SAMPLE} />);
      expect((await screen.findAllByText(text, {}, { timeout: 3000 })).length).toBeGreaterThan(0);
      expect(screen.queryByText(/comes in a later pull request/)).toBeNull();
    });
  }

  it("retention explains why each at-risk user is at risk", async () => {
    location.hash = "#/retention";
    render(<App config={SAMPLE} />);
    expect((await screen.findAllByText(/checks this week vs usual/, {}, { timeout: 3000 })).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Fewer checks:/).length).toBeGreaterThan(0);
  });

  it("bots: analysts get an explanation and no request is made", async () => {
    const p = sampleProvider({ delayMs: 0 });
    const analyst = { ...p, me: async () => ({ ...(await p.me()), data: { uid: "a", email: null, role: "analyst" as const, canRevealText: false } }), bots: vi.fn(p.bots) };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider config={SAMPLE.config} providerOverride={analyst}>
          <BotsScreen />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Owner and admin only/)).toBeTruthy();
    expect(analyst.bots).not.toHaveBeenCalled();
  });
});
