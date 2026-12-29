import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACC, BONDS, CASH, EQUITY, load, store, type M } from "../support/allocationFixture";
import { rec, standaloneTrim } from "./support";

// ACCEPTANCE_CORRECTIONS.md finding 4: before approval, the material uncertainties the version would carry are listed
// from the shared evaluator (unknown cost basis and tax treatment, remaining concentration, allocation-target
// deviations, stale valuations, unconfirmed assumptions and implementation dependencies), and readiness is said to be
// technical, not a judgment of suitability or completeness. Nothing is invented and no approval gate changes.
// Fictional USD 500,000 account: equity 350,000, core bond fund 125,000, cash 25,000, valued 31 Oct 2026.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
const T0 = "2026-12-22T12:00:00Z";
let m: M & typeof import("@/engines/approvalUncertainties");
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  m = { ...(await load()), ...(await import("@/engines/approvalUncertainties")) };
});
afterEach(() => vi.useRealTimers());

function uncertainties() {
  const s = store(m);
  const holdings = m.normalizeHoldings(s.holdings, s.fxRates, s.client.proposalOutputCurrency);
  return m.approvalUncertainties({
    holdings,
    accounts: s.accounts,
    recommendations: s.recommendations,
    draft: s.workingDraft,
    fx: { reportingCurrency: "USD", rates: s.fxRates, now: new Date(T0) },
    classifications: s.classifications,
    client: s.client,
  });
}
const kinds = (u: ReturnType<typeof uncertainties>) => u.map((x) => x.kind);
const textOfKind = (u: ReturnType<typeof uncertainties>, kind: string) => u.filter((x) => x.kind === kind).map((x) => x.text).join(" ");

/** The trim, approved, with the equity holding a single company's stock and targets of 60 / 35 / 5. */
function trimmedStock(over: Parameters<typeof rec>[0] = {}) {
  standaloneTrim(m, { approvedByAdvisor: true, status: "approved", ...over });
  m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === EQUITY ? { ...h, assetName: "Fictional Industrial Co.", assetType: "stock" } : h)) as never });
  for (const [c, pct] of Object.entries({ equity: 60, fixed_income: 35, cash: 5 })) store(m).setDraftTarget(c as never, pct);
}

describe("finding 4: the uncertainties an approval carries", () => {
  it("names unknown tax facts, remaining concentration, target deviations and stale valuations from the evaluator", () => {
    trimmedStock();
    const u = uncertainties();
    expect(kinds(u)).toEqual(expect.arrayContaining(["tax", "concentration", "targets", "valuation"]));
    // Unknown cost basis and tax treatment: never zero, never inferred from the account type.
    expect(textOfKind(u, "tax")).toContain("Fictional Industrial Co.'s cost basis isn't recorded");
    expect(textOfKind(u, "tax")).toContain("Fictional Taxable Account's tax treatment isn't recorded");
    expect(textOfKind(u, "tax")).toMatch(/gain or loss and its tax aren't known/);
    // Remaining concentration after the proposal: 50,000 of 500,000.
    expect(textOfKind(u, "concentration")).toContain("Fictional Industrial Co. is still 10.0% of the investment scope after the proposal");
    // Target deviations beyond the documented tolerance, after the proposal: equity 10% against 60%, cash 65% against 5%.
    expect(textOfKind(u, "targets")).toContain("Equity 10.0% against a 60.0% target");
    expect(textOfKind(u, "targets")).toContain("Cash & Equivalents 65.0% against a 5.0% target");
    // Stale valuations in the scope: valued 31 Oct 2026, 52 days before the approval.
    expect(textOfKind(u, "valuation")).toMatch(/3 values in the scope are older than Stratovell's valuation policy/);
    // Each item leads somewhere it can be resolved.
    for (const x of u) expect(x.href).toMatch(/^\//);
  });

  it("says readiness is technical, not a judgment of suitability or completeness", () => {
    expect(m.READINESS_IS_NOT_SUITABILITY).toMatch(/doesn't establish that the proposal is suitable for the client or complete/);
  });

  it("lists nothing it can't support: recorded facts, aligned targets and fresh values leave no item", () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved", actionAmount: 0.01 });
    const s = store(m);
    m.useAtlasStore.setState({
      accounts: s.accounts.map((a) => ({ ...a, taxTreatment: { value: "taxable", reviewedAt: T0 } })) as never,
      holdings: s.holdings.map((h) => ({ ...h, valuationDate: "2026-12-20", costBasis: h.assetClass === "cash" ? undefined : 100_000 })) as never,
    });
    for (const [c, pct] of Object.entries({ equity: 70, fixed_income: 25, cash: 5 })) store(m).setDraftTarget(c as never, pct);
    expect(uncertainties()).toEqual([]);
  });

  it("names purchases that depend on sales in the same account being placed first", () => {
    trimmedStock();
    const buy = rec({ id: "r_buy", type: "buy", title: "Add to the core bond fund", relatedHoldingId: BONDS, actionAmount: 200_000, approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, buy], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, buy.id] } });
    expect(textOfKind(uncertainties(), "dependency")).toContain("Purchases in Fictional Taxable Account are paid for with the proceeds of its sales, so the sales must be placed first.");
  });

  // Codex review of 88554c0 (P2): a same-exposure swap sells the lot while leaving the value unchanged, and a sale can
  // be offset by a purchase of the same holding; both still realize a gain or loss on the lot sold.
  it("names the tax facts of a sale that leaves the holding's value unchanged", () => {
    trimmedStock();
    const swap = rec({ id: "r_tlh", type: "tax_loss_harvest", title: "Harvest the loss", relatedHoldingId: EQUITY, actionAmount: 50_000, approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({ recommendations: [swap], workingDraft: { ...store(m).workingDraft, memberIds: [swap.id] } });
    const u = uncertainties();
    expect(textOfKind(u, "tax")).toContain("Fictional Industrial Co.'s cost basis isn't recorded");
  });

  it("names the tax facts of a sale offset by a purchase of the same holding", () => {
    trimmedStock({ actionAmount: 100_000 });
    const buy = rec({ id: "r_rebuy", type: "buy", title: "Buy it back", relatedHoldingId: EQUITY, actionAmount: 100_000, approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, buy], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, buy.id] } });
    expect(textOfKind(uncertainties(), "tax")).toContain("Fictional Industrial Co.'s cost basis isn't recorded");
  });

  // Codex review of 88554c0 (P2): a new investment the proposal buys is a proposed-only position on the desk; its
  // reviewed classification decides whether it is a single holding to report, as for any holding already held.
  it("names a concentration created by a newly proposed investment, and not one in a reviewed fund", () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    // The purchase is paid from the account's eligible cash (25,000 plus the trim's 300,000).
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    const buyNew = (securityType: "stock" | "etf") =>
      rec({
        id: "r_new",
        type: "buy",
        title: "Buy a new investment",
        actionAmount: 300_000,
        approvedByAdvisor: true,
        status: "approved",
        destination: {
          id: "dest_fictional_new",
          name: "Fictional Harbor Works",
          assetClass: "equity",
          accountId: ACC,
          currency: "USD",
          candidate: {
            origin: "research",
            identifier: { type: "ticker", value: "ZZHW" },
            suggested: { assetClass: "equity" },
            review: { identifiedAt: T0, reviewedAt: T0, valuation: { price: 10, currency: "USD", asOf: "2026-12-20", source: "Fictional quote" }, classification: { source: "advisor", assetClass: "equity", securityType } },
          },
        } as never,
      });
    const withNew = (securityType: "stock" | "etf") => {
      const r = buyNew(securityType);
      m.useAtlasStore.setState({ recommendations: [...store(m).recommendations.filter((x) => x.id !== "r_new"), r], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds.filter((x) => x !== "r_new"), r.id] } });
      return uncertainties();
    };
    // 300,000 of the 500,000 scope.
    expect(textOfKind(withNew("stock"), "concentration")).toContain("Fictional Harbor Works would be 60.0% of the investment scope after the proposal");
    expect(textOfKind(withNew("etf"), "concentration")).not.toContain("Fictional Harbor Works");
  });

  it("names a withdrawal funded only once the approved trades are placed, and a funding note, as assumptions", () => {
    trimmedStock();
    const s = store(m);
    s.setDiscoveryAnswer("liquidity", { need: "planned", amount: 100_000, currency: "USD", timing: "within_1_year" });
    s.recordDiscoveryReview();
    s.setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 100_000 });
    const text = textOfKind(uncertainties(), "assumption");
    expect(text).toContain("The withdrawal is funded only once the approved trades are placed: recorded eligible cash today is $25,000, below the $100,000 reserve.");
  });

  // Independent review of bdb9512: a reserve that covers only part of the withdrawal is named as the reserve, and the
  // rest of the withdrawal stays an open point before approval, with or without a funding note.
  it("a reserve covering only part of the withdrawal: the reserve, not the withdrawal, waits on the trades; the rest stays open", () => {
    trimmedStock();
    const s = store(m);
    s.setDiscoveryAnswer("liquidity", { need: "planned", amount: 100_000, currency: "USD", timing: "within_1_year" });
    s.recordDiscoveryReview();
    s.setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 50_000 });
    let text = textOfKind(uncertainties(), "assumption");
    expect(text).not.toMatch(/withdrawal is (fully )?funded/i);
    expect(text).toContain("The $50,000 reserve is funded only once the approved trades are placed: recorded eligible cash today is $25,000, below that reserve.");
    expect(text).toContain("The other $50,000 of the $100,000 withdrawal has no recorded funding.");
    store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 50_000, assumptions: "The rest comes from the client's fictional bank savings." });
    text = textOfKind(uncertainties(), "assumption");
    expect(text).not.toMatch(/withdrawal is (fully )?funded/i);
    expect(text).toContain("The other $50,000 of the $100,000 withdrawal relies on your funding note, not on recorded cash.");
    expect(text).not.toContain("has no recorded funding");
  });
});
