import { describe, expect, it } from "vitest";
import type { Account, FxRate, Holding, Recommendation } from "@/domain/types";
import { normalizeHoldings } from "@/engines/normalizationEngine";
import { applyRecommendationsToProposed, applyWithActionRecord, type FxContext } from "@/engines/proposalEngine";
import { executionProblems, newWorkingDraft, positionEditRecommendation, previewDraftEdit } from "@/engines/allocationDesk";
import { previewRecommendation } from "@/engines/recommendationPreview";
import { SEED_HOLDINGS } from "@/data/seedHoldings";
import { SEED_ACCOUNTS } from "@/data/seedAccounts";
import { SEED_FX_RATES } from "@/data/seedFxRates";

// Issue #216 A1 (docs/roadmap/POST_215_CORRECTIONS.md): a sale larger than the holding is refused, never resized. Every
// expected value below was worked out by hand from the raw fixture inputs, not produced by the engines.

const NOW = "2027-01-02T12:00:00Z";
const USD: FxContext = { reportingCurrency: "USD", rates: SEED_FX_RATES };
const valueOf = (hs: Holding[], id: string) => {
  const h = hs.find((x) => x.id === id) as (Holding & { valuation?: { reportingValue?: number | null } }) | undefined;
  return h?.valuation?.reportingValue ?? h?.nativeMarketValue ?? null;
};

function rec(patch: Partial<Recommendation> & Pick<Recommendation, "id" | "type">): Recommendation {
  return {
    title: patch.id,
    currency: "USD",
    rationale: "",
    priority: "medium",
    status: "approved",
    includeInPdf: true,
    approvedByAdvisor: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}

describe("Harrow sample: Apple USD 941,556, brokerage cash USD 184,200", () => {
  const holdings = normalizeHoldings(SEED_HOLDINGS, SEED_FX_RATES, "USD");
  const apple = holdings.find((h) => h.id === "h_aapl")!;
  const sale = (amount: number, id = "rec_reduce") =>
    positionEditRecommendation({ holding: apple, kind: "reduce", amount, reportingCurrency: "USD", id, now: NOW });
  const approved = (r: Recommendation) => ({ ...r, approvedByAdvisor: true, status: "approved" as const });

  it("the fixture is what the issue describes", () => {
    expect(valueOf(holdings, "h_aapl")).toBeCloseTo(941_556, 6);
    expect(valueOf(holdings, "h_cash_brokerage")).toBe(184_200);
  });

  it("a Reduce of USD 1,000,000 leaves Apple and cash unchanged and is reported as blocked", () => {
    const out = applyRecommendationsToProposed(holdings, [approved(sale(1_000_000))], SEED_ACCOUNTS, USD);
    expect(valueOf(out.holdings, "h_aapl")).toBeCloseTo(941_556, 6);
    expect(valueOf(out.holdings, "h_cash_brokerage")).toBe(184_200);
    const blocked = out.blocked.filter((b) => b.recommendationIds.includes("rec_reduce"));
    expect(blocked).toHaveLength(1);
    expect(blocked[0].cause).toBe("oversized");
    expect(blocked[0].reason).toBe("Selling USD 1,000,000 of Apple Inc. is more than the USD 941,556 it holds at that point, so it can't be carried out as entered.");
  });

  it("the refused sale has no applied record, so it moves no proceeds anywhere", () => {
    const out = applyWithActionRecord(holdings, [approved(sale(1_000_000))], SEED_ACCOUNTS, USD);
    expect(out.applied.filter((a) => a.recommendationId === "rec_reduce")).toEqual([]);
    const total = (hs: Holding[]) => hs.reduce((s, h) => s + (valueOf(hs, h.id) ?? 0), 0);
    expect(total(out.holdings)).toBeCloseTo(total(holdings), 6);
  });

  it("a Reduce of USD 50,000 moves exactly 50,000 into the account's cash", () => {
    const out = applyRecommendationsToProposed(holdings, [approved(sale(50_000))], SEED_ACCOUNTS, USD);
    expect(valueOf(out.holdings, "h_aapl")).toBeCloseTo(891_556, 6);
    expect(valueOf(out.holdings, "h_cash_brokerage")).toBeCloseTo(234_200, 6);
    expect(out.blocked).toEqual([]);
  });

  it("an amount within half a cent of the holding is a full exit of its value", () => {
    const out = applyRecommendationsToProposed(holdings, [approved(sale(941_556.004))], SEED_ACCOUNTS, USD);
    expect(valueOf(out.holdings, "h_aapl")).toBe(0);
    expect(valueOf(out.holdings, "h_cash_brokerage")).toBeCloseTo(1_125_756, 6);
  });

  it("one cent more than the holding is refused", () => {
    const out = applyRecommendationsToProposed(holdings, [approved(sale(941_556.01))], SEED_ACCOUNTS, USD);
    expect(valueOf(out.holdings, "h_aapl")).toBeCloseTo(941_556, 6);
    expect(valueOf(out.holdings, "h_cash_brokerage")).toBe(184_200);
    expect(out.blocked.map((b) => b.cause)).toEqual(["oversized"]);
  });

  it("the position-edit preview shows no cash movement and the reason", () => {
    const p = previewDraftEdit({ holdings, accounts: SEED_ACCOUNTS, recommendations: [], draft: newWorkingDraft(NOW), candidate: sale(1_000_000), fx: USD });
    expect(p.applied).toBe(false);
    expect(p.position.after).toBeCloseTo(941_556, 6);
    expect(p.cash).toEqual([]);
    expect(p.blocked.map((b) => b.reason)).toEqual(["Selling USD 1,000,000 of Apple Inc. is more than the USD 941,556 it holds at that point, so it can't be carried out as entered."]);
  });

  it("the recommendation preview can't apply it and names the reason", () => {
    const p = previewRecommendation({ rec: sale(1_000_000), holdings, recommendations: [], accounts: SEED_ACCOUNTS, fx: USD, sourceDocuments: [] });
    expect(p.state).toBe("cannot_apply");
    expect(p.standalone?.cash).toEqual([]);
    expect(p.warnings[0]).toMatchObject({ kind: "oversized", blocksFinal: true });
    expect(p.warnings[0].message).toMatch(/more than the USD 941,556 it holds/);
  });

  it("readiness and Add report it once", () => {
    const problems = executionProblems({ holdings, accounts: SEED_ACCOUNTS, fx: USD, actions: [approved(sale(1_000_000))] });
    expect(problems).toEqual(["Selling USD 1,000,000 of Apple Inc. is more than the USD 941,556 it holds at that point, so it can't be carried out as entered."]);
  });
});

describe("simple fictional account: E 100,000, G 50,000, cash 10,000 (USD)", () => {
  const RATES: FxRate[] = [
    { base: "USD", quote: "USD", rate: 1, asOf: "2026-12-31T00:00:00Z", source: "ECB" },
    { base: "EUR", quote: "USD", rate: 1.085, asOf: "2026-12-31T00:00:00Z", source: "ECB" },
  ];
  const FX: FxContext = { reportingCurrency: "USD", rates: RATES };
  const line = (id: string, assetClass: Holding["assetClass"], value: number): Holding => ({
    id,
    accountId: "acc_simple",
    assetName: id === "h_e" ? "Equity E" : id === "h_g" ? "Equity G" : "Cash C",
    assetType: assetClass === "cash" ? "cash" : "etf",
    assetClass,
    currency: "USD",
    nativeMarketValue: value,
    liquidity: assetClass === "cash" ? "cash" : "daily",
    valuationDate: "2026-12-31",
    valuationSource: { kind: "statement", asOf: "2026-12-31", confidence: "high" },
    dataQuality: [],
    advisorVerification: "advisor_reviewed",
    createdAt: NOW,
    updatedAt: NOW,
  });
  const ACCOUNTS: Account[] = [{ id: "acc_simple", name: "Simple account", type: "brokerage", baseCurrency: "USD", createdAt: NOW, updatedAt: NOW }];
  const holdings = normalizeHoldings([line("h_e", "equity", 100_000), line("h_g", "equity", 50_000), line("h_c", "cash", 10_000)], RATES, "USD");
  const sell = (id: string, amount: number, unit: "amount" | "percent" = "amount", holding = "h_e", currency = "USD") =>
    rec({ id, type: "sell", relatedHoldingId: holding, relatedAccountId: "acc_simple", actionAmount: amount, actionAmountUnit: unit, currency });
  const buy = (id: string, amount: number, holding: string) => rec({ id, type: "buy", relatedHoldingId: holding, relatedAccountId: "acc_simple", actionAmount: amount, actionAmountUnit: "amount" });
  const run = (recs: Recommendation[]) => {
    const out = applyRecommendationsToProposed(holdings, recs, ACCOUNTS, FX);
    return { e: valueOf(out.holdings, "h_e"), g: valueOf(out.holdings, "h_g"), c: valueOf(out.holdings, "h_c"), refused: out.blocked.flatMap((b) => b.recommendationIds), out };
  };
  const total = (r: ReturnType<typeof run>) => (r.e ?? 0) + (r.g ?? 0) + (r.c ?? 0);

  it.each([
    ["sell E 110,000", [sell("s1", 110_000)], 100_000, 50_000, 10_000, ["s1"]],
    ["sell E 100,000", [sell("s1", 100_000)], 0, 50_000, 110_000, []],
    ["sell E 100%", [sell("s1", 100, "percent")], 0, 50_000, 110_000, []],
    ["sell E 150%", [sell("s1", 150, "percent")], 100_000, 50_000, 10_000, ["s1"]],
    ["buy E 20,000 then sell E 110,000", [buy("b1", 20_000, "h_e"), sell("s1", 110_000)], 10_000, 50_000, 100_000, []],
    ["sell E 80,000 then sell E 30,000", [sell("s1", 80_000), sell("s2", 30_000)], 20_000, 50_000, 90_000, ["s2"]],
    ["sell E 110,000 and buy G 5,000", [sell("s1", 110_000), buy("b1", 5_000, "h_g")], 100_000, 55_000, 5_000, ["s1"]],
    ["sell E EUR 100,000 (USD 108,500)", [sell("s1", 100_000, "amount", "h_e", "EUR")], 100_000, 50_000, 10_000, ["s1"]],
    ["sell E EUR 90,000 (USD 97,650)", [sell("s1", 90_000, "amount", "h_e", "EUR")], 2_350, 50_000, 107_650, []],
  ] as const)("%s", (_name, recs, e, g, c, refused) => {
    const r = run([...recs]);
    expect(r.e).toBeCloseTo(e, 6);
    expect(r.g).toBeCloseTo(g, 6);
    expect(r.c).toBeCloseTo(c, 6);
    expect(r.refused).toEqual([...refused]);
    expect(total(r)).toBeCloseTo(160_000, 6);
  });

  it("the second of two sales is refused with the ordered-replay wording", () => {
    const r = run([sell("s1", 80_000), sell("s2", 30_000)]);
    expect(r.out.blocked).toHaveLength(1);
    expect(r.out.blocked[0]).toMatchObject({ cause: "oversized", recommendationIds: ["s2"] });
    expect(r.out.blocked[0].reason).toBe("Selling USD 30,000 of Equity E is more than the USD 20,000 it holds at that point, after the actions on it before this one, so it can't be carried out as entered.");
  });

  it("an amount entered in another currency names what was entered", () => {
    const r = run([sell("s1", 100_000, "amount", "h_e", "EUR")]);
    expect(r.out.blocked[0].reason).toBe("Selling USD 108,500 (entered as EUR 100,000) of Equity E is more than the USD 100,000 it holds at that point, so it can't be carried out as entered.");
  });

  it("a linked replacement with an oversized sale is still left out whole", () => {
    const link = { groupId: "grp_1" } as Recommendation["linked"];
    const r = run([{ ...sell("s1", 110_000), linked: link }, { ...buy("b1", 110_000, "h_g"), linked: link }]);
    expect([r.e, r.g, r.c]).toEqual([100_000, 50_000, 10_000]);
    expect(r.refused.sort()).toEqual(["b1", "s1"]);
  });
});
