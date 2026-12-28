import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@/domain/types";
import { load, store, type M } from "../support/allocationFixture";
import { household, IRA, IRA_VXUS } from "../support/okaforTwoAccounts";

// ACCEPTANCE_CORRECTIONS.md finding 3: recorded cash, simulated draft cash, approved proposed cash, the reserve and the
// unfunded part are told apart, and an unapproved simulated action never reads as funding the client's withdrawal.
// Fictional Okafor household: the IRA holds $96,990 of recorded cash.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
const T0 = "2026-12-27T12:00:00Z";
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

const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
function setup(withdrawal: number, sell?: { amount: number; approved: boolean }) {
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: withdrawal, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
  store(m).setAccountFunding(IRA, { cashHoldingId: cashOf(IRA).id, reserve: 0, reserveCurrency: "USD" });
  if (sell) {
    const r = { id: "r_raise", type: "raise_cash", title: "Raise cash for the withdrawal", rationale: "Fictional", priority: "high", relatedHoldingId: IRA_VXUS, relatedAccountId: IRA, actionAmount: sell.amount, approvedByAdvisor: sell.approved, status: sell.approved ? "approved" : "draft", includeInPdf: false, currency: "USD", createdAt: T0, updatedAt: T0 } as Recommendation;
    m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, r], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, r.id] } });
  }
  expect(store(m).confirmLiquidityReserve({ accountId: IRA, reserve: withdrawal })).toEqual({ ok: true });
}
function desk(view: "draft" | "approved" = "draft") {
  const s = store(m);
  return m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view });
}
function plan() {
  const s = store(m);
  return m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, others: s.alternatives, fxRates: s.fxRates, desk: desk(), approved: desk("approved") });
}
const review = () => m.liquidityReview(plan(), desk(), store(m).workingDraft);

describe("liquidity and funding language", () => {
  it("recorded cash that already holds the reserve is funded, as before", () => {
    setup(50_000);
    expect(m.liquidityMessage(plan())).toContain("The withdrawal is fully funded: Okafor Rollover IRA's eligible cash holds the $50,000 reserve.");
  });

  it("an unapproved simulated sale never reads as funding the withdrawal", () => {
    setup(120_000, { amount: 50_000, approved: false });
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "funded", basis: "simulated", recorded: 96_990 });
    // The proposal's cash: recorded today, and the draft's as a simulation.
    expect(p.recordedCash).toBeGreaterThan(0);
    expect(p.proposedCash.amount - p.recordedCash).toBeCloseTo(50_000, 6);
    expect(p.simulated).toBe(true);
    const msg = m.liquidityMessage(p);
    expect(msg).not.toMatch(/fully funded|funded in the approved|withdrawal is funded(?! only once)/i);
    expect(msg).toContain("Not funded yet: Okafor Rollover IRA's recorded eligible cash is $96,990, below the $120,000 reserve.");
    expect(msg).toContain("With the draft's unapproved actions simulated it would be $146,990");
    const lines = review().lines.map((l) => l.text).join(" ");
    expect(lines).not.toMatch(/fully funded/);
    expect(lines).toContain("simulated");
    expect(lines).toContain("$96,990 recorded");
  });

  it("an approved sale funds it in the approved proposal, still not in the recorded cash", () => {
    setup(120_000, { amount: 50_000, approved: true });
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "funded", basis: "approved" });
    const msg = m.liquidityMessage(p);
    expect(msg).not.toMatch(/fully funded/);
    expect(msg).toContain("Funded in the approved proposal: Okafor Rollover IRA's eligible cash after the approved actions is $146,990, holding the $120,000 reserve. Its recorded cash today is $96,990, so the withdrawal is funded only once those trades are placed.");
  });

  // Codex review of 9cf2515 (P2): the basis follows the cash that funds the reserve, not whether some other member of
  // the draft is unapproved. An unrelated unapproved Hold leaves the approved sale's funding approved.
  it("an approved sale still funds it in the approved proposal when an unrelated action is unapproved", () => {
    setup(120_000, { amount: 50_000, approved: true });
    const hold = { id: "r_hold", type: "hold", title: "Keep the fund", rationale: "Fictional", priority: "low", relatedHoldingId: IRA_VXUS, relatedAccountId: IRA, approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T0, updatedAt: T0 } as Recommendation;
    m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, hold], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, hold.id] } });
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.simulated).toBe(true);
    expect(p.funding).toMatchObject({ state: "funded", basis: "approved", after: 146_990 });
    expect(m.liquidityMessage(p)).toContain("Funded in the approved proposal: Okafor Rollover IRA's eligible cash after the approved actions is $146,990");
  });

  it("a reserve the approved actions alone don't cover stays simulated", () => {
    setup(120_000, { amount: 50_000, approved: false });
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "funded", basis: "simulated" });
  });

  // Codex review of 6b97924 (P2): the recorded cash is the eligible cash line's resolved value, the locked approved value
  // when there is one, as the desk reads it, not its raw native market value.
  it("recorded cash comes from the locked approved value, not the native market value", () => {
    const cash = cashOf(IRA);
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === cash.id ? { ...h, proposalApprovedValue: { amount: 10_000, currency: "USD", source: { kind: "statement", asOf: "2026-12-01", confidence: "high" } } as typeof h.proposalApprovedValue } : h)) });
    setup(50_000, { amount: 50_000, approved: true });
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "funded", basis: "approved", recorded: 10_000, after: 60_000 });
    expect(m.liquidityMessage(p)).not.toMatch(/fully funded/);
  });
});

