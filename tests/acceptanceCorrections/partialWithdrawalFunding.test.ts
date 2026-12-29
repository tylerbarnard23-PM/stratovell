import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@/domain/types";
import { load, store, type M } from "../support/allocationFixture";
import { household, IRA, IRA_VXUS } from "../support/okaforTwoAccounts";

// ACCEPTANCE_CORRECTIONS.md finding 3, independent review of bdb9512: a reserve that covers only part of a withdrawal.
// Funding the reserve is never said as funding the withdrawal, the unfunded rest is stated wherever the funding is, and
// recorded cash, approved actions awaiting their trades and unapproved simulated actions are told apart.
// Fictional Okafor household: a $100,000 withdrawal, a $50,000 reserve in the IRA, whose recorded eligible cash is held
// at $10,000 (its locked approved value), raised by a proposed $50,000 sale.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
const T0 = "2026-12-29T12:00:00Z";
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/liquidityPlan")), ...(await import("@/engines/allocationDesk")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  m = { ...(await load()), ...(await extra()) };
  household(m);
});
afterEach(() => vi.useRealTimers());

const NOTE = "The other $50,000 comes from the client's bank savings, outside this proposal.";
const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
function setup(sale: "approved" | "simulated", note?: string) {
  const cash = cashOf(IRA);
  m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === cash.id ? { ...h, proposalApprovedValue: { amount: 10_000, currency: "USD", source: { kind: "statement", asOf: "2026-12-01", confidence: "high" } } as typeof h.proposalApprovedValue } : h)) });
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 100_000, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
  store(m).setAccountFunding(IRA, { cashHoldingId: cash.id, reserve: 0, reserveCurrency: "USD" });
  const approved = sale === "approved";
  const r = { id: "r_raise", type: "raise_cash", title: "Raise cash for the withdrawal", rationale: "Fictional", priority: "high", relatedHoldingId: IRA_VXUS, relatedAccountId: IRA, actionAmount: 50_000, approvedByAdvisor: approved, status: approved ? "approved" : "draft", includeInPdf: false, currency: "USD", createdAt: T0, updatedAt: T0 } as Recommendation;
  m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, r], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, r.id] } });
  expect(store(m).confirmLiquidityReserve({ accountId: IRA, reserve: 50_000, ...(note ? { assumptions: note } : {}) })).toEqual({ ok: true });
}
function desk(view: "draft" | "approved" = "draft") {
  const s = store(m);
  return m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view });
}
function plan() {
  const s = store(m);
  const p = m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, others: s.alternatives, fxRates: s.fxRates, desk: desk(), approved: desk("approved") });
  if (p.status !== "planned") throw new Error("planned");
  return p;
}
const review = () => m.liquidityReview(plan(), desk(), store(m).workingDraft);
const reviewText = () => {
  const r = review();
  return [...r.lines.map((l) => l.text), ...r.steps.map((s) => s.detail)].join(" ");
};
// Wording that would say the whole withdrawal is (or will be) funded.
const WHOLE_FUNDED = /withdrawal is (fully )?funded|withdrawal is funded only once|fully funded/i;

describe("a $50,000 reserve for a $100,000 withdrawal, raised by a proposed sale", () => {
  for (const sale of ["approved", "simulated"] as const)
    for (const note of [undefined, NOTE]) {
      const label = `${sale} sale, ${note ? "with" : "without"} a funding note`;
      it(`${label}: the reserve's funding is never the withdrawal's, and the other $50,000 stays outstanding`, () => {
        setup(sale, note);
        const p = plan();
        expect(p.funding).toMatchObject({ state: "partial", uncovered: 50_000, basis: sale, recorded: 10_000, after: 60_000, noted: !!note });
        const msg = m.liquidityMessage(p);
        expect(msg).not.toMatch(WHOLE_FUNDED);
        const rest = note ? "the other $50,000 of the $100,000 withdrawal relies on your funding note" : "the other $50,000 of the $100,000 withdrawal has no recorded funding";
        // The cash basis sentence names the reserve as what is funded, and keeps the outstanding rest.
        if (sale === "simulated")
          expect(msg).toContain(`With the draft's unapproved actions simulated, the reserve's cash would be $60,000 (recorded today: $10,000); the $50,000 reserve is funded only once those actions are approved and their trades placed, and ${rest}.`);
        else expect(msg).toContain(`After the approved actions the reserve's cash is $60,000 (recorded today: $10,000): the $50,000 reserve is funded once those trades are placed, and ${rest}.`);
        // Before you approve and the readiness step: the same distinction, the rest still stated.
        const lines = reviewText();
        expect(lines).not.toMatch(WHOLE_FUNDED);
        expect(lines).toContain("$50,000");
        expect(lines).toContain(sale === "simulated" ? "held only in the simulated draft ($10,000 recorded today)" : "funded only once the approved trades are placed ($10,000 recorded today)");
      });
    }

  it("recorded cash that already holds the reserve still names the other $50,000 as outstanding", () => {
    setup("approved");
    const cash = cashOf(IRA);
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === cash.id ? { ...h, proposalApprovedValue: { ...h.proposalApprovedValue!, amount: 75_000 } } : h)) });
    const p = plan();
    expect(p.funding).toMatchObject({ state: "partial", basis: "recorded", uncovered: 50_000 });
    const msg = m.liquidityMessage(p);
    expect(msg).toContain("Partly funded: the $50,000 reserve in Okafor Rollover IRA covers part of the withdrawal; the other $50,000 has no recorded funding.");
    expect(msg).not.toMatch(WHOLE_FUNDED);
  });

  it("recorded cash that isn't known is said as not known, never as $0", () => {
    for (const sale of ["approved", "simulated"] as const) {
      setup(sale);
      const p = plan();
      // The desk can't always value the recorded line on its own (it is shown here directly on the plan's figures).
      const unknown = { ...p, funding: { ...p.funding!, recorded: null } } as typeof p;
      const msg = m.liquidityMessage(unknown);
      expect(msg).not.toContain("$0");
      expect(msg).not.toContain("recorded today: $");
      const r = m.liquidityReview(unknown, desk(), store(m).workingDraft);
      const lines = [...r.lines.map((l) => l.text), ...r.steps.map((s) => s.detail)].join(" ");
      expect(lines).not.toContain("$0");
      expect(lines).toContain("recorded cash not known");
      // A fully funded reserve on an unknown recorded balance reads the same way.
      const full = { ...p, funding: { state: "funded", accountName: "Okafor Rollover IRA", reserve: 50_000, currency: "USD", basis: sale, recorded: null, after: 60_000 } } as typeof p;
      const fullLines = m.liquidityReview(full, desk(), store(m).workingDraft).lines.map((l) => l.text).join(" ");
      expect(fullLines).not.toContain("$0");
      expect(fullLines).toContain("recorded cash not known");
      household(m);
    }
  });
});
