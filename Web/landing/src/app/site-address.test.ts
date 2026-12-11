import { describe, expect, it } from "vitest";
import sitemap from "./sitemap";
import robots from "./robots";
import { OLD_SITE_HOST, SITE_URL } from "@/lib/site";

// The address search engines are told about. On 2026-12-10 yigly.app served a sitemap and a
// robots.txt that named the old host, so Google was sent away from the address people visit.
describe("the site's address", () => {
  it("is https://yigly.app unless the build sets another", () => {
    expect(SITE_URL).toBe("https://yigly.app");
  });

  it("is the address of every sitemap entry", () => {
    for (const entry of sitemap()) {
      expect(entry.url.startsWith(`${SITE_URL}/`)).toBe(true);
      expect(entry.url).not.toContain(OLD_SITE_HOST);
    }
  });

  it("is where robots.txt sends crawlers for the sitemap", () => {
    expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});
