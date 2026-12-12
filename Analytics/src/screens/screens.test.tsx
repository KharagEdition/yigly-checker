// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "../App";
import { sampleProvider } from "../api/sample";
import { AuthProvider } from "../auth/AuthContext";
import { BotsScreen } from "./Ops";
import { VisitSourcesScreen } from "./VisitSources";
import { SpeedScreen, WaitingScreen } from "./Speed";
import type { SpeedDim } from "../../../shared/analytics-contract";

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
  ["#/sources", /google\.com/],
  ["#/speed", /Median latency by day of week and UTC hour/], // the heatmap caption: only with data
  ["#/speed?by=language&key=bo&days=7", /Time to first chunk/],
  ["#/providers", /gemini-2\.5-flash/],
  ["#/providers?days=90", /does not record hedge_fired/],
  ["#/waiting", /Answer was/], // NextTable header: only with after-slow data
  ["#/waiting?days=28", /No slow or failed answers/], // a ComeBackTable row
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

  it("where visitors come from: the channel in the URL reaches the request and narrows the lists", async () => {
    const p = sampleProvider({ delayMs: 0 });
    const spy = { ...p, visitSources: vi.fn(p.visitSources) };
    const route = { screen: "sources" as const, rest: [], params: { channel: "ai", days: "7" } };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider config={SAMPLE.config} providerOverride={spy}>
          <VisitSourcesScreen route={route} go={() => undefined} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("chatgpt.com")).toBeTruthy();
    expect(spy.visitSources).toHaveBeenCalledWith({ days: 7, channel: "ai" });
    expect(screen.getByText(/Top landing pages from ai assistants/)).toBeTruthy();
    expect(screen.queryByText("google.com")).toBeNull();
    expect(screen.getByText(/Campaigns are their own channel/)).toBeTruthy();
    expect(screen.getByText(/never linked to an account/)).toBeTruthy();
  });

  it("where visitors come from: days=28 in the URL shows as the default period, not as a second choice", async () => {
    const route = { screen: "sources" as const, rest: [], params: { days: "28" } };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider config={SAMPLE.config} providerOverride={sampleProvider({ delayMs: 0 })}>
          <VisitSourcesScreen route={route} go={() => undefined} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("google.com")).toBeTruthy();
    const period = screen.getByLabelText("Period") as HTMLSelectElement;
    expect([...period.options].map((o) => o.text)).toEqual(["Last 28 days", "Last 7 days", "Last 90 days"]);
    expect(period.value).toBe("");
  });

  it("speed and waiting: a computed period with no AI requests says so instead of blank sections", async () => {
    const p = sampleProvider({ delayMs: 0 });
    const empty = {
      ...p,
      speed: async (days: 7 | 28 | 90, by: SpeedDim) => ({ ...(await p.speed(days, by)), data: { by, daily: [], groups: [], hourly: [], weekHour: [] } }),
    };
    for (const Screen of [SpeedScreen, WaitingScreen]) {
      cleanup();
      render(
        <QueryClientProvider client={new QueryClient()}>
          <AuthProvider config={SAMPLE.config} providerOverride={empty}>
            <Screen route={{ screen: Screen === SpeedScreen ? "speed" : "waiting", rest: [], params: {} }} go={() => undefined} />
          </AuthProvider>
        </QueryClientProvider>,
      );
      expect(await screen.findByText("No AI requests in this period.")).toBeTruthy();
    }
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
