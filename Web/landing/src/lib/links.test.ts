// Links the site (and the apps that point at it) depend on. 2026-11-30 audit: every support and
// "upgrade" email went to yiglychecker.com, a domain with no DNS, and <site>/privacy was a 404.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "./site";
import { SUPPORT_EMAIL as CONTACT_EMAIL } from "@/app/component/ContactUs";
import { PLAY_STORE_URL } from "./config";

const SRC = join(process.cwd(), "src");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx)$/.test(name) && !name.includes(".test.")) out.push(path);
  }
  return out;
}

describe("support email", () => {
  it("is on kharagedition.com and defined once", () => {
    expect(SUPPORT_EMAIL).toBe("support@kharagedition.com");
    expect(CONTACT_EMAIL).toBe(SUPPORT_EMAIL);
  });

  it("no source file mails the unregistered yiglychecker.com domain (the pricing Upgrade buttons are checked in marketing-honesty.test.tsx)", () => {
    const bad = sources(SRC).filter((f) => /@yiglychecker\.com/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});

describe("short links", () => {
  it("/privacy and /terms redirect to the published policies", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "/privacy", destination: PRIVACY_URL, permanent: true }),
        expect.objectContaining({ source: "/terms", destination: TERMS_URL, permanent: true }),
      ]),
    );
    for (const u of [PRIVACY_URL, TERMS_URL]) expect(u).toMatch(/^https:\/\//);
  });

  it("the Play Store link is written in one place (config)", () => {
    const literal = "play.google.com/store/apps/details";
    const bad = sources(SRC).filter((f) => !f.endsWith(join("lib", "config.ts")) && readFileSync(f, "utf8").includes(literal));
    expect(bad).toEqual([]);
    expect(PLAY_STORE_URL).toContain("id=com.kharagedition.yiglychecker");
  });
});
