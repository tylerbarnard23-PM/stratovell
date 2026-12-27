import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, store, textOf, type M } from "../support/allocationFixture";
import { household, IRA } from "../support/okaforTwoAccounts";
import { OKAFOR_ACC } from "../support/okaforFixture";

vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, correction C2 (27 Dec, items 5 and 6): the confirmed reserve's lifecycle and
// the plan's funding state. The confirmation's reserve is the withdrawal's; the account's funding reserve stays the one
// enforced total, and the part above the withdrawal's is the advisor's own. Nothing is released silently, and a
// confirmed amount alone never reads as funded. Fictional Okafor brokerage (cash below $250,000) and IRA ($96,990 cash).

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/liquidityPlan")), ...(await import("@/engines/allocationDesk")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
  household(m);
});
afterEach(() => vi.useRealTimers());

function withdrawal(amount: number | null, timing: "within_1_year" | "over_3_years" = "within_1_year") {
  store(m).setDiscoveryAnswer("liquidity", amount == null ? { need: "none" } : { need: "planned", amount, currency: "USD", timing });
  store(m).recordDiscoveryReview();
}
const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
const own = (accountId: string, reserve: number) => store(m).setAccountFunding(accountId, { cashHoldingId: cashOf(accountId).id, reserve, reserveCurrency: "USD" });
const reserveOf = (accountId: string) => store(m).accounts.find((a) => a.id === accountId)!.funding?.reserve;
const confirm = (accountId: string, reserve: number, assumptions?: string) => expect(store(m).confirmLiquidityReserve({ accountId, reserve, assumptions })).toEqual({ ok: true });
// The app reads every alternative too: they share each account's reserve (Codex on caccd3f).
const status = () => m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings, store(m).alternatives);
function desk() {
  const s = store(m);
  return m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
}
function plan() {
  const s = store(m);
  return m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, others: s.alternatives, fxRates: s.fxRates, desk: desk() });
}
const review = () => m.liquidityReview(plan(), desk(), store(m).workingDraft);

describe("C2 item 5: the reserve lifecycle never erases the advisor's own reserve, and never lets an outdated one survive silently", () => {
  it("confirming adds the withdrawal's reserve to the account's own reserve instead of replacing it", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    expect(reserveOf(IRA)).toBe(70_000);
    expect(status()).toBe("confirmed");
    expect(m.liquidityMessage(plan())).toContain("$50,000 for the withdrawal and $20,000 of its own");
  });

  it("a changed withdrawal amount asks again, and confirming the new amount replaces only the withdrawal's part", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    withdrawal(80_000);
    expect(status()).toBe("stale");
    expect(review().steps[0].label).toBe("Confirm the reserve for the $80,000 withdrawal again");
    confirm(IRA, 80_000);
    expect(reserveOf(IRA)).toBe(100_000);
    expect(status()).toBe("confirmed");
  });

  it("raising the account's reserve elsewhere keeps the confirmation (the extra is its own); lowering it below the withdrawal's part asks again", () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    own(IRA, 65_000);
    expect(status()).toBe("confirmed");
    expect(m.liquidityMessage(plan())).toContain("$50,000 for the withdrawal and $15,000 of its own");
    own(IRA, 40_000);
    expect(status()).toBe("stale");
  });

  it("moving the reserve to another account takes only the withdrawal's part off the old one", () => {
    own(OKAFOR_ACC, 10_000);
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    expect(reserveOf(IRA)).toBe(70_000);
    confirm(OKAFOR_ACC, 50_000);
    expect(reserveOf(IRA)).toBe(20_000);
    expect(reserveOf(OKAFOR_ACC)).toBe(60_000);
    expect(store(m).workingDraft.liquidity?.accountId).toBe(OKAFOR_ACC);
  });

  it("removing the planned withdrawal leaves the confirmation over: named, never kept or released without the advisor", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    withdrawal(null);
    // Nothing is released by itself.
    expect(reserveOf(IRA)).toBe(70_000);
    expect(status()).toBe("left_over");
    const p = plan();
    // The plan stays "none" for every consumer that reads it; the confirmation left over is named beside it.
    expect(p.status).toBe("none");
    if (p.status !== "none") throw new Error("none");
    expect(p.leftOver).toMatchObject({ accountName: "Okafor Rollover IRA", reserve: 50_000, currency: "USD" });
    expect(m.liquidityMessage(p)).toMatch(/^No withdrawal is planned now, but \$50,000 is still kept in Okafor Rollover IRA for the one you confirmed\./);
    const step = review().steps[0];
    expect(step.label).toBe("Release or keep the $50,000 reserve kept for a withdrawal no longer planned");
    expect(step.href).toMatch(/#liquidity$/);
    // Release: only the withdrawal's part comes off; the advisor's own reserve stays.
    expect(store(m).releaseLiquidityReserve({ keep: false })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(20_000);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    expect(review().steps).toEqual([]);
  });

  it("keeping a left-over reserve makes it the account's own, with nothing released", () => {
    withdrawal(50_000, "within_1_year");
    own(IRA, 0);
    confirm(IRA, 50_000);
    withdrawal(50_000, "over_3_years");
    expect(status()).toBe("left_over");
    expect(store(m).releaseLiquidityReserve({ keep: true })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(50_000);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    expect(status()).toBe("not_needed");
  });

  // Codex on e5b7357 (P2): setAccountFunding refuses a funding rule whose cash line no longer resolves, silently. Release
  // and the account move must not clear or move the confirmation when the reserve couldn't actually be reduced.
  it("release with the account's cash line gone keeps the confirmation and says what to fix", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    const cashId = cashOf(IRA).id;
    store(m).removeHolding(cashId);
    withdrawal(null);
    const out = store(m).releaseLiquidityReserve({ keep: false });
    expect(out).toEqual({ ok: false, reason: expect.stringMatching(/Okafor Rollover IRA's eligible cash line no longer resolves.*choose it again under Funding/i) });
    expect(reserveOf(IRA)).toBe(70_000);
    expect(store(m).workingDraft.liquidity).toMatchObject({ accountId: IRA, reserve: 50_000 });
  });

  it("moving the reserve away from an account whose cash line is gone is refused, and nothing moves", () => {
    own(IRA, 20_000);
    own(OKAFOR_ACC, 0);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    store(m).removeHolding(cashOf(IRA).id);
    const out = store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 50_000 });
    expect(out).toEqual({ ok: false, reason: expect.stringMatching(/Okafor Rollover IRA's eligible cash line no longer resolves/i) });
    expect(reserveOf(IRA)).toBe(70_000);
    expect(reserveOf(OKAFOR_ACC)).toBe(0);
    expect(store(m).workingDraft.liquidity).toMatchObject({ accountId: IRA, reserve: 50_000 });
  });

  // Codex on 886994f (P2): alternatives share each account's funding rule. A reserve released (or kept as the account's
  // own) in one alternative must not be released again from another's copy of the confirmation.
  it("a reserve released in one alternative can't be released again from another: the advisor's own reserve stays", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    const first = store(m).workingDraft.id;
    store(m).duplicateDraft("Alternative B");
    expect(store(m).workingDraft.liquidity).toMatchObject({ accountId: IRA, reserve: 50_000 });
    withdrawal(null);
    expect(store(m).releaseLiquidityReserve({ keep: false })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(20_000);
    store(m).setActiveDraft(first);
    expect(store(m).workingDraft.id).toBe(first);
    // The other alternative's copy no longer claims a withdrawal reserve the account doesn't hold.
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    expect(status()).not.toBe("left_over");
    expect(store(m).releaseLiquidityReserve({ keep: false }).ok).toBe(false);
    expect(reserveOf(IRA)).toBe(20_000);
  });

  it("a reserve kept as the account's own in one alternative is not offered for release in another", () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    const first = store(m).workingDraft.id;
    store(m).duplicateDraft("Alternative B");
    withdrawal(null);
    expect(store(m).releaseLiquidityReserve({ keep: true })).toEqual({ ok: true });
    store(m).setActiveDraft(first);
    expect(store(m).releaseLiquidityReserve({ keep: false }).ok).toBe(false);
    expect(reserveOf(IRA)).toBe(50_000);
  });

  it("re-confirming a different reserve in one alternative asks the other to confirm again; an identical one stays", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    const first = store(m).workingDraft.id;
    store(m).duplicateDraft("Alternative B");
    confirm(IRA, 50_000);
    store(m).setActiveDraft(first);
    expect(store(m).workingDraft.liquidity).toMatchObject({ accountId: IRA, reserve: 50_000 });
    const second = store(m).alternatives.find((d) => d.name === "Alternative B")!.id;
    store(m).setActiveDraft(second);
    confirm(IRA, 40_000);
    expect(reserveOf(IRA)).toBe(60_000);
    store(m).setActiveDraft(first);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    expect(status()).toBe("unconfirmed");
  });

  // Codex on 8778a70 (P2): the cleared alternative's next confirmation replaces the withdrawal's part of the shared
  // reserve; it never treats it as the advisor's own and adds to it, however often the advisor switches.
  it("re-confirming in a cleared alternative replaces the withdrawal's share of the reserve; the advisor's own stays", () => {
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    const first = store(m).workingDraft.id;
    store(m).duplicateDraft("Alternative B");
    const second = store(m).workingDraft.id;
    confirm(IRA, 40_000);
    expect(reserveOf(IRA)).toBe(60_000);
    store(m).setActiveDraft(first);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    confirm(IRA, 50_000);
    expect(reserveOf(IRA)).toBe(70_000);
    store(m).setActiveDraft(second);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    confirm(IRA, 40_000);
    expect(reserveOf(IRA)).toBe(60_000);
    store(m).setActiveDraft(first);
    confirm(IRA, 50_000);
    expect(reserveOf(IRA)).toBe(70_000);
    // Released from this alternative, only the withdrawal's part comes off: the advisor's $20,000 stays.
    withdrawal(null);
    expect(store(m).releaseLiquidityReserve({ keep: false })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(20_000);
  });

  it("a reserve another alternative confirmed is still found as left over in a cleared one, and released once", () => {
    // Codex on caccd3f: B's confirmation cleared A's; with the withdrawal removed, A must still see the $40,000 left over.
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    const first = store(m).workingDraft.id;
    store(m).duplicateDraft("Alternative B");
    const second = store(m).workingDraft.id;
    confirm(IRA, 40_000);
    expect(reserveOf(IRA)).toBe(60_000);
    store(m).setActiveDraft(first);
    expect(store(m).workingDraft.liquidity).toBeUndefined();
    withdrawal(null);
    expect(status()).toBe("left_over");
    expect(plan()).toMatchObject({ status: "none", leftOver: { accountId: IRA, reserve: 40_000, held: 40_000 } });
    expect(review().steps.length).toBeGreaterThan(0);
    expect(store(m).releaseLiquidityReserve({ keep: false })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(20_000);
    expect(store(m).alternatives.some((d) => d.liquidity)).toBe(false);
    expect(status()).toBe("not_needed");
    // Released once: B no longer holds it, and releasing again takes nothing more off the advisor's own $20,000.
    store(m).setActiveDraft(second);
    expect(status()).toBe("not_needed");
    expect(store(m).releaseLiquidityReserve({ keep: false })).toMatchObject({ ok: false });
    expect(reserveOf(IRA)).toBe(20_000);
  });

  it("a reserve left over is still offered for release when the moved withdrawal's currency has no rate", () => {
    // Codex on c7d62ee: releasing the recorded amount from its account needs no exchange rate, so the missing GBP->USD
    // rate must not hide the release or keep choice while the reserve stays enforced.
    own(IRA, 20_000);
    withdrawal(50_000);
    confirm(IRA, 50_000);
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 40_000, currency: "GBP", timing: "over_3_years" });
    store(m).recordDiscoveryReview();
    expect(status()).toBe("left_over");
    const p = plan();
    expect(p).toMatchObject({ status: "unusable", leftOver: { accountId: IRA, reserve: 50_000, held: 50_000 } });
    expect(m.liquidityMessage(p)).toContain("$50,000 kept in");
    expect(review().steps.map((s) => s.button)).toContain("Release or keep");
    expect(store(m).releaseLiquidityReserve({ keep: false })).toEqual({ ok: true });
    expect(reserveOf(IRA)).toBe(20_000);
    expect(status()).toBe("not_needed");
  });

  it("an unreviewed edit to the withdrawal answer releases nothing", () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    store(m).setDiscoveryAnswer("liquidity", { need: "none" });
    expect(reserveOf(IRA)).toBe(50_000);
    expect(store(m).workingDraft.liquidity).toBeDefined();
    expect(store(m).releaseLiquidityReserve({ keep: false })).toMatchObject({ ok: false });
  });

  it("a repeat proposal keeps the confirmation and its reserve; the approved version is never changed", async () => {
    const { decide, addToProposal } = await import("../support/okaforTwoAccounts");
    const r = await decide(m);
    const { strategy, result } = addToProposal(m, r);
    expect(result).toMatchObject({ ok: true });
    store(m).upsertRecommendation({ ...store(m).recommendations.find((x) => x.id === strategy.id)!, includeInPdf: true });
    const v1 = store(m).approveRecommendationsAndVersion("Fictional first version.");
    if (!v1.ok) throw new Error(v1.reasons.join(" | "));
    const frozen = JSON.stringify(store(m).snapshots);
    withdrawal(50_000);
    own(IRA, 20_000);
    confirm(IRA, 50_000);
    expect(store(m).startNewProposal()).toMatchObject({ ok: true });
    expect(status()).toBe("confirmed");
    expect(reserveOf(IRA)).toBe(70_000);
    withdrawal(80_000);
    expect(status()).toBe("stale");
    confirm(IRA, 80_000);
    expect(reserveOf(IRA)).toBe(100_000);
    expect(JSON.stringify(store(m).snapshots)).toBe(frozen);
  });
});

describe("C2 item 6: funded, partly funded and short are told apart", () => {
  it("fully funded only when the reserve covers the withdrawal and the account's eligible cash holds it", () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "funded" });
    expect(m.liquidityMessage(p)).toContain("The withdrawal is fully funded: Okafor Rollover IRA's eligible cash holds the $50,000 reserve.");
  });

  it("a reserve smaller than the withdrawal is partly funded, and names the rest as unfunded until the advisor records how", () => {
    withdrawal(80_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "partial", uncovered: 30_000 });
    const msg = m.liquidityMessage(p);
    expect(msg).toContain("Partly funded: the $50,000 reserve in Okafor Rollover IRA covers part of the withdrawal; the other $30,000 has no recorded funding.");
    expect(msg).not.toMatch(/fully funded|You confirmed the reserve for it/);
    expect(review().steps[0]).toMatchObject({ label: "Fund the other $30,000 of the $80,000 withdrawal" });
  });

  it("a recorded funding note documents the rest: still partly funded, and no longer a step", () => {
    withdrawal(80_000);
    own(IRA, 0);
    confirm(IRA, 50_000, "The other $30,000 comes from the client's bank savings, outside this proposal.");
    const msg = m.liquidityMessage(plan());
    expect(msg).toContain("Partly funded: the $50,000 reserve in Okafor Rollover IRA covers part of the withdrawal; the other $30,000 relies on your funding note.");
    expect(review().steps).toEqual([]);
  });

  // Codex on 886994f (P2): a cash line that still resolves but can't be valued leaves availability unknown.
  it("eligible cash that can't be valued is unresolved, never fully funded, and is a step before approval", () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    const d = desk();
    const unvalued = { ...d, reserves: d.reserves.map((r) => (r.accountId === IRA ? { ...r, available: null } : r)) };
    const s = store(m);
    const p = m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk: unvalued });
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "unchecked", accountName: "Okafor Rollover IRA", reserve: 50_000 });
    const msg = m.liquidityMessage(p);
    expect(msg).not.toMatch(/fully funded/);
    expect(msg).toContain("Not confirmed as funded: Okafor Rollover IRA's eligible cash can't be valued, so whether it holds the $50,000 reserve can't be checked.");
    const r = m.liquidityReview(p, unvalued, s.workingDraft);
    expect(r.lines.some((l) => l.tone === "ok" && /fully funded/.test(l.text))).toBe(false);
    // One step for it (the account's reserve check), not a second one from the withdrawal.
    expect(r.steps.filter((x) => x.label.includes("Okafor Rollover IRA"))).toEqual([expect.objectContaining({ label: "Value Okafor Rollover IRA's eligible cash for its $50,000 reserve", button: "Review funding" })]);
    // Without the account's own check (its reserve entry missing), the withdrawal still asks for it.
    const missing = { ...unvalued, reserves: unvalued.reserves.filter((x) => x.accountId !== IRA) };
    const q = m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk: missing });
    if (q.status !== "planned") throw new Error("planned");
    expect(q.funding).toMatchObject({ state: "unchecked" });
    expect(m.liquidityReview(q, missing, s.workingDraft).steps).toEqual([expect.objectContaining({ label: "Check Okafor Rollover IRA's eligible cash for the $50,000 withdrawal" })]);
  });

  it("a confirmed reserve the account's cash doesn't hold is an unresolved shortfall, never 'confirmed' or 'funded'", () => {
    withdrawal(250_000);
    own(OKAFOR_ACC, 0);
    confirm(OKAFOR_ACC, 250_000);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "short" });
    const msg = m.liquidityMessage(p);
    expect(msg).toMatch(/Not funded: Okafor Joint Brokerage's eligible cash is \$[\d,]+, \$[\d,]+ below the \$250,000 reserve/);
    expect(msg).not.toMatch(/fully funded|You confirmed the reserve for it/);
  });
});

describe("C2: the Planned withdrawal panel offers the choices", () => {
  async function panel() {
    const { LiquidityReserve } = await import("@/components/proposal/LiquidityReserve");
    return m.renderToStaticMarkup(React.createElement("dl", null, React.createElement(LiquidityReserve)));
  }
  it("a reserve left over shows what is kept and two buttons: release it, or keep it as the account's own", async () => {
    withdrawal(50_000);
    own(IRA, 0);
    confirm(IRA, 50_000);
    withdrawal(null);
    const html = await panel();
    expect(html).toContain('data-status="left_over"');
    expect(textOf(html)).toMatch(/No withdrawal is planned now, but \$50,000 is still kept in Okafor Rollover IRA/);
    expect(html).toMatch(/data-testid="liquidity-release"[^>]*>Release the \$50,000 reserve</);
    expect(html).toMatch(/data-testid="liquidity-keep"[^>]*>Keep it as Okafor Rollover IRA(&#x27;|')s own reserve</);
  });
  it("the note field says it records how the rest of a partly funded withdrawal is paid", async () => {
    withdrawal(80_000);
    own(IRA, 0);
    store(m).setAccountFunding(IRA, { cashHoldingId: cashOf(IRA).id, reserve: 0, reserveCurrency: "USD" });
    const html = await panel();
    expect(textOf(html)).toContain("Assumptions, or how the rest of the withdrawal is funded (optional, kept in Stratovell)");
  });
});
