import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackPaywallViewed: vi.fn() }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: () => undefined, inView: false }) }));
vi.mock("./MobileAssistantDemo", () => ({ default: () => null }));

import ContactUs from "./ContactUs";
import Testimonial from "./Testimonial";
import TryDemo from "./TryDemo";
import MobileAppSection from "./MobileAppSection";
import PricingSection from "./PricingSection";
import Footer from "./Footer";
import { platforms } from "@/data/site-nav";
import { FAQ, HOME_FAQS } from "@/data/faq";

afterEach(cleanup);

describe("WEB-3: the contact section really reaches us", () => {
  it("is a mailto to support@kharagedition.com, not a form that only logs", () => {
    const { container } = render(<ContactUs />);
    expect(container.querySelector("form")).toBeNull();
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(links.some((h) => h.startsWith("mailto:support@kharagedition.com"))).toBe(true);
  });

  it("shows no made-up phone number, address or opening hours", () => {
    const { container } = render(<ContactUs />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/123\) 456|Language Street|Business Hours|9:00 AM/);
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
  });
});

describe("WEB-12: no made-up testimonials or unsupported claims", () => {
  it("shows no invented quotes or names", () => {
    const { container } = render(<Testimonial />);
    expect(container.textContent).not.toMatch(/Tenzin Gyatso|dialect/i);
  });

  it("shows no user counts, accuracy rate or 24/7 support", () => {
    const { container } = render(<TryDemo />);
    expect(container.textContent).not.toMatch(/10K\+|95%|24\/7/);
  });
});

describe("App Store link matches the FAQ (Android only for now)", () => {
  it("without an App Store listing there is no App Store button, and the copy does not promise iOS", () => {
    const { container } = render(<MobileAppSection />);
    expect(container.querySelector('a[data-cta="app_store"]')).toBeNull();
    expect(container.querySelector('a[data-cta="play_store"]')).not.toBeNull();
    expect(container.textContent).not.toMatch(/both iOS and Android/);
    expect(container.textContent).toMatch(/iPhone app coming soon/);
  });
});

describe("WEB-11: pricing does not loop between the plans and the editor", () => {
  it("Free starts in the editor; paid plans say how to upgrade (email); nothing paid points to /writing", () => {
    const { container } = render(<PricingSection />);
    const buttons = [...container.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute("href")!, text: a.textContent }));
    expect(buttons.filter((b) => b.href === "/writing")).toEqual([{ href: "/writing", text: "Start free" }]);
    const upgrades = buttons.filter((b) => b.href.startsWith("mailto:support@kharagedition.com"));
    expect(upgrades.map((b) => b.text)).toEqual(["Email us to upgrade", "Email us to upgrade"]);
    expect(decodeURIComponent(upgrades[1].href)).toContain("Upgrade to Premium");
    expect(container.textContent).toMatch(/Online payment is coming soon/);
  });
});

describe("Apps and FAQ: only what ships today is called available", () => {
  it("iPhone, Mac and the Chrome extension are coming soon; web and Android are live", () => {
    const byId = Object.fromEntries(platforms().map((p) => [p.id, p.live]));
    expect(byId).toMatchObject({ web: true, android: true, iphone: false, mac: false, extension: false });
  });

  it("Windows is live only once its installer is published, iPhone only with an App Store listing", () => {
    const off = Object.fromEntries(platforms({ windowsUrl: "", appStoreUrl: "#mobile" }).map((p) => [p.id, p.live]));
    expect(off.windows).toBe(false);
    expect(off.iphone).toBe(false);
    const on = Object.fromEntries(
      platforms({ windowsUrl: "/downloads/Yigly.exe", appStoreUrl: "https://apps.apple.com/app/id1" }).map((p) => [p.id, p.live]),
    );
    expect(on.windows).toBe(true);
    expect(on.iphone).toBe(true);
    expect(on.mac).toBe(false);
    expect(on.extension).toBe(false);
  });

  it("the footer shows Coming soon under iPhone, Mac and the Chrome extension", () => {
    const { container } = render(<Footer />);
    for (const id of ["iphone", "mac", "extension"]) {
      const li = container.querySelector(`[data-testid="footer-apps"] [data-platform="${id}"]`)!;
      expect(li.getAttribute("data-live"), id).toBe("false");
      expect(li.textContent, id).toMatch(/Coming soon$/);
    }
  });

  it("no FAQ answer says iPhone, Mac or the extension is available now", () => {
    const text = HOME_FAQS.map((f) => f.answer).join(" ");
    expect(text).not.toMatch(/(iPhone|iOS|Mac|extension)[^.]*(available now|out now|download it now)/i);
    expect(FAQ.devices.answer).toMatch(/iPhone app, the Mac app and the Chrome extension are coming soon/);
    expect(FAQ.keyboard.answer).toMatch(/iPhone keyboard is coming soon/);
  });

  it("the FAQ says translation is beta and covers 95 languages", () => {
    expect(FAQ.languages.answer).toMatch(/95 languages/);
    expect(FAQ.languages.answer).toMatch(/beta/);
    expect(FAQ.whatIs.answer).toMatch(/beta/);
    expect(FAQ.whatIs.answer).not.toMatch(/iPhone|Mac\b|extension/);
  });
});
