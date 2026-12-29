import { describe, expect, it } from "vitest";
import type { Recommendation } from "@/domain/types";
import { STORY_ACCOUNTS, STORY_HOLDINGS } from "@/data/allocationStory";
import { normalizeHoldings } from "@/engines/normalizationEngine";
import { applyRecommendationsToProposed } from "@/engines/proposalEngine";
import { previewRecommendation } from "@/engines/recommendationPreview";
import { executionProblems } from "@/engines/allocationDesk";

// ACCEPTANCE_CORRECTIONS.md finding 1: a recommendation that changes a holding's value is never sized by default.
// Fictional story household only.

const fx = { reportingCurrency: "USD" as const, rates: [] };
const holdings = normalizeHoldings(STORY_HOLDINGS, [], "USD");
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({
    id: "rec_unsized",
    type: "reduce",
    title: "Trim Equity ETF A",
    rationale: "Fictional",
    relatedHoldingId: "h_story_equity",
    approvedByAdvisor: true,
    status: "approved",
    includeInPdf: true,
    createdAt: "2026-10-01T12:00:00Z",
    updatedAt: "2026-10-01T12:00:00Z",
    ...over,
  }) as Recommendation;
const value = (r: Recommendation, id = "h_story_equity") =>
  applyRecommendationsToProposed(holdings, [r], STORY_ACCOUNTS, fx).holdings.find((h) => h.id === id)!.reportingMarketValue;

describe("explicit sizing for value-changing recommendations", () => {
  for (const type of ["reduce", "reduce_concentration", "sell", "raise_cash"] as const) {
    it(`an unsized ${type} changes nothing and is reported as needing an amount`, () => {
      const r = rec({ type });
      const run = applyRecommendationsToProposed(holdings, [r], STORY_ACCOUNTS, fx);
      expect(run.holdings.find((h) => h.id === "h_story_equity")!.reportingMarketValue).toBe(60_000);
      expect(run.holdings.find((h) => h.id === "h_story_cash")!.reportingMarketValue).toBe(10_000);
      expect(run.blocked).toEqual([expect.objectContaining({ recommendationIds: ["rec_unsized"], cause: "unsized" })]);
      expect(run.blocked[0].reason).toMatch(/explicit amount/);
    });
  }

  it("an explicit 50% or a target value is applied as entered", () => {
    expect(value(rec({ actionAmount: 50, actionAmountUnit: "percent" }))).toBe(30_000);
    expect(value(rec({ actionAmount: 10_000 }))).toBe(50_000);
    expect(value(rec({ proposedValue: 45_000 }))).toBe(45_000);
    expect(value(rec({ type: "sell", actionAmount: 100, actionAmountUnit: "percent" }))).toBe(0);
  });

  it("the Recommendations preview shows no 50% figure for an unsized Reduce", () => {
    const p = previewRecommendation({ rec: rec({ approvedByAdvisor: false, status: "draft" }), holdings, recommendations: [], accounts: STORY_ACCOUNTS, fx, sourceDocuments: [] });
    expect(p.state).toBe("cannot_apply");
    expect(p.standalone?.applied).toBe(false);
    expect(p.warnings[0]).toMatchObject({ kind: "needs_amount" });
    expect(JSON.stringify(p)).not.toContain("30000");
  });

  it("readiness reports an unsized approved action as not executable", () => {
    expect(executionProblems({ holdings, accounts: STORY_ACCOUNTS, fx, actions: [rec({})] }).join(" ")).toMatch(/explicit amount/);
  });

  it("an advisory or allocation-neutral recommendation needs no amount", () => {
    const run = applyRecommendationsToProposed(holdings, [rec({ type: "tax_loss_harvest" }), rec({ id: "rec_adv", relatedHoldingId: undefined })], STORY_ACCOUNTS, fx);
    expect(run.blocked).toEqual([]);
  });

  it("a legacy evaluation (implicitSize) keeps the old sizes, for versions approved with them", () => {
    const run = applyRecommendationsToProposed(holdings, [rec({})], STORY_ACCOUNTS, fx, { implicitSize: true });
    expect(run.holdings.find((h) => h.id === "h_story_equity")!.reportingMarketValue).toBe(30_000);
    expect(run.blocked).toEqual([]);
  });
});
