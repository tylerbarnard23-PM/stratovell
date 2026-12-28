import { describe, expect, it } from "vitest";
import type { Account, Holding, Recommendation } from "@/domain/types";
import type { SecurityClassification } from "@/domain/classification";
import { normalizeHoldings } from "@/engines/normalizationEngine";
import { evaluateDesk, newWorkingDraft } from "@/engines/allocationDesk";
import { concentrationSummary, concentrationSentences } from "@/engines/exposureEngine";

// ACCEPTANCE_CORRECTIONS.md finding 2: the largest holding before and after the whole proposal (standalone actions and
// linked groups alike), a different holding named when it becomes the largest, and one holding kept apart from the
// combined exposure to one issuer across holdings. Fictional household.

const T = "2026-12-01T00:00:00Z";
const acct = (id: string, name: string): Account => ({ id, name, type: "brokerage", baseCurrency: "USD", country: "US", asOf: "2026-11-30", createdAt: T, updatedAt: T });
const h = (id: string, accountId: string, assetName: string, assetClass: Holding["assetClass"], v: number, extra: Partial<Holding> = {}): Holding =>
  ({ id, accountId, assetName, assetClass, currency: "USD", country: "US", nativeMarketValue: v, valuationDate: "2026-11-30", valuationSource: { kind: "statement", asOf: "2026-11-30", confidence: "high" }, quoteType: "manual", priceFreshness: "manual", advisorVerification: "advisor_reviewed", dataQuality: [], createdAt: T, updatedAt: T, ...extra }) as Holding;
const ACCOUNTS = [acct("a1", "Fictional Joint"), acct("a2", "Fictional IRA")];
const HOLDINGS = [
  h("fund", "a1", "Fictional Total Market Fund", "equity", 40_000, { assetType: "etf", identifier: { type: "ticker", value: "FTMF" } }),
  h("acme1", "a1", "Acme Corp", "equity", 30_000, { assetType: "stock", identifier: { type: "ticker", value: "ACME" } }),
  h("acme2", "a2", "Acme Corp", "equity", 25_000, { assetType: "stock", identifier: { type: "ticker", value: "ACME" } }),
  h("acmebond", "a2", "Acme Corp 4% 2031", "fixed_income", 5_000, { assetType: "corporate_bond", identifier: { type: "cusip", value: "000000AA1" } }),
  h("cash1", "a1", "Cash", "cash", 100_000, { assetType: "cash" }),
];
const fx = { reportingCurrency: "USD" as const, rates: [] };
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ id: "r1", type: "reduce", title: "Trim the fund", rationale: "Fictional", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, ...over }) as Recommendation;

function summary(recs: Recommendation[], classifications: SecurityClassification[] = []) {
  const holdings = normalizeHoldings(HOLDINGS, [], "USD");
  const draft = { ...newWorkingDraft(T, recs.map((r) => r.id)), scopeAccountIds: null };
  const desk = evaluateDesk({ holdings, accounts: ACCOUNTS, recommendations: recs, draft, fx, view: "draft" });
  return concentrationSummary({ desk, holdings, classifications });
}

describe("proposal concentration", () => {
  it("names a different holding when it becomes the largest after a standalone recommendation", () => {
    const s = summary([rec({ relatedHoldingId: "fund", actionAmount: 30_000 })]);
    expect(s.holding.before).toMatchObject({ id: "fund", name: "Fictional Total Market Fund", value: 40_000 });
    expect(s.holding.after).toMatchObject({ id: "acme1", value: 30_000, accountName: "Fictional Joint" });
    expect(s.holding.changed).toBe(true);
    expect(s.holding.formerAfterPct).toBeCloseTo(5, 6); // the fund falls to 10,000 of 200,000
    const text = concentrationSentences(s).join(" ");
    expect(text).toContain("Fictional Total Market Fund");
    expect(text).toContain("Acme Corp");
    expect(text).toMatch(/becomes the largest/);
  });

  it("counts cash as neither the largest holding nor an exposure", () => {
    const s = summary([]);
    expect(s.holding.before?.id).toBe("fund");
    expect(s.exposure.before?.name).not.toBe("Cash");
  });

  it("keeps one holding apart from the same security held in two accounts", () => {
    const s = summary([]);
    expect(s.holding.before).toMatchObject({ id: "fund", value: 40_000 });
    expect(s.exposure.before).toMatchObject({ name: "Acme Corp", value: 55_000, lines: 2, basis: "security" });
    expect(concentrationSentences(s).join(" ")).toMatch(/held in 2 holdings/);
  });

  it("combines a recorded issuer's stock and bond, never a fund", () => {
    const acme = (key: string, securityType: SecurityClassification["securityType"]) =>
      ({ key, securityType, assetClass: securityType === "stock" ? "equity" : "fixed_income", issuerName: "ACME CORP", identifiers: { cik: "0000000001" } }) as unknown as SecurityClassification;
    const s = summary([], [acme("ticker:ACME", "stock"), acme("cusip:000000AA1", "corporate_bond")]);
    expect(s.exposure.before).toMatchObject({ value: 60_000, lines: 3, basis: "issuer" });
  });

  it("includes linked groups and standalone actions together, from the same evaluator", () => {
    const sell = rec({ id: "g1", relatedHoldingId: "acme1", actionAmount: 30_000, type: "sell" });
    const alone = rec({ id: "r2", relatedHoldingId: "fund", actionAmount: 35_000 });
    const s = summary([sell, alone]);
    expect(s.holding.after).toMatchObject({ id: "acme2", value: 25_000 });
    expect(s.exposure.after).toMatchObject({ name: "Acme Corp", value: 25_000, lines: 1 });
  });

  it("says the largest holding is unchanged when nothing moves it", () => {
    const s = summary([rec({ relatedHoldingId: "acme2", actionAmount: 5_000 })]);
    expect(s.holding.changed).toBe(false);
    expect(concentrationSentences(s)[0]).toMatch(/^The largest single holding, Fictional Total Market Fund, is 20\.0% of the investment scope now and 20\.0% after/);
  });
});
