// The card's scrollbar look is plain CSS, which jsdom does not lay out: these tests read the
// stylesheet so the look cannot be undone by accident (a bar flush against the card's border,
// outside the column the content sits in, was the bug).

import { describe, expect, it } from "vitest";
import css from "./styles.css?raw";

/** The declarations of the first rule whose selector list contains `selector`. */
function rule(selector: string): string {
  for (let from = 0; ; ) {
    const at = css.indexOf(selector, from);
    expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
    const startsSelector = at === 0 || /[\s,]/.test(css[at - 1]);
    const endsSelector = /^\s*[,{]/.test(css.slice(at + selector.length));
    if (startsSelector && endsSelector) return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
    from = at + 1;
  }
}

describe("card scrollbar", () => {
  it("is always drawn, on the body and on the chosen version", () => {
    expect(rule(".panel-body::-webkit-scrollbar")).toMatch(/width:\s*12px/);
    expect(rule(".version::-webkit-scrollbar")).toMatch(/width:\s*12px/);
    expect(rule(".lang-list::-webkit-scrollbar")).toMatch(/width:\s*12px/);
  });

  it("gives the language list the same pill as the body, and about five rows", () => {
    expect(rule(".lang-list::-webkit-scrollbar-thumb")).toMatch(/border-width:\s*0 5px 0 3px/);
    expect(rule(".lang-list")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".lang-list")).toMatch(/max-height:\s*160px/);
  });

  it("is a thin pill set in from the card's border (transparent edges, clipped to the padding)", () => {
    const thumb = rule(".panel-body::-webkit-scrollbar-thumb");
    expect(thumb).toMatch(/border:\s*solid transparent/);
    expect(thumb).toMatch(/border-width:\s*0 5px 0 3px/); // 5 px from the border, 3 px from the cards
    expect(thumb).toMatch(/background-clip:\s*padding-box/);
    expect(thumb).toMatch(/border-radius:/);
  });

  it("stops short of the tab and footer lines", () => {
    expect(rule(".panel-body::-webkit-scrollbar-track")).toMatch(/margin:\s*8px 0/);
  });

  it("leaves the body less right padding while it scrolls, so the bar sits next to the cards", () => {
    expect(rule(".panel:not(.fits) .panel-body")).toMatch(/padding-right:\s*2px/);
  });
});
