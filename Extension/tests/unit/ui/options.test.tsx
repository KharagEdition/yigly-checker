import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { builtInByReason, Options } from "../../../src/ui/Options";
import { BUILT_IN_SITES } from "../../../src/policy/sites";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement;
let mem: ReturnType<typeof memoryStorage>;
afterEach(() => {
  render(null, host);
  host.remove();
});

async function mount(initial: Record<string, unknown> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  mem = memoryStorage(initial);
  await act(async () => {
    render(<Options settings={mem.store} />, host);
  });
  await act(async () => {});
}

const saved = () => mem.data.settings as { offSites: string[]; uiLang: string; translateTo: string | null };
const input = () => host.querySelector<HTMLInputElement>(".add-site input")!;

async function type(value: string) {
  await act(async () => {
    input().value = value;
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    host.querySelector<HTMLFormElement>(".add-site")!.requestSubmit();
  });
  await act(async () => {});
}

describe("Options", () => {
  it("has the 'Close when I click outside' switch, off by default, and saves it", async () => {
    await mount();
    const label = Array.from(host.querySelectorAll("label.toggle")).find((l) => l.textContent?.includes("Close when I click outside"))!;
    const box = label.querySelector<HTMLInputElement>("input[role=switch]")!;
    expect(box.checked).toBe(false);
    await act(async () => box.click());
    await act(async () => {});
    expect((mem.data.settings as { closeSelectionPopupOnOutsideClick: boolean }).closeSelectionPopupOnOutsideClick).toBe(true);
  });

  it("lists turned-off sites and turns one back on", async () => {
    await mount({ settings: { offSites: ["a.com", "b.org"] } });
    expect(host.querySelector(".sites")!.textContent).toContain("a.com");
    const btn = host.querySelector<HTMLButtonElement>('button[aria-label="Turn Yigly back on for a.com"]')!;
    await act(async () => btn.click());
    await act(async () => {});
    expect(saved().offSites).toEqual(["b.org"]);
  });

  it("adds a site typed by the user, cleaned, and refuses junk", async () => {
    await mount();
    expect(host.textContent).toContain("None.");
    await type("https://www.Example.com/inbox");
    expect(saved().offSites).toEqual(["example.com"]);
    await type("not a site!");
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Type a site's address");
    expect(saved().offSites).toEqual(["example.com"]);
  });

  it("saves the UI and translate languages", async () => {
    await mount();
    const [lang, target] = [...host.querySelectorAll("select")];
    await act(async () => {
      lang!.value = "bo";
      lang!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      target!.value = "chinese";
      target!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {});
    expect(saved()).toMatchObject({ uiLang: "bo", translateTo: "chinese" });
  });

  it("shows the whole built-in list, read-only", async () => {
    await mount();
    const shown = [...host.querySelectorAll(".hosts li")].map((li) => li.textContent);
    expect(shown.sort()).toEqual(BUILT_IN_SITES.map(([h]) => h).sort());
    expect(host.querySelectorAll(".hosts button")).toHaveLength(0);
    expect(builtInByReason().every((g) => g.hosts.length > 0)).toBe(true);
  });
});

describe("Options links", () => {
  it("'report a site' mails an address on a domain that receives mail", async () => {
    await mount();
    const mail = [...host.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"]')].map((a) => a.getAttribute("href"));
    expect(mail.length).toBeGreaterThan(0);
    for (const href of mail) expect(href).toMatch(/^mailto:support@kharagedition\.com\?/);
  });

  it("the privacy link uses the website's /privacy (redirected to the policy by the website)", async () => {
    await mount();
    const privacy = host.querySelector<HTMLAnchorElement>('a[href$="/privacy"]');
    expect(privacy).not.toBeNull();
  });
});
