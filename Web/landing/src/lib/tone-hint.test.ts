import { describe, expect, it } from "vitest";
import { toneHint } from "./tone-hint";

describe("toneHint", () => {
  it("offers the friendly tone for formal English text", () => {
    const hint = toneHint("Dear Sir, I am writing to request an extension. Yours sincerely, A. Smith");
    expect(hint.guess).toBe("formal");
    expect(hint.suggestions).toContain("friendly");
  });

  it("keeps suggestions short for long formal text", () => {
    const long = "Dear Sir, " + "I am writing regarding the matter. ".repeat(40);
    expect(toneHint(long).suggestions).toContain("shorter");
  });

  it("suggests three tones for Tibetan text", () => {
    const hint = toneHint("བཀྲ་ཤིས་བདེ་ལེགས། ང་ཚོ་ལ་ཕན་ཐོགས་ཡོད། ".repeat(4));
    expect(hint.guess).toBeNull();
    expect(hint.suggestions).toHaveLength(3);
  });
});
