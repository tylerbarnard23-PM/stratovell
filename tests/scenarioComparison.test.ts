import { beforeEach, describe, expect, it, vi } from "vitest";
import { nothingSaved } from "./support/sampleRecommendations";
import type { Account, Holding, Recommendation } from "@/domain/types";

// docs/roadmap/SCENARIO_COMPARISON.md: named scenarios compared side by side, every figure from the one evaluator, with
// differing scopes, missing values, reserve shortfalls and left-out units stated, and nothing approved by comparing or
// choosing. Fictional household only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("./support/liveStore")).liveCreate }));
const pushed = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal/compare", useRouter: () => ({ replace() {}, push: (u: string) => void pushed.push(u), prefetch() {} }) }));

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
    ...(await import("@/engines/keepOrMove")),
    ...(await import("@/engines/normalizationEngine")),
    ...(await import("@/engines/complianceEngine")),
    ...(await import("@/engines/workspaceBackup")),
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
  valuationSource: { kind: "statement", asOf: DATE, confidence: "high", note: "Fictional Linden household" },
  quoteType: "manual",
  priceFreshness: "manual",
  advisorVerification: "advisor_reviewed",
  dataQuality: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...h,
});

const ACCOUNTS: Account[] = [
  acct({ id: "acc_brk", name: "Linden Brokerage", type: "brokerage", taxTreatment: { value: "taxable", reviewedAt: NOW } }),
  acct({ id: "acc_ira", name: "Linden IRA", type: "ira_traditional", taxTreatment: { value: "tax_deferred", reviewedAt: NOW } }),
];
const HOLDINGS: Holding[] = [
  holding({ id: "h_eq", accountId: "acc_brk", assetName: "Equity ETF A", assetClass: "equity", assetType: "etf", nativeMarketValue: 60_000 }),
  holding({ id: "h_bd", accountId: "acc_brk", assetName: "Bond ETF A", assetClass: "fixed_income", assetType: "etf", nativeMarketValue: 30_000, costBasis: 28_000 }),
  holding({ id: "h_cash", accountId: "acc_brk", assetName: "Brokerage cash", assetClass: "cash", assetType: "cash", nativeMarketValue: 10_000 }),
  holding({ id: "h_ira_eq", accountId: "acc_ira", assetName: "Global Equity Fund", assetClass: "equity", assetType: "mutual_fund", nativeMarketValue: 40_000 }),
  holding({ id: "h_ira_cash", accountId: "acc_ira", assetName: "IRA cash", assetClass: "cash", assetType: "cash", nativeMarketValue: 5_000 }),
];

function household(m: M) {
  m.useAtlasStore.getState().startNewClient();
  m.useAtlasStore.setState({
    client: { ...m.useAtlasStore.getState().client, fullName: "Linden Household (fictional)", proposalOutputCurrency: "USD" },
    accounts: ACCOUNTS,
    holdings: HOLDINGS,
    recommendations: [],
  });
  const st = m.useAtlasStore.getState();
  st.setDraftScope(["acc_brk", "acc_ira"]);
  st.setDraftTarget("equity", 50);
  st.setDraftTarget("fixed_income", 40);
  st.setDraftTarget("cash", 10);
  st.setAccountFunding("acc_brk", { cashHoldingId: "h_cash", reserve: 5_000, reserveCurrency: "USD" });
}

const h = (m: M, id: string) => m.useAtlasStore.getState().holdings.find((x) => x.id === id)!;
const edit = (m: M, id: string, holdingId: string, kind: "reduce" | "increase" | "exit", amount?: number) =>
  m.positionEditRecommendation({ holding: h(m, holdingId), kind, amount, reportingCurrency: "USD", id, now: NOW });
const replace = (m: M, tag: string, sell: number, buy: number) =>
  m.replacementRecommendations({ holding: h(m, "h_eq"), sellAmount: sell, buyAmount: buy, destination: { id: "dest_bond_b", name: "Bond ETF B", assetClass: "fixed_income" }, currency: "USD", ids: { sell: `rec_sell_${tag}`, buy: `rec_buy_${tag}`, group: `grp_${tag}` }, now: NOW });

/** Keep current (no actions), Reallocation (sell 25k equity into a new bond fund) and Liquidity (raise 15k of cash from bonds). */
function threeScenarios(m: M) {
  household(m);
  const st = m.useAtlasStore.getState();
  st.renameActiveDraft("Keep current");
  st.duplicateDraft("Reallocation", { withActions: false });
  st.addDraftEdit(replace(m, "r", 25_000, 25_000));
  st.duplicateDraft("Liquidity", { withActions: false });
  st.addDraftEdit(edit(m, "rec_raise", "h_bd", "reduce", 15_000));
}

/**
 * Three scenarios where the IRA is valued on 1 December, partly in EUR, and the brokerage on 15 December in USD.
 * Liquidity covers the brokerage only and adds a purchase entered in GBP; the IRA keeps an 8,000 reserve on 5,000 of cash.
 */
function scopedInputs(m: M) {
  threeScenarios(m);
  const st = m.useAtlasStore.getState();
  m.useAtlasStore.setState({
    holdings: [
      ...st.holdings.map((x) => (x.accountId === "acc_ira" ? { ...x, valuationDate: "2026-12-01", valuationSource: { ...x.valuationSource, asOf: "2026-12-01" } } : x)),
      holding({ id: "h_eur", accountId: "acc_ira", assetName: "Euro Bond Fund", assetClass: "fixed_income", nativeMarketValue: 8_000, currency: "EUR", valuationDate: "2026-12-01", valuationSource: { kind: "statement", asOf: "2026-12-01", confidence: "high" } }),
    ],
    fxRates: [
      { base: "EUR", quote: "USD", rate: 1.1, asOf: "2026-12-10", source: "Manual" },
      { base: "GBP", quote: "USD", rate: 1.25, asOf: "2026-12-12", source: "Manual" },
    ],
  });
  m.useAtlasStore.getState().setDraftScope(["acc_brk"]);
  addToOpen(m, [rec({ id: "rec_gbp", type: "increase", relatedHoldingId: "h_eq", relatedAccountId: "acc_brk", actionAmount: 1_000, currency: "GBP" })]);
  m.useAtlasStore.getState().setAccountFunding("acc_ira", { cashHoldingId: "h_ira_cash", reserve: 8_000, reserveCurrency: "USD" });
}

function compare(m: M) {
  const s = m.useAtlasStore.getState();
  const fx = { reportingCurrency: "USD" as const, rates: s.fxRates, now: new Date(NOW) };
  return m.compareScenarios({
    holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"),
    accounts: s.accounts,
    recommendations: s.recommendations,
    drafts: [s.workingDraft, ...s.alternatives],
    fx,
    fxRates: s.fxRates,
    client: s.client,
    snapshots: s.snapshots,
  });
}
const byName = (c: ReturnType<typeof compare>, name: string) => c.scenarios.find((x) => x.name === name)!;
const rec = (r: Pick<Recommendation, "id" | "type" | "relatedHoldingId"> & Partial<Recommendation>): Recommendation =>
  ({ title: r.id, rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: NOW, updatedAt: NOW, ...r }) as Recommendation;
/** Adds actions to the open scenario, as the desk's own edits do. */
const addToOpen = (m: M, recs: Recommendation[]) => {
  const s = m.useAtlasStore.getState();
  m.useAtlasStore.setState({ recommendations: [...s.recommendations, ...recs], workingDraft: { ...s.workingDraft, memberIds: [...s.workingDraft.memberIds, ...recs.map((r) => r.id)] } });
};
const pcts = (rows: { assetClass: string; pct: number | null }[]) => Object.fromEntries(rows.filter((r) => r.pct != null).map((r) => [r.assetClass, Math.round(r.pct! * 10) / 10]));

describe("three scenarios side by side", () => {
  it("shows the current portfolio and each scenario from the one evaluator, in one scope group", async () => {
    const m = await load();
    threeScenarios(m);
    const c = compare(m);
    expect(c.scenarios.map((x) => x.name)).toEqual(["Liquidity", "Keep current", "Reallocation"]);
    expect(c.scenarios.find((x) => x.active)!.name).toBe("Liquidity");
    expect(c.groups).toHaveLength(1);
    expect(c.comparability.scopesDiffer).toBe(false);
    const g = c.groups[0];
    expect(g.accountNames).toEqual(["Linden Brokerage", "Linden IRA"]);
    expect(g.current.total).toBe(145_000);
    expect(pcts(g.current.rows)).toEqual({ equity: 69, fixed_income: 20.7, cash: 10.3 });

    // Every scenario's allocation is the desk's, for that alternative.
    const s = m.useAtlasStore.getState();
    const holdings = m.normalizeHoldings(s.holdings, s.fxRates, "USD");
    for (const d of [s.workingDraft, ...s.alternatives]) {
      const desk = m.evaluateDesk({ holdings, accounts: s.accounts, recommendations: s.recommendations, draft: d, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
      const col = byName(c, d.name);
      expect(col.after.rows.map((r) => [r.assetClass, r.value])).toEqual(desk.rows.map((r) => [r.assetClass, r.proposed]));
      expect(col.after.total).toBe(desk.totals.proposed);
    }
    expect(pcts(byName(c, "Keep current").after.rows)).toEqual(pcts(g.current.rows));
    expect(pcts(byName(c, "Reallocation").after.rows)).toEqual({ equity: 51.7, fixed_income: 37.9, cash: 10.3 });
    expect(pcts(byName(c, "Liquidity").after.rows)).toEqual({ equity: 69, fixed_income: 10.3, cash: 20.7 });
    // Drift against each scenario's own targets, and the distance from Keep or Move.
    expect(byName(c, "Reallocation").after.rows.find((r) => r.assetClass === "equity")!.driftPts).toBeCloseTo(1.7, 1);
    const km = m.compareKeepAndMove({ holdings, accounts: s.accounts, recommendations: s.recommendations, draft: s.alternatives.find((d) => d.name === "Reallocation")!, fx: { reportingCurrency: "USD", rates: s.fxRates } });
    expect(byName(c, "Reallocation").model.offModel).toBeCloseTo(km.move.offModel!, 6);
    expect(byName(c, "Reallocation").transactions.fundingStatus).toBe(km.move.fundingStatus);
  });

  it("states purchases, sales, net cash, the largest holding and tax gaps per scenario", async () => {
    const m = await load();
    threeScenarios(m);
    const c = compare(m);
    const keep = byName(c, "Keep current");
    expect(keep.transactions).toMatchObject({ purchases: 0, sales: 0, netCash: 0, actions: [] });
    expect(keep.tax).toEqual({ sold: [], gaps: [] });

    const re = byName(c, "Reallocation");
    expect(re.transactions).toMatchObject({ purchases: 25_000, sales: 25_000, netCash: 0, fundingStatus: "funded" });
    expect(re.transactions.actions).toHaveLength(2);
    // Equity ETF A is sold from a taxable account with no cost basis recorded.
    expect(re.tax.sold).toEqual(["Equity ETF A"]);
    expect(re.tax.gaps).toEqual(["Equity ETF A's cost basis isn't recorded"]);
    expect(re.uncertainties.some((u) => u.kind === "tax")).toBe(false); // shown once, in the tax row

    const liq = byName(c, "Liquidity");
    expect(liq.transactions).toMatchObject({ purchases: 0, sales: 15_000, netCash: 15_000 });
    expect(liq.tax).toEqual({ sold: ["Bond ETF A"], gaps: [] }); // its cost basis is recorded
    expect(liq.after.cash.total).toBe(30_000);

    // The largest single holding, before and after, from concentrationSummary.
    expect(c.groups[0].current.concentration.holding).toMatchObject({ name: "Equity ETF A" });
    expect(re.after.concentration.holding).toMatchObject({ name: "Global Equity Fund" });
    expect(re.after.concentration.withheld).toBe(false);
  });

  it("counts each applied trade in bought and sold, so opposite trades on one holding don't cancel (Codex, #213)", async () => {
    const m = await load();
    threeScenarios(m);
    const st = m.useAtlasStore.getState();
    st.duplicateDraft("Round trip", { withActions: false });
    st.addDraftEdit(edit(m, "rec_rt_sell", "h_eq", "reduce", 10_000));
    st.addDraftEdit(edit(m, "rec_rt_buy", "h_eq", "increase", 10_000));
    const c = compare(m);
    const rt = byName(c, "Round trip");
    expect(rt.transactions.actions).toHaveLength(2);
    expect(rt.transactions).toMatchObject({ purchases: 10_000, sales: 10_000, netCash: 0 });
    // The other scenarios are unchanged.
    expect(byName(c, "Reallocation").transactions).toMatchObject({ purchases: 25_000, sales: 25_000 });
    expect(byName(c, "Liquidity").transactions).toMatchObject({ purchases: 0, sales: 15_000 });
  });

  it("counts a same-exposure swap's entered size as sold and bought, and says when a swap's size isn't known (review of e9fa8e9)", async () => {
    const m = await load();
    threeScenarios(m);
    const st = m.useAtlasStore.getState();
    st.duplicateDraft("Swaps", { withActions: false });
    addToOpen(m, [
      rec({ id: "rec_tlh", type: "tax_loss_harvest", relatedHoldingId: "h_eq", relatedAccountId: "acc_brk", actionAmount: 8_000 }),
      rec({ id: "rec_loc", type: "improve_asset_location", relatedHoldingId: "h_ira_eq", relatedAccountId: "acc_ira", actionAmount: 50, actionAmountUnit: "percent" }),
    ]);
    m.useAtlasStore.getState().duplicateDraft("Unsized swap", { withActions: false });
    addToOpen(m, [rec({ id: "rec_fee", type: "replace_high_fee_fund", relatedHoldingId: "h_bd", relatedAccountId: "acc_brk" })]);
    const c = compare(m);
    // 8,000 of Equity ETF A and half of the 40,000 Global Equity Fund: each lot sold and its replacement bought.
    expect(byName(c, "Swaps").transactions).toMatchObject({ purchases: 28_000, sales: 28_000, netCash: 0, turnoverUnknown: [] });
    expect(byName(c, "Swaps").tax.sold).toContain("Equity ETF A");
    // No amount: the lot is sold (the tax row says so) but its size isn't known, so the totals are marked incomplete.
    const unsized = byName(c, "Unsized swap");
    expect(unsized.tax.sold).toEqual(["Bond ETF A"]);
    expect(unsized.transactions.turnoverUnknown).toEqual(["Bond ETF A"]);
    // The other scenarios are unchanged, and complete.
    expect(byName(c, "Reallocation").transactions).toMatchObject({ purchases: 25_000, sales: 25_000, turnoverUnknown: [] });
    expect(byName(c, "Liquidity").transactions).toMatchObject({ purchases: 0, sales: 15_000, turnoverUnknown: [] });
  });

  it("calls a reserve funded by this scenario's approved sale approved, never by another scenario's (review of e9fa8e9)", async () => {
    const m = await load();
    threeScenarios(m); // Liquidity is open: it raises 15,000 from Bond ETF A in the brokerage.
    const st = m.useAtlasStore.getState();
    st.setDiscoveryAnswer("liquidity", { need: "planned", amount: 20_000, currency: "USD", timing: "within_1_year" });
    m.useAtlasStore.getState().recordDiscoveryReview();
    // 5,000 of the brokerage's own reserve plus 20,000 for the withdrawal: 25,000, held once the raise is done.
    expect(m.useAtlasStore.getState().confirmLiquidityReserve({ accountId: "acc_brk", reserve: 20_000 })).toEqual({ ok: true });
    const raise = m.useAtlasStore.getState().recommendations.find((r) => r.id === "rec_raise")!;
    m.useAtlasStore.getState().upsertRecommendation({ ...raise, approvedByAdvisor: true, status: "approved" });
    // An unrelated action in the IRA, not yet approved.
    m.useAtlasStore.getState().addDraftEdit(edit(m, "rec_ira_trim", "h_ira_eq", "reduce", 1_000));
    // A copy that raises the same cash with its own, unapproved action.
    m.useAtlasStore.getState().duplicateDraft("Liquidity B", { withActions: false });
    m.useAtlasStore.getState().addDraftEdit(edit(m, "rec_raise_b", "h_bd", "reduce", 15_000));
    const c = compare(m);
    const liq = byName(c, "Liquidity");
    expect(liq.liquidity.message).toMatch(/Funded in the approved proposal: Linden Brokerage's eligible cash after the approved actions is \$25,000/);
    expect(liq.liquidity.fundingBasis).toBe("approved");
    const b = byName(c, "Liquidity B");
    expect(b.liquidity.fundingBasis).toBe("simulated");
    expect(b.liquidity.message).toMatch(/Not funded yet: Linden Brokerage's recorded eligible cash is \$10,000.*funded only once those actions are approved/);
    // Nothing was approved by comparing.
    expect(m.useAtlasStore.getState().recommendations.filter((r) => r.approvedByAdvisor).map((r) => r.id)).toEqual(["rec_raise"]);
  });

  it("names the shared funding controls and each scenario's approval state", async () => {
    const m = await load();
    threeScenarios(m);
    const c = compare(m);
    expect(c.shared.fundingRules).toEqual([{ accountId: "acc_brk", accountName: "Linden Brokerage", cashName: "Brokerage cash", reserve: 5_000, currency: "USD", scopeKeys: [c.groups[0].key] }]);
    for (const x of c.scenarios) expect(x.approval).toMatchObject({ approved: 0, approvedElsewhere: 0 });
    expect(byName(c, "Reallocation").approval).toMatchObject({ members: 2, pending: 2 });
  });

  it("reads without writing: frozen inputs, nothing approved, holdings unchanged", async () => {
    const m = await load();
    threeScenarios(m);
    const before = structuredClone({ recommendations: m.useAtlasStore.getState().recommendations, holdings: m.useAtlasStore.getState().holdings });
    const s = m.useAtlasStore.getState();
    const freeze = <T,>(x: T): T => {
      if (x && typeof x === "object") {
        Object.values(x as object).forEach(freeze);
        Object.freeze(x);
      }
      return x;
    };
    const input = freeze(structuredClone({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, drafts: [s.workingDraft, ...s.alternatives], fxRates: s.fxRates, client: s.client }));
    expect(() => m.compareScenarios({ ...input, fx: { reportingCurrency: "USD", rates: input.fxRates } })).not.toThrow();
    const after = m.useAtlasStore.getState();
    expect(after.recommendations).toEqual(before.recommendations);
    expect(after.recommendations.some((r) => r.approvedByAdvisor)).toBe(false);
    expect(after.holdings).toEqual(before.holdings);
  });
});

describe("comparability", () => {
  it("groups scenarios by account scope, each against its own current portfolio, and says so", async () => {
    const m = await load();
    threeScenarios(m);
    m.useAtlasStore.getState().setDraftScope(["acc_brk"]); // Liquidity: the brokerage only
    const c = compare(m);
    expect(c.comparability.scopesDiffer).toBe(true);
    expect(c.groups.map((g) => [g.accountNames, g.scenarioIds.length])).toEqual([
      [["Linden Brokerage"], 1],
      [["Linden Brokerage", "Linden IRA"], 2],
    ]);
    expect(c.groups[0].current.total).toBe(100_000);
    expect(byName(c, "Liquidity").scopeKey).toBe(c.groups[0].key);
    expect(c.comparability.notes.join(" ")).toMatch(/different accounts/);
    expect(c.comparability.notes.join(" ")).toMatch(/Liquidity.*Linden Brokerage/);
  });

  it("withholds concentration and the distance to target while a scope holding has no value", async () => {
    const m = await load();
    threeScenarios(m);
    m.useAtlasStore.setState({ holdings: [...m.useAtlasStore.getState().holdings, holding({ id: "h_eur", accountId: "acc_ira", assetName: "Euro Bond Fund", assetClass: "fixed_income", nativeMarketValue: 8_000, currency: "EUR" })], fxRates: [] });
    const c = compare(m);
    expect(c.groups[0].current.unvalued.map((u) => u.name)).toEqual(["Euro Bond Fund"]);
    for (const x of c.scenarios) {
      expect(x.after.concentration.withheld).toBe(true);
      expect(x.model.offModel).toBeNull();
    }
    expect(c.comparability.notes.join(" ")).toMatch(/Euro Bond Fund has no value in USD/);
    // Review of e9fa8e9: no asset class's drift is stated over a partial denominator, and the weights say so.
    for (const x of c.scenarios) {
      expect(x.after.rows.filter((r) => r.driftPts != null)).toEqual([]);
      expect(x.after.valuedOnly).toBe(true);
      expect(x.after.rows.find((r) => r.assetClass === "equity")!.targetPct).toBe(50);
    }
    expect(c.groups[0].current.valuedOnly).toBe(true);
  });

  it("states each table's own value dates, rates and reserves, and a scenario's extra rates with their dates (review of e9fa8e9)", async () => {
    const m = await load();
    scopedInputs(m);
    const c = compare(m);
    const [brk, both] = c.groups;
    expect(brk.accountIds).toEqual(["acc_brk"]);
    expect(byName(c, "Liquidity").after.reserves.map((r) => r.accountId)).toEqual(["acc_brk"]);
    expect(brk.valueDates).toEqual({ earliest: DATE, latest: DATE });
    expect(brk.rates).toEqual([]);
    expect(both.valueDates).toEqual({ earliest: "2026-12-01", latest: DATE });
    expect(both.rates.map((r) => `${r.base}/${r.quote}@${r.asOf}`)).toEqual(["EUR/USD@2026-12-10"]);
    const liq = byName(c, "Liquidity");
    expect(liq.inputs.extraRates.map((r) => `${r.base}/${r.quote}@${r.asOf}`)).toEqual(["GBP/USD@2026-12-12"]);
    // Reserves: each table its own accounts; the IRA's shortfall is named as outside the brokerage table.
    expect(liq.after.reserves.map((r) => r.accountId)).toEqual(["acc_brk"]);
    expect(liq.outsideScope.reserves).toEqual([expect.objectContaining({ accountName: "Linden IRA", headroom: -3_000, breached: true })]);
    expect(brk.current.reserves.map((r) => r.accountId)).toEqual(["acc_brk"]);
    const keep = byName(c, "Keep current");
    expect(keep.after.reserves.map((r) => r.accountId).sort()).toEqual(["acc_brk", "acc_ira"]);
    expect(keep.outsideScope.reserves).toEqual([]);
    // The shared rules say which tables they fall in.
    expect(c.shared.fundingRules.map((r) => [r.accountName, r.scopeKeys])).toEqual([
      ["Linden Brokerage", [brk.key, both.key]],
      ["Linden IRA", [both.key]],
    ]);
  });

  it("reports a reserve shortfall and a unit left out whole, and an action recorded against other inputs", async () => {
    const m = await load();
    threeScenarios(m);
    // Liquidity: also replace 5,000 of equity with 16,000 of a new bond fund. With a 15,000 reserve on 25,000 of
    // brokerage cash, the linked pair would leave 14,000: it's left out whole, and the plain raise still applies.
    m.useAtlasStore.getState().setAccountFunding("acc_brk", { cashHoldingId: "h_cash", reserve: 15_000, reserveCurrency: "USD" });
    m.useAtlasStore.getState().addDraftEdit(replace(m, "x", 5_000, 16_000));
    m.useAtlasStore.getState().recordDraftInputs();
    m.useAtlasStore.setState({ holdings: m.useAtlasStore.getState().holdings.map((x) => (x.id === "h_ira_eq" ? { ...x, nativeMarketValue: 41_000 } : x)) });
    let c = compare(m);
    const liq = byName(c, "Liquidity");
    expect(liq.transactions.leftOut.map((u) => [...u.recommendationIds].sort())).toEqual([["rec_buy_x", "rec_sell_x"]]);
    expect(liq.transactions).toMatchObject({ sales: 15_000, purchases: 0, fundingStatus: "not_funded" });
    expect(liq.after.reserves).toEqual([expect.objectContaining({ reserve: 15_000, headroom: 10_000, breached: false })]);
    // Every scenario was edited against the earlier value of the IRA fund: each is evaluated with today's, and says so.
    expect(c.scenarios.map((x) => x.inputs.changedSinceRecorded)).toEqual([true, true, true]);
    expect(c.comparability.notes.join(" ")).toMatch(/since they were last edited/);

    // Reallocation in an account with a 15,000 reserve against 10,000 of cash: already below its reserve.
    m.useAtlasStore.getState().setActiveDraft(m.useAtlasStore.getState().alternatives.find((d) => d.name === "Keep current")!.id);
    m.useAtlasStore.getState().setAccountFunding("acc_brk", { cashHoldingId: "h_cash", reserve: 15_000, reserveCurrency: "USD" });
    c = compare(m);
    const keep = byName(c, "Keep current");
    expect(keep.after.reserves).toEqual([expect.objectContaining({ accountName: "Linden Brokerage", reserve: 15_000, headroom: -5_000, breached: true })]);
    expect(keep.transactions.fundingStatus).toBe("not_funded");
  });
});

describe("scenario management through the store", () => {
  it("starts a scenario from current holdings with the same scope and targets, and no actions or approvals", async () => {
    const m = await load();
    household(m);
    const st = m.useAtlasStore.getState();
    st.addDraftEdit(edit(m, "rec_a", "h_eq", "reduce", 5_000));
    st.upsertRecommendation({ ...m.useAtlasStore.getState().recommendations[0], approvedByAdvisor: true, status: "approved" });
    const recsBefore = structuredClone(m.useAtlasStore.getState().recommendations);
    st.duplicateDraft("Blank", { withActions: false });
    const s = m.useAtlasStore.getState();
    expect(s.workingDraft).toMatchObject({ name: "Blank", memberIds: [], scopeAccountIds: ["acc_brk", "acc_ira"], targets: { equity: 50, fixed_income: 40, cash: 10 } });
    expect(s.recommendations).toEqual(recsBefore);
    expect(s.alternatives.map((d) => d.memberIds)).toEqual([["rec_a"]]);
  });

  it("renames an inactive scenario without switching, approving or touching another", async () => {
    const m = await load();
    threeScenarios(m);
    const before = m.useAtlasStore.getState();
    const re = before.alternatives.find((d) => d.name === "Reallocation")!;
    before.renameAlternative(re.id, "  Growth tilt ");
    const s = m.useAtlasStore.getState();
    expect(s.workingDraft.name).toBe("Liquidity");
    expect(s.alternatives.find((d) => d.id === re.id)).toMatchObject({ name: "Growth tilt", memberIds: re.memberIds });
    expect(s.recommendations).toEqual(before.recommendations);
    s.renameAlternative(s.workingDraft.id, "Cash reserve");
    expect(m.useAtlasStore.getState().workingDraft.name).toBe("Cash reserve");
    s.renameAlternative(re.id, "   "); // blank names are refused
    expect(m.useAtlasStore.getState().alternatives.find((d) => d.id === re.id)!.name).toBe("Growth tilt");
  });

  it("repeated edits to one scenario leave the others' figures and members unchanged", async () => {
    const m = await load();
    threeScenarios(m);
    const first = compare(m);
    const st = m.useAtlasStore.getState();
    st.setActiveDraft(st.alternatives.find((d) => d.name === "Reallocation")!.id);
    for (const amount of [5_000, 7_500, 2_500]) m.useAtlasStore.getState().addDraftEdit(edit(m, `rec_more_${amount}`, "h_ira_eq", "reduce", amount));
    m.useAtlasStore.getState().setDraftTarget("equity", 45);
    const second = compare(m);
    for (const name of ["Keep current", "Liquidity"]) {
      expect(byName(second, name).after).toEqual(byName(first, name).after);
      expect(byName(second, name).transactions).toEqual(byName(first, name).transactions);
    }
    expect(byName(second, "Reallocation").transactions.sales).toBe(40_000);
  });

  it("choosing a scenario for review approves nothing; mixed approvals stay blocked by the one-alternative check", async () => {
    const m = await load();
    threeScenarios(m);
    const st = m.useAtlasStore.getState();
    const re = st.alternatives.find((d) => d.name === "Reallocation")!;
    // Approve the Liquidity scenario's action, then choose Reallocation for review.
    st.upsertRecommendation({ ...m.useAtlasStore.getState().recommendations.find((r) => r.id === "rec_raise")!, approvedByAdvisor: true, status: "approved", includeInPdf: true });
    const before = structuredClone(m.useAtlasStore.getState().recommendations);
    st.setActiveDraft(re.id);
    const s = m.useAtlasStore.getState();
    expect(s.workingDraft.id).toBe(re.id);
    expect(s.recommendations).toEqual(before);
    const c = compare(m);
    expect(byName(c, "Reallocation").approval).toMatchObject({ approved: 0, pending: 2, approvedElsewhere: 1 });
    expect(byName(c, "Liquidity").approval).toMatchObject({ approved: 1, pending: 0 });
    // Approving Reallocation's actions as well would mix two scenarios: readiness refuses it, as before.
    for (const id of ["rec_sell_r", "rec_buy_r"]) st.upsertRecommendation({ ...m.useAtlasStore.getState().recommendations.find((r) => r.id === id)!, approvedByAdvisor: true, status: "approved", includeInPdf: true });
    const w = m.useAtlasStore.getState();
    const checks = m.evaluateWorkspaceReadiness({ client: w.client, advisor: w.advisor, accounts: w.accounts, holdings: w.holdings, recommendations: w.recommendations, disclosures: w.disclosures, fxRates: w.fxRates, sourceDocuments: w.sourceDocuments, now: new Date(NOW), drafts: [w.workingDraft, ...w.alternatives] });
    expect(checks.find((x) => x.code === "approved_alternative")!.passed).toBe(false);
  });

  it("three scenarios survive reload, export and restore with their own scope, targets and members", async () => {
    let m = await load();
    threeScenarios(m);
    m.useAtlasStore.getState().setDraftScope(["acc_brk"]);
    const shape = (mm: M) => {
      const s = mm.useAtlasStore.getState();
      return [s.workingDraft, ...s.alternatives].map((d) => ({ id: d.id, name: d.name, scope: d.scopeAccountIds, targets: d.targets, members: d.memberIds }));
    };
    const figures = (mm: M) => compare(mm).scenarios.map((x) => [x.name, x.after, x.transactions]);
    const drafts = shape(m);
    const before = figures(m);
    vi.resetModules();
    m = await load();
    await m.useAtlasStore.persist.rehydrate();
    expect(shape(m)).toEqual(drafts);
    expect(figures(m)).toEqual(before);
    const s = m.useAtlasStore.getState();
    const parsed = m.parseBackup(m.serializeBackup(m.createBackup(s, new Date(NOW))), { disclosureIds: (await import("@/domain/disclosureLibrary")).DISCLOSURE_LIBRARY.map((d) => d.id) });
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    const restored = m.restoredState(parsed.backup, s, { replaceFirm: false });
    m.useAtlasStore.getState().startNewClient();
    expect(await m.useAtlasStore.getState().restoreWorkspace(restored)).toEqual({ ok: true });
    expect(shape(m)).toEqual(drafts);
    expect(figures(m)).toEqual(before);
  });
});

describe("the Compare scenarios page", () => {
  async function render(m: M) {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const Page = (await import("@/app/scenario-comparison/page")).default;
    m.useAtlasStore.setState({ hasHydrated: true });
    return renderToStaticMarkup(React.createElement(Page));
  }
  const cell = (html: string, row: string, col: string) => {
    const tr = html.split(`data-testid="${row}"`)[1]?.split("</tr>")[0] ?? "";
    return (tr.split(`data-col="${col}"`)[1] ?? "").split("</td>")[0];
  };

  it("lays the current portfolio and three named scenarios side by side, from the engine's figures", async () => {
    const m = await load();
    threeScenarios(m);
    const html = await render(m);
    const c = compare(m);
    const ids = Object.fromEntries(c.scenarios.map((s) => [s.name, s.id]));
    expect(html.match(/data-testid="scenario-card-/g)).toHaveLength(3);
    expect(html.match(/data-testid="scenario-group"/g)).toHaveLength(1);
    // Columns: Current portfolio, then the scenarios, the active one first.
    const heads = [...html.split("<thead>")[1].split("</thead>")[0].matchAll(/text-\[14px\] font-semibold text-ink-900">([^<]+)</g)].map((x) => x[1]);
    expect(heads).toEqual(["Current portfolio", "Liquidity", "Keep current", "Reallocation"]);
    expect(cell(html, "sc-row-total", "current")).toContain("$145,000.00");
    expect(cell(html, "sc-row-class-equity", ids.Reallocation)).toMatch(/51\.7%[\s\S]*target 50\.0%, \+1\.7 pts/);
    expect(cell(html, "sc-row-sold", ids.Liquidity)).toContain("$15,000.00");
    expect(cell(html, "sc-row-netcash", ids.Liquidity)).toContain("+$15,000.00");
    expect(cell(html, "sc-row-tax-gaps", ids.Reallocation)).toContain("Equity ETF A&#x27;s cost basis isn&#x27;t recorded");
    expect(cell(html, "sc-row-funding", ids["Keep current"])).toContain("Nothing to fund");
    expect(html).toContain('data-testid="scenario-shared"');
    expect(html).toMatch(/Linden Brokerage funds purchases from Brokerage cash and keeps \$5,000\.00 in reserve/);
    // No fee data is recorded for this household: costs and income aren't compared, and no figure is invented.
    expect(html).toContain('data-testid="sc-fees-absent"');
    expect(html).not.toContain('data-testid="sc-row-expense"');
  });

  it("names a holding without a value and withholds the figures it would change", async () => {
    const m = await load();
    threeScenarios(m);
    m.useAtlasStore.setState({ holdings: [...m.useAtlasStore.getState().holdings, holding({ id: "h_eur", accountId: "acc_ira", assetName: "Euro Bond Fund", assetClass: "fixed_income", nativeMarketValue: 8_000, currency: "EUR" })], fxRates: [] });
    const html = await render(m);
    const realloc = compare(m).scenarios.find((s) => s.name === "Reallocation")!.id;
    for (const col of ["current", realloc]) {
      expect(cell(html, "sc-row-unvalued", col)).toContain("Euro Bond Fund");
      expect(cell(html, "sc-row-holding", col)).toContain("Withheld until every holding has a value");
    }
    expect(cell(html, "sc-row-offmodel", realloc)).toMatch(/Euro Bond Fund|no value/);
    expect(html).toMatch(/Euro Bond Fund has no value in USD/);
    // Review of e9fa8e9: no class drift, and the weights say whose they are.
    expect(cell(html, "sc-row-class-equity", realloc)).toMatch(/target 50\.0%, drift withheld/);
    expect(cell(html, "sc-row-class-equity", realloc)).not.toMatch(/pts/);
    expect(html.split('data-testid="sc-row-bars"')[1].split("</th>")[0]).toContain("Shares of the valued holdings only");
    expect(cell(html, "sc-row-cash", "current")).toContain("of the valued holdings");
  });

  it("shows each table's own dates and rates, a scenario's added rate with its date, and other accounts' reserves apart (review of e9fa8e9)", async () => {
    const m = await load();
    scopedInputs(m);
    const { formatCalendarDate } = await import("@/utils/formatting");
    const html = await render(m);
    const c = compare(m);
    const [brk, both] = c.groups;
    const section = (key: string) => html.split(`data-scope="${key}"`)[1].split("</section>")[0];
    const head = (key: string) => section(key).split("<table")[0];
    expect(head(brk.key)).toContain(formatCalendarDate(DATE));
    expect(head(brk.key)).not.toContain(formatCalendarDate("2026-12-01"));
    expect(head(brk.key)).not.toContain("EUR/USD");
    expect(head(both.key)).toContain(`EUR/USD 1.1 (${formatCalendarDate("2026-12-10")})`);
    const liq = byName(c, "Liquidity").id;
    expect(cell(section(brk.key), "sc-row-rates", liq)).toContain(`GBP/USD 1.25 (${formatCalendarDate("2026-12-12")})`);
    // The brokerage table shows its own reserve; the IRA's shortfall is named apart, as outside it.
    expect(section(brk.key)).toContain('data-testid="sc-row-reserve-acc_brk"');
    expect(section(brk.key)).not.toContain('data-testid="sc-row-reserve-acc_ira"');
    expect(cell(section(brk.key), "sc-row-outside", liq)).toMatch(/Linden IRA[^<]*\$3,000\.00 short/);
    expect(section(both.key)).toContain('data-testid="sc-row-reserve-acc_ira"');
    // Shared rules say which table they apply in.
    const shared = html.split('data-testid="scenario-shared"')[1].split("</section>")[0];
    expect(shared).toMatch(/Linden IRA[^<]*Applies in the table for Linden Brokerage, Linden IRA only/);
  });

  it("marks bought and sold incomplete when a swap's size isn't entered (review of e9fa8e9)", async () => {
    const m = await load();
    threeScenarios(m);
    m.useAtlasStore.getState().duplicateDraft("Unsized swap", { withActions: false });
    addToOpen(m, [rec({ id: "rec_fee", type: "replace_high_fee_fund", relatedHoldingId: "h_bd", relatedAccountId: "acc_brk" })]);
    const html = await render(m);
    const id = byName(compare(m), "Unsized swap").id;
    for (const row of ["sc-row-bought", "sc-row-sold"]) expect(cell(html, row, id)).toMatch(/Incomplete: the size of the Bond ETF A swap isn&#x27;t entered/);
    expect(cell(html, "sc-row-bought", byName(compare(m), "Reallocation").id)).not.toMatch(/Incomplete/);
  });

  it("states the reserve shortfall and the scope difference, and renders nothing approved", async () => {
    const m = await load();
    threeScenarios(m);
    m.useAtlasStore.getState().setAccountFunding("acc_brk", { cashHoldingId: "h_cash", reserve: 15_000, reserveCurrency: "USD" });
    const before = JSON.stringify(m.useAtlasStore.getState().recommendations);
    const html = await render(m);
    const keep = compare(m).scenarios.find((s) => s.name === "Keep current")!.id;
    expect(cell(html, "sc-row-reserve-acc_brk", keep)).toContain("$5,000.00 short");
    expect(JSON.stringify(m.useAtlasStore.getState().recommendations)).toBe(before);
    m.useAtlasStore.getState().setDraftScope(["acc_brk"]);
    const split = await render(m);
    expect(split.match(/data-testid="scenario-group"/g)).toHaveLength(2);
    expect(split).toContain('data-testid="scenario-comparability"');
    expect(split).toMatch(/These scenarios cover different accounts/);
  });
});
