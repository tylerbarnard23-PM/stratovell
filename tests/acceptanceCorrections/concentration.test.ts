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

// Codex review of e1b96e7 (P2): a new security the proposal buys is a proposed-only line with no holding behind it. Its
// reviewed identity (the candidate's identifier and the advisor's classification) decides what it groups with, so the
// same new security bought in two accounts is one combined exposure, as two holdings of one security already are.
describe("proposal concentration with newly proposed investments", () => {
  const funded = (a: Account, cashHoldingId: string): Account => ({ ...a, funding: { cashHoldingId, reserve: 0, reserveCurrency: "USD" } }) as Account;
  const buyNew = (id: string, accountId: string, amount: number): Recommendation =>
    rec({
      id,
      type: "buy",
      title: "Buy Fictional Harbor Works",
      actionAmount: amount,
      destination: {
        id: `dest_${id}`,
        name: "Fictional Harbor Works",
        assetClass: "equity",
        accountId,
        currency: "USD",
        candidate: {
          origin: "research",
          identifier: { type: "ticker", value: "ZZHW" },
          suggested: { assetClass: "equity" },
          review: { identifiedAt: T, reviewedAt: T, valuation: { price: 10, currency: "USD", asOf: "2026-11-30", source: "Fictional quote" }, classification: { source: "advisor", assetClass: "equity", securityType: "stock" } },
        },
      } as never,
    });

  it("adds the same new security bought in two accounts into one combined exposure", () => {
    const holdings = normalizeHoldings([...HOLDINGS, h("cash2", "a2", "Cash", "cash", 25_000, { assetType: "cash" })], [], "USD");
    const accounts = [funded(ACCOUNTS[0], "cash1"), funded(ACCOUNTS[1], "cash2")];
    const recs = [buyNew("rb1", "a1", 35_000), buyNew("rb2", "a2", 25_000)];
    const draft = { ...newWorkingDraft(T, recs.map((r) => r.id)), scopeAccountIds: null };
    const desk = evaluateDesk({ holdings, accounts, recommendations: recs, draft, fx, view: "draft" });
    expect(desk.blocked).toEqual([]);
    const s = concentrationSummary({ desk, holdings, classifications: [], recommendations: recs });
    // 35,000 + 25,000 of the 225,000 scope: larger than Acme Corp's two holdings (55,000).
    expect(s.exposure.after).toMatchObject({ name: "Fictional Harbor Works", value: 60_000, lines: 2, basis: "security" });
    expect(concentrationSentences(s).join(" ")).toContain("Fictional Harbor Works is the largest combined exposure at 26.7%");
  });
});

// Codex review of 6b97924 (P2): an in-scope investment with no value leaves the scope's total unknown, so no share of it
// and no largest holding is stated; the summary names what is unvalued instead.
describe("proposal concentration with an unvalued investment", () => {
  it("withholds the largest holding and its share while an in-scope investment is unvalued", () => {
    const holdings = normalizeHoldings([...HOLDINGS, h("eur", "a1", "Fictional Euro Fund", "equity", 50_000, { currency: "EUR", assetType: "etf" })], [], "USD");
    const draft = { ...newWorkingDraft(T, []), scopeAccountIds: null };
    const desk = evaluateDesk({ holdings, accounts: ACCOUNTS, recommendations: [], draft, fx, view: "draft" });
    expect(desk.unvalued.map((u) => u.id)).toContain("eur");
    const s = concentrationSummary({ desk, holdings, classifications: [] });
    expect(s.unvalued).toEqual([{ id: "eur", name: "Fictional Euro Fund" }]);
    const text = concentrationSentences(s).join(" ");
    expect(text).not.toMatch(/largest single holding,|% of the investment scope/);
    expect(text).toBe("Not available until every investment in the scope has a value: Fictional Euro Fund has none in USD yet, so the scope's total, its largest holding and their shares aren't known.");
  });
});

// COMPACT_CLIENT_PROPOSAL.md: the recorded wording defect ("Apple Inc., held in 1 holdings, together come to"). The
// largest exposure before the changes is one holding and a combined exposure is largest after them. Hand calculation:
// the fund is 60,000 of a 220,000 scope (27.3%); trimming it by 35,000 leaves 25,000 (11.4%); Acme Corp's two holdings
// (30,000 and 25,000) come to 55,000 (25.0%), and Acme Corp in Fictional Joint (30,000, 13.6%) is the largest holding.
describe("concentration wording v2 (executive-v4)", () => {
  const BIG_FUND = HOLDINGS.map((x) => (x.id === "fund" ? { ...x, nativeMarketValue: 60_000 } : x));
  function bigFund(recs: Recommendation[]) {
    const holdings = normalizeHoldings(BIG_FUND, [], "USD");
    const draft = { ...newWorkingDraft(T, recs.map((r) => r.id)), scopeAccountIds: null };
    const desk = evaluateDesk({ holdings, accounts: ACCOUNTS, recommendations: recs, draft, fx, view: "draft" });
    return concentrationSummary({ desk, holdings, classifications: [] });
  }
  const trim = [rec({ relatedHoldingId: "fund", actionAmount: 35_000 })];
  const HOLDING_SENTENCE =
    "The largest single holding is Fictional Total Market Fund at 27.3% of the investment scope now. After the proposed changes it is 11.4%, and Acme Corp (Fictional Joint) becomes the largest single holding at 13.6%.";

  it("keeps the earlier wording byte for byte by default, for documents of earlier versions", () => {
    expect(concentrationSentences(bigFund(trim))).toEqual([
      HOLDING_SENTENCE,
      "Fictional Total Market Fund, held in 1 holdings, together come to 27.3% of the investment scope now and 11.4% after the proposed changes, when Acme Corp is the largest combined exposure at 25.0%. These combined figures are not single holdings.",
    ]);
  });

  it("states a single holding once and names the combined exposure that becomes the largest", () => {
    expect(concentrationSentences(bigFund(trim), { grammar: "v2" })).toEqual([
      HOLDING_SENTENCE,
      "After the proposed changes the largest combined exposure is Acme Corp, at 25.0% of the investment scope across 2 holdings. This combined figure is not a single holding.",
    ]);
  });

  it("words an unchanged combined exposure as before, and never says 1 holdings", () => {
    const v1 = concentrationSentences(summary([]));
    const v2 = concentrationSentences(summary([]), { grammar: "v2" });
    expect(v2).toEqual(v1);
    for (const s of [bigFund([]), bigFund(trim), summary([])]) expect(concentrationSentences(s, { grammar: "v2" }).join(" ")).not.toMatch(/\b1 holdings\b|held in 1 holding, together/);
  });
});
