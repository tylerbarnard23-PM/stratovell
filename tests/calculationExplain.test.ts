import { beforeEach, describe, expect, it, vi } from "vitest";
import { nothingSaved } from "./support/sampleRecommendations";
import type { Account, Holding } from "@/domain/types";

// "How calculated" (docs/FINANCIAL_CALCULATION_STANDARD.md §5, docs/roadmap/COMPACT_CLIENT_PROPOSAL.md §4). Every
// expected figure below was calculated by hand before the engine was written (Case A and Case B of the validation
// plan); none is read back from the implementation. The explanation formats the comparison engine's own output: the
// last test checks it never disagrees with that output.
//
// Case A, the fictional Marlow household, values dated 15 December 2026, EUR/USD 1.10 dated 15 December 2026:
//   Brokerage (USD): Total Market Fund 600,000 equity, Apple Inc. 200,000 equity, Bond Fund 150,000 fixed income,
//                    cash 50,000 (reserve 40,000)
//   IRA (USD):       Bond Fund (IRA) 250,000 fixed income, cash 30,000
//   Euro Account:    European Equity Fund 100,000 EUR = 110,000 USD
//   Targets 60 / 35 / 5. Scenario "Rebalance": reduce Apple Inc. by 100,000, increase Bond Fund by 90,000.
//   Total 1,390,000. Current 910,000 / 400,000 / 80,000 = 65.4676% / 28.7770% / 5.7554%.
//   Proposed 810,000 / 490,000 / 90,000 = 58.2734% / 35.2518% / 6.4748%.
//   Drift −1.7266 / +0.2518 / +1.4748 points; distance to target 1.7266 (current 6.2230).
//   Bought 90,000, sold 100,000, change in cash +10,000. Brokerage cash 60,000 against a 40,000 reserve: headroom 20,000.
// Case B: no EUR/USD rate. Valued 1,280,000; current 62.5 / 31.25 / 6.25; proposed 54.6875 / 38.28125 / 7.03125 (of
//   the valued holdings); drift and distance withheld.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("./support/liveStore")).liveCreate }));

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
  return s;
});

const NOW = "2026-12-29T12:00:00Z";
const DATE = "2026-12-15";

async function load() {
  nothingSaved();
  return {
    ...(await import("@/store/useStore")),
    ...(await import("@/engines/allocationDesk")),
    ...(await import("@/engines/scenarioComparison")),
    ...(await import("@/engines/normalizationEngine")),
    ...(await import("@/engines/calculationExplain")),
  };
}
type M = Awaited<ReturnType<typeof load>>;

beforeEach(() => {
  vi.resetModules();
  storage.clear();
});

const acct = (a: Pick<Account, "id" | "name" | "type"> & Partial<Account>): Account => ({ baseCurrency: "USD", country: "US", asOf: DATE, createdAt: NOW, updatedAt: NOW, ...a });
const holding = (h: Pick<Holding, "id" | "accountId" | "assetName" | "assetClass" | "nativeMarketValue"> & Partial<Holding>): Holding => ({
  currency: "USD",
  country: "US",
  valuationDate: DATE,
  valuationSource: { kind: "statement", asOf: DATE, confidence: "high", note: "Fictional Marlow household" },
  quoteType: "manual",
  priceFreshness: "manual",
  advisorVerification: "advisor_reviewed",
  dataQuality: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...h,
});

const EUR_USD = { base: "EUR" as const, quote: "USD" as const, rate: 1.1, asOf: DATE, source: "Manual" as const };

function marlow(m: M, opts: { eurRate: boolean }) {
  m.useAtlasStore.getState().startNewClient();
  m.useAtlasStore.setState({
    client: { ...m.useAtlasStore.getState().client, fullName: "Marlow Household (fictional)", proposalOutputCurrency: "USD" },
    accounts: [
      acct({ id: "acc_brk", name: "Marlow Brokerage", type: "brokerage", taxTreatment: { value: "taxable", reviewedAt: NOW } }),
      acct({ id: "acc_ira", name: "Marlow IRA", type: "ira_traditional", taxTreatment: { value: "tax_deferred", reviewedAt: NOW } }),
      acct({ id: "acc_eur", name: "Marlow Euro Account", type: "brokerage", baseCurrency: "EUR", country: "DE", taxTreatment: { value: "taxable", reviewedAt: NOW } }),
    ],
    holdings: [
      holding({ id: "h_tm", accountId: "acc_brk", assetName: "Total Market Fund", assetClass: "equity", assetType: "etf", nativeMarketValue: 600_000 }),
      holding({ id: "h_aapl", accountId: "acc_brk", assetName: "Apple Inc.", assetClass: "equity", assetType: "stock", nativeMarketValue: 200_000 }),
      holding({ id: "h_bond", accountId: "acc_brk", assetName: "Bond Fund", assetClass: "fixed_income", assetType: "etf", nativeMarketValue: 150_000 }),
      holding({ id: "h_cash", accountId: "acc_brk", assetName: "Brokerage cash", assetClass: "cash", assetType: "cash", nativeMarketValue: 50_000 }),
      holding({ id: "h_ira_bond", accountId: "acc_ira", assetName: "Bond Fund (IRA)", assetClass: "fixed_income", assetType: "etf", nativeMarketValue: 250_000 }),
      holding({ id: "h_ira_cash", accountId: "acc_ira", assetName: "IRA cash", assetClass: "cash", assetType: "cash", nativeMarketValue: 30_000 }),
      holding({ id: "h_eu", accountId: "acc_eur", assetName: "European Equity Fund", assetClass: "equity", assetType: "mutual_fund", nativeMarketValue: 100_000, currency: "EUR", country: "DE" }),
    ],
    fxRates: opts.eurRate ? [EUR_USD] : [],
    recommendations: [],
  });
  const st = m.useAtlasStore.getState();
  st.setDraftScope(["acc_brk", "acc_ira", "acc_eur"]);
  st.setDraftTarget("equity", 60);
  st.setDraftTarget("fixed_income", 35);
  st.setDraftTarget("cash", 5);
  st.setAccountFunding("acc_brk", { cashHoldingId: "h_cash", reserve: 40_000, reserveCurrency: "USD" });
  st.renameActiveDraft("Rebalance");
  const h = (id: string) => m.useAtlasStore.getState().holdings.find((x) => x.id === id)!;
  st.addDraftEdit(m.positionEditRecommendation({ holding: h("h_aapl"), kind: "reduce", amount: 100_000, reportingCurrency: "USD", id: "rec_trim_aapl", now: NOW }));
  m.useAtlasStore.getState().addDraftEdit(m.positionEditRecommendation({ holding: h("h_bond"), kind: "increase", amount: 90_000, reportingCurrency: "USD", id: "rec_add_bond", now: NOW }));
}

function compare(m: M) {
  const s = m.useAtlasStore.getState();
  return m.compareScenarios({
    holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"),
    accounts: s.accounts,
    recommendations: s.recommendations,
    drafts: [s.workingDraft, ...s.alternatives],
    fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(NOW) },
    fxRates: s.fxRates,
    client: s.client,
    snapshots: s.snapshots,
  });
}

function explained(m: M) {
  const c = compare(m);
  const g = m.explainScopeGroup(c, c.groups[0].key);
  const of = (key: string) => g.explanations.find((e) => e.key === key)!;
  const row = (key: string, label: string) => of(key).rows.find((r) => r.label === label)!.cells;
  return { c, g, of, row };
}

describe("How calculated: the Marlow household in two currencies (Case A)", () => {
  it("names the columns: the current portfolio, then each scenario of the scope", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    expect(explained(m).g.columns).toEqual(["Current portfolio", "Rebalance"]);
  });

  it("scope value: the accounts, the conversion of the euro fund at its dated rate, and the value dates", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { of, row } = explained(m);
    expect(of("value").formula).toBe("The sum of the market value of every holding in the investment scope, each converted to USD at its own dated rate.");
    expect(row("value", "Investment scope value")).toEqual(["$1,390,000", "$1,390,000"]);
    const notes = of("value").notes.join(" ");
    expect(notes).toContain("Accounts: Marlow Brokerage, Marlow IRA and Marlow Euro Account.");
    expect(notes).toContain("Values dated Dec 15, 2026.");
    expect(notes).toContain("EUR to USD at 1.1, dated Dec 15, 2026.");
  });

  it("allocation: each class's value over the scope value", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { of, row } = explained(m);
    expect(of("allocation").formula).toBe("Asset class weight = the class's value ÷ the investment scope value × 100.");
    expect(row("allocation", "Equity")).toEqual(["$910,000 ÷ $1,390,000 = 65.47%", "$810,000 ÷ $1,390,000 = 58.27%"]);
    expect(row("allocation", "Fixed Income")).toEqual(["$400,000 ÷ $1,390,000 = 28.78%", "$490,000 ÷ $1,390,000 = 35.25%"]);
    expect(row("allocation", "Cash & Equivalents")).toEqual(["$80,000 ÷ $1,390,000 = 5.76%", "$90,000 ÷ $1,390,000 = 6.47%"]);
  });

  it("drift: the proposed weight less the target, and the distance to target as half the sum of the gaps", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { of, row } = explained(m);
    expect(of("drift").formula).toBe(
      "Drift = the class's proposed weight − its target weight, in percentage points. Distance to target = half the sum of every class's drift, ignoring its sign."
    );
    expect(row("drift", "Equity")).toEqual([null, "58.27% − 60.00% = −1.73 pts"]);
    expect(row("drift", "Fixed Income")).toEqual([null, "35.25% − 35.00% = +0.25 pts"]);
    expect(row("drift", "Cash & Equivalents")).toEqual([null, "6.47% − 5.00% = +1.47 pts"]);
    // The distance is against each scenario's own targets, so it is stated in the scenario's column, with its value before the actions.
    expect(row("drift", "Distance to target")).toEqual([null, "1.73 pts (6.22 pts before its actions)"]);
  });

  it("transactions: gross purchases and sales, and the net change in cash", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { of, row } = explained(m);
    expect(of("transactions").formula).toBe(
      "Bought and sold are gross: every applied purchase and sale of an investment in the scope, before netting. Change in cash = proposed cash − current cash."
    );
    expect(row("transactions", "Bought")).toEqual([null, "$90,000"]);
    expect(row("transactions", "Sold")).toEqual([null, "$100,000"]);
    expect(row("transactions", "Change in cash")).toEqual([null, "$80,000 → $90,000 = +$10,000"]);
  });

  it("reserves and the planned withdrawal: cash against the reserve, and the funding the evaluator found", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    m.useAtlasStore.getState().setDiscoveryAnswer("liquidity", { need: "planned", amount: 30_000, currency: "USD", timing: "within_1_year" });
    m.useAtlasStore.getState().recordDiscoveryReview();
    const { c, of, row } = explained(m);
    expect(row("liquidity", "Marlow Brokerage reserve")).toEqual(["$50,000 − $40,000 reserve = $10,000 headroom", "$60,000 − $40,000 reserve = $20,000 headroom"]);
    // PR214_CORRECTIONS.md §2: recorded cash, and the scenario's cash after its unapproved actions (a simulation).
    expect(row("liquidity", "Cash in scope")).toEqual(["$80,000 (recorded)", "$90,000 (simulated)"]);
    expect(row("liquidity", "Planned withdrawal")[1]).toBe(c.shared.withdrawal);
    expect(row("liquidity", "Funding")[1]).toBe(c.scenarios[0].liquidity.message);
    expect(of("liquidity").notes.join(" ")).toContain("A scenario's cash is after its applied actions: after approved actions when every one is approved, simulated when some are not.");
  });

  it("agrees with the comparison engine's own figures (no second calculation)", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { c } = explained(m);
    const g = c.groups[0];
    const s = c.scenarios[0];
    // The engine's unrounded values match the hand calculation; the explanation above shows them rounded.
    expect(g.current.total).toBeCloseTo(1_390_000, 6);
    expect(s.after.rows.find((r) => r.assetClass === "equity")!.pct).toBeCloseTo(58.2734, 4);
    expect(s.after.rows.find((r) => r.assetClass === "equity")!.driftPts).toBeCloseTo(-1.7266, 4);
    expect(s.model.offModel).toBeCloseTo(1.7266, 4);
    expect(s.model.currentOffModel).toBeCloseTo(6.223, 4);
    // Invariants: weights sum to 100, drifts to 0, and bought − sold = −(change in cash).
    expect(s.after.rows.reduce((a, r) => a + (r.pct ?? 0), 0)).toBeCloseTo(100, 9);
    expect(s.after.rows.reduce((a, r) => a + (r.driftPts ?? 0), 0)).toBeCloseTo(0, 9);
    expect(s.transactions.purchases - s.transactions.sales).toBeCloseTo(-s.transactions.netCash, 9);
  });
});

describe("How calculated for two scenarios with their own targets", () => {
  // Hand calculation: "Bond add" buys 30,000 of Bond Fund from the brokerage's cash, with targets 50 / 40 / 10.
  // Equity 910,000 = 65.4676%, fixed income 430,000 = 30.9353%, cash 50,000 = 3.5971% of 1,390,000.
  // Drift +15.4676 / −9.0647 / −6.4029; distance 15.4676. Before its actions: 15.4676 / −11.2230 / −4.2446, distance 15.4676.
  // Brokerage cash 50,000 − 30,000 = 20,000 against the 40,000 reserve: 20,000 short.
  it("states each scenario against its own targets and shows a reserve shortfall", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const st = m.useAtlasStore.getState();
    st.duplicateDraft("Bond add", { withActions: false });
    const s2 = m.useAtlasStore.getState();
    s2.setDraftTarget("equity", 50);
    s2.setDraftTarget("fixed_income", 40);
    s2.setDraftTarget("cash", 10);
    const bond = m.useAtlasStore.getState().holdings.find((x) => x.id === "h_bond")!;
    m.useAtlasStore.getState().addDraftEdit(m.positionEditRecommendation({ holding: bond, kind: "increase", amount: 30_000, reportingCurrency: "USD", id: "rec_bond_add", now: NOW }));
    const { g, row } = explained(m);
    const at = (name: string) => g.columns.indexOf(name);
    expect(g.columns).toHaveLength(3);
    expect(row("allocation", "Fixed Income")[at("Bond add")]).toBe("$430,000 ÷ $1,390,000 = 30.94%");
    expect(row("drift", "Equity")[at("Bond add")]).toBe("65.47% − 50.00% = +15.47 pts");
    expect(row("drift", "Equity")[at("Rebalance")]).toBe("58.27% − 60.00% = −1.73 pts");
    expect(row("drift", "Distance to target")[at("Bond add")]).toBe("15.47 pts (15.47 pts before its actions)");
    expect(row("drift", "Distance to target")[at("Rebalance")]).toBe("1.73 pts (6.22 pts before its actions)");
    expect(row("transactions", "Change in cash")[at("Bond add")]).toBe("$80,000 → $50,000 = −$30,000");
    expect(row("liquidity", "Marlow Brokerage reserve")[at("Bond add")]).toBe("$20,000 − $40,000 reserve = $20,000 short");
  });
});

describe("How calculated with a missing rate (Case B)", () => {
  it("states the valued scope, names what is left out, and withholds drift and distance", async () => {
    const m = await load();
    marlow(m, { eurRate: false });
    const { of, row } = explained(m);
    expect(row("value", "Investment scope value")).toEqual(["$1,280,000 (valued holdings only)", "$1,280,000 (valued holdings only)"]);
    expect(of("value").notes.join(" ")).toContain("Not valued, so left out of every figure: European Equity Fund (EUR 100,000; no EUR to USD exchange rate).");
    expect(row("allocation", "Equity")).toEqual(["$800,000 ÷ $1,280,000 = 62.50%", "$700,000 ÷ $1,280,000 = 54.69%"]);
    expect(row("allocation", "Fixed Income")).toEqual(["$400,000 ÷ $1,280,000 = 31.25%", "$490,000 ÷ $1,280,000 = 38.28%"]);
    expect(row("allocation", "Cash & Equivalents")).toEqual(["$80,000 ÷ $1,280,000 = 6.25%", "$90,000 ÷ $1,280,000 = 7.03%"]);
    expect(of("allocation").notes.join(" ")).toContain("These are shares of the valued holdings only.");
    expect(row("drift", "Equity")).toEqual([null, "Withheld"]);
    expect(row("drift", "Distance to target")).toEqual([null, "Withheld"]);
    expect(of("drift").notes.join(" ")).toContain("Drift and distance to target are withheld while a holding in the scope has no value: European Equity Fund.");
  });
});

describe("the How calculated disclosure", () => {
  it("is closed until asked for and shows the five explanations with their actual inputs", async () => {
    const m = await load();
    marlow(m, { eurRate: true });
    const { g } = explained(m);
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HowCalculated } = await import("@/components/proposal/HowCalculated");
    const html = renderToStaticMarkup(React.createElement(HowCalculated, { explanation: g }));
    expect(html).toMatch(/^<details(?![^>]*\bopen\b)[^>]*data-testid="sc-how-calculated"/);
    expect(html).toContain("How these figures are calculated");
    expect([...html.matchAll(/data-explanation="(\w+)"/g)].map((x) => x[1])).toEqual(["value", "allocation", "drift", "transactions", "liquidity"]);
    expect(html).toContain("$810,000 ÷ $1,390,000 = 58.27%");
    expect(html).toContain("EUR to USD at 1.1, dated Dec 15, 2026.");
  });
});
