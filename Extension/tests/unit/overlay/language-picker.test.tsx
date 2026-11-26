import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { LanguagePicker } from "../../../src/overlay/LanguagePicker";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function draw(value: string | null, onPick = vi.fn()) {
  host = document.createElement("div");
  document.body.appendChild(host);
  render(<LanguagePicker value={value} onPick={onPick} />, host);
  return onPick;
}
const input = () => host.querySelector<HTMLInputElement>(".lang-search")!;
const type = async (v: string) => {
  await act(() => {
    input().value = v;
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const rows = () => Array.from(host.querySelectorAll(".lang-row"));

describe("LanguagePicker", () => {
  it("shows the suggested chips, with the current language appended when it is not among them", () => {
    draw("german");
    expect(Array.from(host.querySelectorAll(".chip-btn")).map((b) => b.textContent)).toEqual(["English", "Tibetan", "Hindi", "Nepali", "Chinese", "French", "Spanish", "German"]);
    expect(host.querySelector('.chip-btn[aria-pressed="true"]')!.textContent).toBe("German");
    expect(host.querySelector(".lang-list")).toBeNull();
    expect(input().placeholder).toBe("Search 95 languages…");
  });
  it("filters by English and by native name", async () => {
    draw("english");
    await act(() => input().focus());
    await type("fran");
    expect(rows().map((r) => r.querySelector(".lang-name")!.textContent)).toEqual(["French"]);
    await type("DEUTSCH");
    expect(rows().map((r) => r.querySelector(".lang-name")!.textContent)).toEqual(["German"]);
    await type("zzzz");
    expect(rows()).toHaveLength(0);
    expect(host.textContent).toContain("No language found.");
  });
  it("picking sends that language, closes the list; a chip picks too", async () => {
    const onPick = draw("english");
    await type("japan");
    await act(() => (rows()[0] as HTMLButtonElement).click());
    expect(onPick).toHaveBeenCalledWith("japanese", expect.anything());
    expect(host.querySelector(".lang-list")).toBeNull();
    await act(() => (host.querySelectorAll(".chip-btn")[1] as HTMLButtonElement).click());
    expect(onPick).toHaveBeenLastCalledWith("tibetan", expect.anything());
  });
  it("Tibetan names use the Tibetan font and right-to-left names are dir=rtl", async () => {
    draw("english");
    await type("tibet");
    expect(host.querySelector(".lang-native.bo")).not.toBeNull();
    await type("arab");
    expect(host.querySelector('.lang-native[dir="rtl"]')).not.toBeNull();
  });
  it("typing does not reach the page's listeners; Enter picks the first match; Escape closes", async () => {
    const onPick = draw("english");
    const seen = vi.fn();
    document.addEventListener("keydown", seen);
    await act(() => input().focus());
    const down = (key: string) => input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true }));
    await act(() => void down("a"));
    expect(seen).not.toHaveBeenCalled();
    await type("span");
    await act(() => void down("Enter"));
    expect(onPick).toHaveBeenCalledWith("spanish", expect.anything());
    await act(() => input().focus());
    await act(() => void down("Escape"));
    expect(host.querySelector(".lang-list")).toBeNull();
    document.removeEventListener("keydown", seen);
  });
  it("a press on a list row keeps the page's focus (mousedown is not handled here, the popup prevents it)", async () => {
    draw("english");
    await act(() => input().focus());
    expect(host.querySelector(".lang-list")).not.toBeNull();
  });
});
