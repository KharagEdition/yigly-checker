import { describe, expect, it } from "vitest";
import { normaliseApiBase, readConfig } from "./config";

const FB = {
  VITE_FIREBASE_API_KEY: "k",
  VITE_FIREBASE_AUTH_DOMAIN: "p.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "p",
  VITE_FIREBASE_APP_ID: "a",
};

describe("normaliseApiBase", () => {
  it("accepts https and local http, strips trailing slashes", () => {
    expect(normaliseApiBase("https://api.example.com/")).toBe("https://api.example.com");
    expect(normaliseApiBase("http://localhost:3000")).toBe("http://localhost:3000");
  });
  it("refuses plain http, credentials, queries and junk", () => {
    expect(normaliseApiBase("http://api.example.com")).toBeNull();
    expect(normaliseApiBase("https://user:pw@api.example.com")).toBeNull();
    expect(normaliseApiBase("https://api.example.com/?x=1")).toBeNull();
    expect(normaliseApiBase("javascript:alert(1)")).toBeNull();
    expect(normaliseApiBase("")).toBeNull();
  });
});

describe("readConfig", () => {
  it("sample mode needs nothing else", () => {
    expect(readConfig({ VITE_DATA_SOURCE: "sample" })).toEqual({ ok: true, config: { dataSource: "sample", apiBaseUrl: "", firebase: null } });
  });
  it("defaults to the real API and lists every missing setting", () => {
    const r = readConfig({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problems.join("\n")).toMatch(/VITE_API_BASE_URL/);
      expect(r.problems.join("\n")).toMatch(/VITE_FIREBASE_API_KEY/);
      expect(r.problems.join("\n")).toMatch(/VITE_FIREBASE_APP_ID/);
    }
  });
  it("builds the api config", () => {
    const r = readConfig({ VITE_DATA_SOURCE: "api", VITE_API_BASE_URL: "https://api.example.com", ...FB });
    expect(r).toEqual({
      ok: true,
      config: { dataSource: "api", apiBaseUrl: "https://api.example.com", firebase: { apiKey: "k", authDomain: "p.firebaseapp.com", projectId: "p", appId: "a" } },
    });
  });
  it("rejects an unknown data source", () => {
    expect(readConfig({ VITE_DATA_SOURCE: "prod" }).ok).toBe(false);
  });
});
