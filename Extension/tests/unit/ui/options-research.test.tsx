// "Help improve Yigly" on the options page: signed in only, saves through the worker, locked for under-18s.
import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Options } from "../../../src/ui/Options";
import type { ResearchConsent, WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import type { Ask } from "../../../src/ui/ask";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

async function mount(first: WorkerResult<ResearchConsent>, save?: WorkerResult<ResearchConsent>) {
  const asks: WorkerRequest[] = [];
  const ask = (async (req: WorkerRequest) => {
    asks.push(req);
    if (req.action === "getResearchConsent") return first;
    if (req.action === "setResearchConsent") return save ?? { ok: true, data: { research: req.on, locked: false } };
    return { ok: true, data: null };
  }) as Ask;
  host = document.createElement("div");
  document.body.appendChild(host);
  const mem = memoryStorage({});
  await act(async () => render(<Options settings={mem.store} ask={ask} />, host));
  await act(async () => {});
  await act(async () => {});
  return { asks };
}

const box = () => host.querySelector<HTMLInputElement>(".research input[role=switch]");

describe("Help improve Yigly", () => {
  it("is hidden when signed out", async () => {
    await mount({ ok: false, error: { kind: "signed_out" } });
    expect(box()).toBeNull();
  });

  it("shows the saved choice and saves a change", async () => {
    const { asks } = await mount({ ok: true, data: { research: true, locked: false } });
    expect(host.textContent).toContain("Help improve Yigly");
    expect(host.textContent).toContain("We never sell your data");
    expect(box()!.checked).toBe(true);
    expect(box()!.disabled).toBe(false);
    await act(async () => box()!.click());
    await act(async () => {});
    expect(asks).toContainEqual({ action: "setResearchConsent", on: false });
    expect(box()!.checked).toBe(false);
  });

  it("is off and disabled for under-18s, with the note", async () => {
    await mount({ ok: true, data: { research: false, locked: true } });
    expect(box()!.checked).toBe(false);
    expect(box()!.disabled).toBe(true);
    expect(host.textContent).toContain("Always off for under-18s.");
  });

  it("says so when saving fails", async () => {
    await mount({ ok: true, data: { research: true, locked: false } }, { ok: false, error: { kind: "network" } });
    await act(async () => box()!.click());
    await act(async () => {});
    expect(host.querySelector(".research [role=alert]")).not.toBeNull();
  });
});
