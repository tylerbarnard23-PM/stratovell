import { describe, expect, it } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StatementConfirmStep } from "@/components/import/StatementConfirmStep";
import { discoveryCountText, sectionStateText } from "@/components/profile/discoveryGuidance";
import type { OverviewQuestion } from "@/engines/clientDiscovery";

// ACCEPTANCE_CORRECTIONS.md finding 7: status wording that said more than the evaluator found. Wording only: every
// gate, count and eligibility rule is unchanged. Fictional data only.
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("finding 7: statement confirmation says what reconciled", () => {
  const confirmation = { asOf: "2026-11-30", eligibleIds: ["h1", "h2"], ownCheck: 1 };
  it("the statement adds up to its total; two of its three values also pass every check", () => {
    const t = text(renderToStaticMarkup(React.createElement(StatementConfirmStep, { confirmation, total: 3, confirmed: false, onChange: () => {} })));
    expect(t).not.toMatch(/2 of 3 values add up to the statement's total/);
    expect(t).toContain("The statement's values add up to its total.");
    expect(t).toContain("2 of its 3 values also pass every check");
    expect(t).toContain("Confirm 2 values as of Nov 30, 2026");
  });
  it("with nothing eligible it explains both conditions separately", () => {
    const t = text(renderToStaticMarkup(React.createElement(StatementConfirmStep, { confirmation: { asOf: null, eligibleIds: [], ownCheck: 3 }, total: 3, confirmed: false, onChange: () => {} })));
    expect(t).toContain("only when the statement's values add up to its total and the value passes every check");
  });
});

describe("finding 7: discovery status names what Complete rests on", () => {
  const q = (over: Partial<OverviewQuestion>): OverviewQuestion => ({ id: "liquidity", label: "Liquidity", requirement: "required", status: "reviewed", state: "answered", issue: null, details: [], ...over });
  it("the overall count says when a required answer is Unknown or Declined", () => {
    expect(discoveryCountText({ ready: true, required: 12, complete: 12 })).toBe("All 12 required discovery questions complete");
    expect(discoveryCountText({ ready: true, required: 12, complete: 12, beyond: 2 })).toBe("All 12 required discovery questions complete; 2 recorded as Unknown or Declined");
  });
  it("a section is Complete only when nothing in it is left to review or recorded as Unknown", () => {
    const base = { required: 2, requiredDone: 2 };
    expect(sectionStateText({ ...base, questions: [q({}), q({ id: "income" })] }).text).toBe("Complete");
    expect(sectionStateText({ ...base, questions: [q({}), q({ id: "income", state: "unknown" })] }).text).toBe("Required complete; 1 recorded as Unknown or Declined");
    expect(sectionStateText({ ...base, questions: [q({}), q({ id: "income" }), q({ id: "cashFlow", requirement: "recommended", status: "recorded" })] }).text).toBe("Required complete; 1 answer to review");
    expect(sectionStateText({ required: 2, requiredDone: 1, questions: [q({}), q({ id: "income", issue: "x" })] }).text).toBe("1 of 2 required complete");
    expect(sectionStateText({ required: 0, requiredDone: 0, questions: [] }).text).toBe("Nothing required");
  });
});
