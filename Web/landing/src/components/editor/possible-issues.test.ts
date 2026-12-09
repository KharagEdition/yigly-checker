import { describe, expect, it } from "vitest";
import type { GrammarCheckResponse, PossibleIssue } from "@/lib/api-types";

// The editor's data contract for possible issues: shape check only (the drawing is covered by the server test
// and manual checks). A possible issue carries options; "Accept all" must leave it out.
describe("possible issue contract", () => {
  it("is part of the grammar response and has options", () => {
    const p: PossibleIssue = { rule_id: "CASE-15", error_type: "grammar", original: "ཁོ་ཚོས", options: ["ཁོ་ཚོ"], start_index: 0, end_index: 6, explanation: "e" };
    const r: Pick<GrammarCheckResponse, "possibleIssues"> = { possibleIssues: [p] };
    expect(r.possibleIssues?.[0].options).toEqual(["ཁོ་ཚོ"]);
  });
});
