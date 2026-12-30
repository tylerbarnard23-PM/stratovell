import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACC, BONDS, CASH, EQUITY, account, holding, load, portfolio, store, type M } from "../support/allocationFixture";
import { draftDocument, rec, section, textOf } from "../acceptanceCorrections/support";

// PR214_CORRECTIONS.md §3. Every expected value below was calculated by hand (and in a scratch script with exact
// fractions, sharing no code with Stratovell) before the implementation changed:
//
// Case S, excluded account. Scope account A: equity 600,000, bonds 300,000, cash 100,000. Account B, outside the scope:
//   equity 200,000, unchanged. Reduce A's equity by 100,000 into cash: in the scope, 3 holdings now (cash included),
//   2 change (equity, cash), 1 stays (bonds). Household-wide, 2 of 4, which is wrong for "the investment scope".
// Case S2. The same scope, sell 100,000 of equity and buy 100,000 of a new Treasury fund together: equity changes, the
//   bonds and the cash don't, the Treasury fund is new: 1 of 3 change, 1 new.
// Case P, partially valued with a complete target (60 / 35 / 5). Valued: equity 600,000, bonds 300,000, cash 100,000;
//   a EUR fund of 200,000 EUR has no EUR to USD rate. Move 50,000 from equity to bonds. Valued total 1,000,000:
//   equity 60.0% -> 55.0% (-5.0), fixed income 30.0% -> 35.0% (+5.0), cash 10.0% unchanged. No target comparison.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});
const NOW = "2026-12-22T12:00:00Z";
const ACC_B = "acc_outside_scope";
let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  m = await load();
});
afterEach(() => vi.useRealTimers());

const approved = { approvedByAdvisor: true, status: "approved" as const, includeInPdf: true };
const doc = (marker: string, layout?: "full" | "meeting") => draftDocument(m, marker, NOW, "draft", layout);

/** Case S: scope account A plus account B outside the scope. */
function caseS() {
  portfolio(m, "growth", undefined, { values: [600_000, 300_000, 100_000] });
  m.useAtlasStore.setState({
    accounts: [...store(m).accounts, account(ACC_B, "Fictional Joint Account")] as never,
    holdings: [...store(m).holdings, holding("h_b_equity", "Fictional Joint Equity Fund", "equity", 200_000, {}, ACC_B)] as never,
  });
  store(m).setDraftScope([ACC]);
}

describe("holding counts are of the investment scope only (Codex finding 1)", () => {
  it("Case S: 2 of the 3 holdings in the scope change; the account outside the scope is not counted", async () => {
    caseS();
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const html = await doc("executive-v4", "meeting");
    const first = section(html, "meeting-summary");
    expect(first).toContain("Holdings that change (cash included) 2 of 3");
    expect(first).toContain("We recommend changing 2 of the 3 holdings in your investment scope (cash included); the other stays as it is.");
    expect(textOf(html)).not.toMatch(/2 of (your )?4/);
    // The full client proposal under the same marker says the same.
    expect(textOf(await doc("executive-v4", "full"))).toContain("Your other holding stays as it is.");
  });

  it("Case S3 (Codex, a0ce00c): an approved action only outside the scope says the scope's holdings stay as they are", async () => {
    // By hand: the scope (account A: 600,000 / 300,000 / 100,000) has no action, so 0 of its 3 holdings change and none
    // is added; the 50,000 reduction of the joint equity fund is household context outside the scope.
    caseS();
    const r = rec({ relatedHoldingId: "h_b_equity", relatedAccountId: ACC_B, actionAmount: 50_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const first = textOf(section(await doc("executive-v4", "meeting"), "meeting-summary"));
    expect(first).toContain("Holdings that change (cash included) None");
    expect(first).toContain("We recommend no change to the holdings in your investment scope. The approved actions change only accounts outside it, which this proposal shows as household context.");
    expect(first).not.toMatch(/adding\s+to|adding  /);
  });

  it("Case S4 (Codex, b4f38dd): an in-scope swap with an out-of-scope reduction is not described as only outside the scope", async () => {
    // By hand: the 8,000 harvest of the scope's equity fund sells and buys 8,000 (values unchanged, so 0 of 3 change);
    // the 50,000 reduction is on the account outside the scope.
    caseS();
    const tlh = rec({ id: "r_tlh", type: "tax_loss_harvest", relatedHoldingId: EQUITY, relatedAccountId: ACC, actionAmount: 8_000, ...approved });
    const out = rec({ id: "r_out", relatedHoldingId: "h_b_equity", relatedAccountId: ACC_B, actionAmount: 50_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [tlh, out], workingDraft: { ...store(m).workingDraft, memberIds: [tlh.id, out.id] } });
    const html = await doc("executive-v4", "meeting");
    const first = textOf(section(html, "meeting-summary"));
    expect(first).not.toContain("The approved actions change only accounts outside it");
    expect(first).toContain("The approved actions in your investment scope don't change the modeled allocation of its holdings. The others change only accounts outside it, which this proposal shows as household context.");
    expect(textOf(section(html, "meeting-portfolio"))).toContain("Bought $8,000 Sold $8,000");
  });

  it("Case S2: a new holding is counted apart from the holdings held now", async () => {
    caseS();
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    const { replacementRecommendations } = await import("@/engines/allocationDesk");
    const fund = store(m).holdings.find((x) => x.id === EQUITY)!;
    const legs = replacementRecommendations({ holding: fund, sellAmount: 100_000, buyAmount: 100_000, destination: { id: "dest_treas", name: "Fictional Treasury Fund", assetClass: "fixed_income" }, currency: "USD", ids: { sell: "rec_sell", buy: "rec_buy", group: "grp_t" }, now: NOW } as never);
    store(m).addDraftEdit((legs as { id: string }[]).map((x) => ({ ...x, ...approved })) as never);
    const first = section(await doc("executive-v4", "meeting"), "meeting-summary");
    expect(first).toContain("Holdings that change (cash included) 1 of 3, plus 1 new");
    expect(first).toContain("We recommend changing 1 of the 3 holdings in your investment scope (cash included) and adding 1 new holding; the others stay as they are.");
  });

  it("executive-v3 keeps the wording and counts it was approved with", async () => {
    caseS();
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    expect(textOf(await doc("executive-v3"))).toContain("Your other 2 holdings stay as they are.");
  });
});

/** Case P: a EUR fund with no rate in the scope, targets 60 / 35 / 5, 50,000 moved from equity to bonds. */
async function caseP() {
  portfolio(m, "growth", undefined, { values: [600_000, 300_000, 100_000] });
  m.useAtlasStore.setState({
    holdings: [...store(m).holdings, holding("h_eur_fund", "Fictional European Equity Fund", "equity", 200_000, { currency: "EUR", country: "DE" })] as never,
    fxRates: [],
  });
  store(m).setDraftTarget("equity", 60);
  store(m).setDraftTarget("fixed_income", 35);
  store(m).setDraftTarget("cash", 5);
  const { positionEditRecommendation } = await import("@/engines/allocationDesk");
  const h = (id: string) => store(m).holdings.find((x) => x.id === id)!;
  store(m).addDraftEdit(positionEditRecommendation({ holding: h(EQUITY), kind: "reduce", amount: 50_000, reportingCurrency: "USD", id: "rec_eq", now: NOW }));
  store(m).addDraftEdit(positionEditRecommendation({ holding: h(BONDS), kind: "increase", amount: 50_000, reportingCurrency: "USD", id: "rec_bd", now: NOW }));
  m.useAtlasStore.setState({ recommendations: store(m).recommendations.map((r) => ({ ...r, ...approved })) });
}

describe("a partially valued scope withholds target comparisons (Codex finding 2)", () => {
  it("Case P: the meeting chart states valued-only shares, names what is left out and prints no target", async () => {
    await caseP();
    const page = section(await doc("executive-v4", "meeting"), "meeting-portfolio");
    expect(page).toContain("Equity: 60.0% to 55.0% (−5.0 points)");
    expect(page).toContain("Fixed Income: 30.0% to 35.0% (+5.0 points)");
    expect(page).toContain("Cash & Equivalents stays at 10.0%.");
    expect(page).toContain("Percentages are shares of the valued holdings only ($1,000,000), from the current draft.");
    expect(page).toContain("Not valued: Fictional European Equity Fund (no EUR to USD exchange rate).");
    expect(page).toContain("Target comparisons are withheld until every holding in the investment scope is valued.");
    // No target mark, legend or value: the only "Target" left is the sentence saying comparisons are withheld.
    expect(page.replace("Target comparisons are withheld", "")).not.toContain("Target");
    expect(page).not.toMatch(/differs from the target mix/);
  });

  it("Case P: the v4 full client proposal withholds the target column and comparison, and labels the equity move", async () => {
    await caseP();
    const story = section(await doc("executive-v4", "full"), "your-proposal");
    expect(story).not.toMatch(/differs from the target mix/);
    expect(story).not.toMatch(/\bTarget\b/);
    const all = textOf(await doc("executive-v4", "full"));
    expect(all).toContain("Equity moves from 60.0% to 55.0% of the valued holdings in the investment scope");
  });
});

describe("the meeting proposal's disclosures describe the meeting proposal", () => {
  it("names where each value's source is listed, and the advisor-entered rate actually used", async () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000, ...approved });
    m.useAtlasStore.setState({
      recommendations: [r],
      workingDraft: { ...store(m).workingDraft, memberIds: [r.id] },
      holdings: [...store(m).holdings, holding("h_eur_fund", "Fictional European Equity Fund", "equity", 100_000, { currency: "EUR", country: "DE", valuationDate: "2026-12-20" })] as never,
      fxRates: [{ base: "EUR", quote: "USD", rate: 1.1, asOf: "2026-12-20", source: "Manual" }] as never,
    });
    const next = section(await doc("executive-v4", "meeting"), "meeting-next");
    expect(next).not.toContain("Each value's source and recorded date are listed in this proposal.");
    expect(next).toContain("Each value's source and recorded date are listed in the full client proposal and the advisor record.");
    expect(next).not.toContain("is shown with the provider and date recorded at the time");
    expect(next).not.toMatch(/are reference rates obtained from public sources/);
    expect(next).toContain("The exchange rates used in this proposal are advisor-entered (manual) rates");
    // The full client proposal lists each value's source, so its approved text is unchanged there.
    expect(textOf(await doc("executive-v4", "full"))).toContain("Each value's source and recorded date are listed in this proposal.");
  });

  it("sets the meeting disclosures at 9 pt or larger", async () => {
    const { MEETING_CSS } = await import("@/pdf/styles/pdfStyles");
    const size = /\.pdf-meeting-disclosures \.pdf-disclosure\{[^}]*font-size:([\d.]+)pt/.exec(MEETING_CSS);
    expect(size).not.toBeNull();
    expect(Number(size![1])).toBeGreaterThanOrEqual(9);
  });
});

describe("approval lists rationale statements that contradict recorded facts (never rewriting them)", () => {
  async function lindqvist(rationale: string) {
    portfolio(m, "growth", undefined, { values: [1_200_000, 300_000, 150_000] });
    m.useAtlasStore.setState({
      holdings: [...store(m).holdings, holding("h_aapl", "Apple Inc.", "equity", 650_000, { assetType: "stock", ticker: "AAPL" })] as never,
    });
    const r = rec({ id: "r_aapl", relatedHoldingId: "h_aapl", actionAmount: 350_000, title: "Reduce Apple", rationale, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const { approvalUncertainties } = await import("@/engines/approvalUncertainties");
    const s = store(m);
    return approvalUncertainties({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(NOW) } }).filter((u) => u.kind === "statement");
  }

  it("flags a stated gain on a sale whose cost basis isn't recorded", async () => {
    const found = await lindqvist("Fictional. The sale will realise a gain whose size we cannot state.");
    expect(found.map((u) => u.text)).toEqual(["Rationale check: “Reduce Apple” says the sale realizes a gain, but no cost basis is recorded for Apple Inc., so a gain or loss can't be stated."]);
  });

  it("flags 'largest' when another holding in the scope is larger (Equity Fund 1,200,000 = 52.2% against Apple 650,000 = 28.3% of 2,300,000)", async () => {
    const found = await lindqvist("Fictional. Apple is now the single largest exposure in the household.");
    expect(found.map((u) => u.text)).toEqual(["Rationale check: “Reduce Apple” calls Apple Inc. the largest holding, but Fictional Equity Fund is larger in the investment scope (52.2% against 28.3%)."]);
  });

  it("does not flag a qualified claim that the records support ('largest single-company position')", async () => {
    expect(await lindqvist("Fictional. Apple is the largest single-company position.")).toEqual([]);
  });

  it("does not flag a gain or loss when the cost basis is recorded", async () => {
    portfolio(m, "growth");
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === EQUITY ? { ...h, costBasis: 200_000 } : h)) });
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, rationale: "The sale realizes a gain.", ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const { approvalUncertainties } = await import("@/engines/approvalUncertainties");
    const s = store(m);
    const found = approvalUncertainties({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(NOW) } });
    expect(found.filter((u) => u.kind === "statement")).toEqual([]);
  });
});

describe("How calculated states each scenario's approval basis and marks incomplete figures beside them", () => {
  async function explain() {
    const s = store(m);
    const { compareScenarios } = await import("@/engines/scenarioComparison");
    const { explainScopeGroup } = await import("@/engines/calculationExplain");
    const c = compareScenarios({
      holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"),
      accounts: s.accounts,
      recommendations: s.recommendations,
      drafts: [s.workingDraft, ...s.alternatives],
      fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(NOW) },
      fxRates: s.fxRates,
      client: s.client,
      snapshots: s.snapshots,
    });
    return explainScopeGroup(c, c.groups[0].key);
  }
  const ex = (g: Awaited<ReturnType<typeof explain>>, key: string) => g.explanations.find((e) => e.key === key)!;

  it("an approved scenario is not described as unapproved", async () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const g = await explain();
    expect(ex(g, "value").rows.find((x) => x.label === "Basis")!.cells).toEqual(["Recorded holdings", "From approved actions (its one action)"]);
    expect(ex(g, "liquidity").rows.find((x) => x.label === "Cash in scope")!.cells).toEqual(["$25,000 (recorded)", "$325,000 (after approved actions)"]);
    const notes = g.explanations.flatMap((e) => e.notes).join(" ");
    expect(notes).not.toMatch(/before approval|nothing here is approved|whether or not they are approved/);
  });

  it("an unapproved scenario is a simulation, said beside its figures", async () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000 });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const g = await explain();
    expect(ex(g, "value").rows.find((x) => x.label === "Basis")!.cells).toEqual(["Recorded holdings", "Simulation: 0 of 1 action approved"]);
    expect(ex(g, "liquidity").rows.find((x) => x.label === "Cash in scope")!.cells).toEqual(["$25,000 (recorded)", "$325,000 (simulated)"]);
  });

  it("a partially valued scope is marked beside the value and names the missing rate", async () => {
    await caseP();
    const g = await explain();
    expect(ex(g, "value").rows.find((x) => x.label === "Investment scope value")!.cells).toEqual(["$1,000,000 (valued holdings only)", "$1,000,000 (valued holdings only)"]);
    expect(ex(g, "value").notes).toContain("Not valued, so left out of every figure: Fictional European Equity Fund (EUR 200,000; no EUR to USD exchange rate).");
  });
});

describe("the meeting proposal's fee statement matches the fees recorded", () => {
  // The synthetic ETF Model C lists a platform fee (0.10%) beside its instrument fee: "no advisory fee is recorded"
  // would be untrue beside it.
  async function sleeveDocument() {
    const u = await import("@/data/umaStory");
    const sp = await import("@/engines/strategyProposals");
    store(m).startNewClient();
    m.useAtlasStore.setState({ client: { ...store(m).client, fullName: "Fictional Managed Household", proposalOutputCurrency: "USD" }, accounts: [u.UMA_ACCOUNT], holdings: [u.UMA_CASH], recommendations: [] });
    const st = store(m);
    st.setDraftScope([u.UMA_ACCOUNT.id]);
    st.setAccountFunding(u.UMA_ACCOUNT.id, { cashHoldingId: u.UMA_CASH.id, reserve: 5_000, reserveCurrency: "USD" });
    st.addSyntheticLibrary();
    const s = store(m);
    const holdings = m.normalizeHoldings(s.holdings, s.fxRates, "USD");
    const plan = sp.sleevePlan({ model: u.UMA_STRATEGY_MODEL, strategies: s.strategies, basis: sp.accountBasis({ account: s.accounts[0], holdings, fx: { reportingCurrency: "USD", rates: s.fxRates } }) });
    store(m).addDraftEdit(sp.sleevePurchases({ plan, accountId: u.UMA_ACCOUNT.id, ids: { group: "grp_fee", rec: (sid: string) => `rec_fee_${sid}` }, now: NOW }));
    m.useAtlasStore.setState({ recommendations: store(m).recommendations.map((r) => ({ ...r, ...approved })) });
    return textOf(await doc("executive-v4", "meeting"));
  }

  it("does not say no advisory fee is recorded when a strategy lists a platform fee", async () => {
    const text = await sleeveDocument();
    expect(text).toContain("platform 0.10% of assets in the sleeve");
    expect(text).not.toContain("No advisory, custody or trading fee is recorded in this proposal.");
    expect(text).toContain("No custody or trading fee is recorded in this proposal; an advisory, platform or all-in fee appears only where a strategy above lists it.");
  });

  it("keeps the plain statement when no strategy lists one", async () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    expect(textOf(await doc("executive-v4", "meeting"))).toContain("No advisory, custody or trading fee is recorded in this proposal.");
  });
});

describe("the remaining release cases (PR214_CORRECTIONS.md §7)", () => {
  // Expected values by hand on the allocation fixture (equity fund 350,000, core bond fund 125,000, cash 25,000, USD).
  it("Keep current: nothing changes, so no holding count, no trade figures and no change in points", async () => {
    portfolio(m, "growth");
    const r = rec({ id: "r_keep", type: "hold", title: "Keep current", rationale: "Fictional: the mix already fits the reviewed objectives.", ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const html = await doc("executive-v4", "meeting");
    expect(textOf(section(html, "meeting-summary"))).toContain("Holdings that change (cash included) None");
    expect(textOf(section(html, "meeting-summary"))).toContain("We recommend keeping your current holdings.");
    const page = textOf(section(html, "meeting-portfolio"));
    expect(page).toContain("Equity stays at 70.0%. Fixed Income stays at 25.0%. Cash & Equivalents stays at 5.0%.");
    expect(page).toContain("Fictional: the mix already fits the reviewed objectives.");
    expect(page).not.toMatch(/points|Bought|Sold|unrounded/);
  });

  it("A same-exposure swap only (Codex, 51dc0a5): the allocation doesn't change, but the 8,000 sold and bought are shown", async () => {
    // By hand: a tax-loss harvest of 8,000 of the equity fund sells that lot and buys its replacement, so 8,000 is sold
    // and 8,000 bought; the class values, and cash (25,000), stay where they are, so the change in cash is 0.
    portfolio(m, "growth");
    const r = rec({ id: "r_tlh", type: "tax_loss_harvest", title: "Harvest a loss", relatedHoldingId: EQUITY, relatedAccountId: ACC, actionAmount: 8_000, rationale: "Fictional: realise a loss and keep the exposure.", ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const html = await doc("executive-v4", "meeting");
    const page = textOf(section(html, "meeting-portfolio"));
    expect(page).toContain("The allocation by asset class doesn't change.");
    expect(page).toContain("Bought $8,000 Sold $8,000 Change in cash $0");
    expect(page).toContain("Bought and sold are gross");
  });

  it("Partial withdrawal funding: 20,000 of the 50,000 withdrawal is set aside and the other 30,000 is named", async () => {
    // Trim the equity fund by 100,000 into cash: eligible cash 25,000 + 100,000 = 125,000; the confirmed 20,000 is set
    // aside for the 50,000 withdrawal, leaving 30,000 not set aside.
    portfolio(m, "growth");
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 50_000, currency: "USD", timing: "within_1_year" });
    store(m).recordDiscoveryReview();
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    expect(store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 20_000 })).toEqual({ ok: true });
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const html = await doc("executive-v4", "meeting");
    expect(textOf(section(html, "meeting-summary"))).toContain("Planned withdrawal $20,000 of $50,000 set aside");
    const page = textOf(section(html, "meeting-considerations"));
    expect(page).toContain("$30,000 of the planned withdrawal isn't set aside in cash in the accounts this proposal covers.");
    expect(page).toContain("Fictional Taxable Account keeps $20,000 in cash for it; after the proposed changes its eligible cash is $125,000.");
    expect(page).toContain("$20,000 of the $50,000 withdrawal is set aside in the accounts this proposal covers; the other $30,000 isn't set aside in them");
  });

  /** Empty denominator: the scope's only holding is a EUR fund with no EUR to USD rate, so nothing in it is valued. */
  function nothingValued() {
    portfolio(m, "growth");
    m.useAtlasStore.setState({ holdings: [holding("h_eur_fund", "Fictional European Equity Fund", "equity", 200_000, { currency: "EUR", country: "DE" })] as never, fxRates: [] });
  }

  it("Empty denominator: the meeting proposal states that no allocation can be shown, and draws no conclusion", async () => {
    nothingValued();
    const html = await doc("executive-v4", "meeting");
    expect(textOf(section(html, "meeting-summary"))).toContain("Investment scope Not valued");
    const page = textOf(section(html, "meeting-portfolio"));
    expect(page).toContain("No holding in the investment scope has a value yet, so no allocation can be shown. Not valued: Fictional European Equity Fund (no EUR to USD exchange rate).");
    expect(page).not.toMatch(/doesn't change|\(\$0\)|shares of the valued holdings/);
  });

  it("Zero denominator with valued holdings (Codex, a0ce00c): every scope holding is recorded at $0, so no weight or target comparison prints", async () => {
    // By hand: 0 + 0 + 0 = 0 is the denominator, so no percentage exists; the recorded 60 / 35 / 5 target cannot be
    // compared with anything. Nothing is unvalued, so this is not the partial-valuation case.
    portfolio(m, "growth", undefined, { values: [0, 0, 0] });
    store(m).setDraftTarget("equity", 60);
    store(m).setDraftTarget("fixed_income", 35);
    store(m).setDraftTarget("cash", 5);
    const html = await doc("executive-v4", "meeting");
    const page = textOf(section(html, "meeting-portfolio"));
    expect(page).toContain("The holdings in the investment scope are recorded at $0, so no allocation can be shown.");
    expect(page).not.toMatch(/0\.0%|differs from the target mix|Target|stays at/);
    expect(textOf(section(await doc("executive-v4", "full"), "your-proposal"))).not.toMatch(/differs from the target|Target/);
  });

  it("Zero recommended denominator (Codex, b4f38dd): paying the loan from all $100,000 of the scope's cash leaves no recommended weight", async () => {
    // By hand: the scope holds only 100,000 of cash, 100% now; the approved 100,000 paydown of a loan held in another
    // account takes all of it, so the recommended total is 0 and no recommended weight (or target comparison) exists.
    portfolio(m, "growth", undefined, { values: [0, 0, 100_000] });
    m.useAtlasStore.setState({
      accounts: [...store(m).accounts, { ...account("acc_loan", "Fictional Loan Account"), isLiabilityAccount: true }] as never,
      holdings: [
        ...store(m).holdings.filter((h) => h.id === CASH),
        holding("h_loan", "Fictional Personal Loan", "cash", -150_000, { assetClass: "liability", assetType: "mortgage_liability", isLiability: true, liquidity: "illiquid" }, "acc_loan"),
      ] as never,
    });
    store(m).setDraftScope([ACC]);
    store(m).setDraftTarget("equity", 60);
    store(m).setDraftTarget("fixed_income", 35);
    store(m).setDraftTarget("cash", 5);
    const r = rec({ id: "r_pay", type: "pay_down_debt", title: "Pay down the loan", relatedHoldingId: "h_loan", actionAmount: 100_000, ...approved });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const page = textOf(section(await doc("executive-v4", "meeting"), "meeting-portfolio"));
    expect(page).toContain("Your investment scope is valued at $100,000 now and $0 recommended, so no allocation comparison can be shown.");
    expect(page).not.toMatch(/0\.0%|less than 0\.1 point|differs from the target mix|Target/);
    expect(textOf(section(await doc("executive-v4", "full"), "your-proposal"))).not.toMatch(/0\.0%|differs from the target|Target/);
  });

  it("Empty denominator: How calculated says no weight can be calculated instead of a $0 value", async () => {
    nothingValued();
    const s = store(m);
    const { compareScenarios } = await import("@/engines/scenarioComparison");
    const { explainScopeGroup } = await import("@/engines/calculationExplain");
    const c = compareScenarios({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, drafts: [s.workingDraft, ...s.alternatives], fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(NOW) }, fxRates: s.fxRates, client: s.client, snapshots: s.snapshots });
    const g = explainScopeGroup(c, c.groups[0].key);
    const of = (k: string) => g.explanations.find((e) => e.key === k)!;
    expect(of("value").rows.find((x) => x.label === "Investment scope value")!.cells).toEqual(["No valued holdings", "No valued holdings"]);
    expect(of("allocation").notes).toContain("No holding in the investment scope has a value, so no weight can be calculated.");
    expect(of("allocation").notes.join(" ")).not.toContain("These are shares of the valued holdings only");
  });
});
