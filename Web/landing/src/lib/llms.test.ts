import { describe, expect, it } from "vitest";
import { llmsText } from "./llms";
import { TOOLS } from "@/data/tools";
import { OLD_SITE_HOST, SITE_URL, SUPPORT_EMAIL } from "./site";

describe("llms.txt", () => {
  const text = llmsText();

  it("links every tool page on the site's own address", () => {
    for (const tool of TOOLS) expect(text).toContain(`${SITE_URL}/${tool.slug})`);
  });

  it("never names the old address or the unregistered mail domain", () => {
    expect(text).not.toContain(OLD_SITE_HOST);
    expect(text).not.toContain("@yiglychecker.com");
    expect(text).toContain(`Contact: ${SUPPORT_EMAIL}`);
  });
});
