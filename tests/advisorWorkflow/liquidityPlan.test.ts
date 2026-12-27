import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, store, type M } from "../support/allocationFixture";
import { household, IRA } from "../support/okaforTwoAccounts";
import { OKAFOR_ACC, CASH_ID, VTI } from "../support/okaforFixture";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 2: the genuine walkthrough (24 Dec) recorded a $250,000 withdrawal within
// one year, and Prepare didn't say that the advisor's 5% cash target came to less than that. The reviewed withdrawal is
// now compared, through the shared desk and FX engines, with the target cash, the proposed cash and the reserves the
// advisor confirmed. The advisor confirms the reserve, its account, the timing and any assumptions; the reserve is the
// existing account funding rule. Allocations before and after the withdrawal are shown apart. Nothing proposes a trade,
// changes a target or scores anything. Fictional Okafor data.

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/liquidityPlan")), ...(await import("@/engines/shareChecks")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
});
afterEach(() => vi.useRealTimers());

function withdrawal(amount: number, timing: "within_1_year" | "1_to_3_years" | "over_3_years" = "within_1_year") {
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount, currency: "USD", timing });
  store(m).recordDiscoveryReview();
}
function desk() {
  const s = store(m);
  return m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
}
function plan() {
  const s = store(m);
  return m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk: desk() });
}
const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
function confirmFunding(accountId: string) {
  const h = cashOf(accountId);
  store(m).setAccountFunding(accountId, { cashHoldingId: h.id, reserve: 0, reserveCurrency: "USD" });
}

describe("PR 2: the reviewed withdrawal against the proposal's cash", () => {
  it("shows the shortfall of a $250,000 withdrawal within a year against the 5% cash target", () => {
    household(m);
    withdrawal(250_000);
    const d = desk();
    const p = plan();
    expect(p.status).toBe("planned");
    if (p.status !== "planned") return;
    expect(p.withdrawal).toMatchObject({ amount: 250_000, currency: "USD", timing: "within_1_year", reporting: 250_000, near: true });
    const target = 0.05 * d.totals.proposed;
    expect(p.targetCash!.pct).toBe(5);
    expect(p.targetCash!.amount).toBeCloseTo(target, 2);
    expect(p.targetCash!.shortfall).toBeCloseTo(250_000 - target, 2);
    expect(p.targetCash!.shortfall).toBeGreaterThan(40_000);
    // No reserve is confirmed yet: the whole withdrawal is uncovered by a reserve.
    expect(p.reserved).toMatchObject({ amount: 0, shortfall: 250_000 });
    expect(p.confirmation).toBe("unconfirmed");
    expect(m.liquidityMessage(p)).toMatch(/^A \$250,000 withdrawal is planned within 1 year\. The 5% cash target comes to \$[\d,]+, \$[\d,]+ less\./);
  });

  it("shows the allocation after the withdrawal apart from before, and says when the proposed cash can't cover it", () => {
    household(m);
    withdrawal(250_000);
    const short = plan();
    if (short.status !== "planned") throw new Error("planned");
    const proposedCash = desk().rows.find((r) => r.assetClass === "cash")!.proposed;
    expect(proposedCash).toBeLessThan(250_000);
    expect(short.after).toEqual({ ok: false, cashShort: 250_000 - proposedCash });

    // A deliberately revised scenario: $100,000 the proposed cash can cover.
    withdrawal(100_000);
    const p = plan();
    if (p.status !== "planned" || !p.after.ok) throw new Error("after");
    const d = desk();
    expect(p.after.total).toBeCloseTo(d.totals.proposed - 100_000, 2);
    const cash = p.after.rows.find((r) => r.assetClass === "cash")!;
    expect(cash.beforePct).toBeCloseTo(d.rows.find((r) => r.assetClass === "cash")!.proposedPct!, 6);
    expect(cash.afterPct).toBeCloseTo(((proposedCash - 100_000) / (d.totals.proposed - 100_000)) * 100, 6);
    expect(p.after.rows.reduce((n, r) => n + r.afterPct, 0)).toBeCloseTo(100, 6);
  });

  it("a withdrawal more than three years away is shown but asks for no reserve", () => {
    household(m);
    withdrawal(250_000, "over_3_years");
    const p = plan();
    expect(p).toMatchObject({ status: "planned", withdrawal: { near: false } });
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("not_needed");
  });

  it("reads only a reviewed answer, and nothing when no withdrawal is planned", () => {
    household(m);
    expect(plan().status).toBe("none");
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 250_000, currency: "USD", timing: "within_1_year" });
    expect(plan()).toMatchObject({ status: "unreviewed" });
  });
});

describe("PR 2: the advisor confirms the reserve on the existing funding rule", () => {
  it("writes the reserve to the chosen account's funding rule and records the confirmation, creating no trade", () => {
    household(m);
    withdrawal(250_000);
    const before = { recs: store(m).recommendations.length, targets: { ...store(m).workingDraft.targets } };
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000, assumptions: "Paid from the joint account; fictional." })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/eligible cash/i),
    });
    confirmFunding(OKAFOR_ACC);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000, assumptions: "Paid from the joint account; fictional." })).toEqual({ ok: true });
    const acc = store(m).accounts.find((a) => a.id === OKAFOR_ACC)!;
    expect(acc.funding).toEqual({ cashHoldingId: CASH_ID, reserve: 250_000, reserveCurrency: "USD" });
    expect(store(m).workingDraft.liquidity).toMatchObject({ accountId: OKAFOR_ACC, reserve: 250_000, currency: "USD", timing: "within_1_year", assumptions: "Paid from the joint account; fictional.", confirmedAt: T0.toISOString() });
    expect(store(m).recommendations.length).toBe(before.recs);
    expect(store(m).workingDraft.targets).toEqual(before.targets);

    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.confirmation).toBe("confirmed");
    expect(p.reserved).toMatchObject({ amount: 250_000, shortfall: 0 });
    // The desk's own reserve check now reads the confirmed reserve.
    expect(desk().reserves.find((r) => r.accountId === OKAFOR_ACC)).toMatchObject({ reserve: 250_000, reserveCurrency: "USD" });
  });

  it("asks again when the withdrawal answer changes, or the account's reserve is changed elsewhere", () => {
    household(m);
    withdrawal(250_000);
    confirmFunding(IRA);
    store(m).confirmLiquidityReserve({ accountId: IRA, reserve: 250_000 });
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("confirmed");
    withdrawal(150_000);
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("stale");
    store(m).confirmLiquidityReserve({ accountId: IRA, reserve: 150_000 });
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("confirmed");
    const h = cashOf(IRA);
    store(m).setAccountFunding(IRA, { cashHoldingId: h.id, reserve: 0, reserveCurrency: "USD" });
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("stale");
  });

  it("refuses a negative reserve or an account outside the proposal", () => {
    household(m);
    withdrawal(250_000);
    confirmFunding(OKAFOR_ACC);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: -1 })).toMatchObject({ ok: false });
    store(m).setDraftScope([IRA]);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000 })).toMatchObject({ ok: false, reason: expect.stringMatching(/not in this proposal/i) });
    expect(store(m).workingDraft.liquidity).toBeUndefined();
  });

  it("before sharing, an optional check asks for the reserve while a near withdrawal is unconfirmed", () => {
    household(m);
    withdrawal(250_000);
    const check = () => m.shareChecks(store(m) as never, { now: T0 }).find((c) => c.id === "liquidity_reserve");
    expect(check()).toMatchObject({ level: "optional", title: "A $250,000 withdrawal within 1 year has no confirmed reserve", action: "Confirm the reserve" });
    confirmFunding(OKAFOR_ACC);
    store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000 });
    expect(check()).toBeUndefined();
  });

  it("a backup keeps the confirmation, and a workspace without one exports no new field", () => {
    household(m);
    const s0 = store(m) as never as Parameters<typeof m.exportBackup>[0] & { disclosures: { id: string }[] };
    const ids = s0.disclosures.map((d) => d.id);
    const plain = m.exportBackup(s0, T0, { disclosureIds: ids });
    expect(plain.ok && "liquidity" in plain.backup.engagement.workingDraft).toBe(false);
    withdrawal(250_000);
    confirmFunding(OKAFOR_ACC);
    store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000, assumptions: "Fictional." });
    const out = m.exportBackup(store(m) as never, T0, { disclosureIds: ids });
    if (!out.ok) throw new Error(out.errors.join("; "));
    const parsed = m.parseBackup(out.text, { disclosureIds: ids });
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    const restored = parsed.backup.engagement.workingDraft as { liquidity?: unknown };
    expect(restored.liquidity).toMatchObject({ accountId: OKAFOR_ACC, reserve: 250_000, currency: "USD", assumptions: "Fictional." });
  });

  it("the assumptions note never leaves the browser: not in the in-app Claude request or a share", async () => {
    household(m);
    withdrawal(250_000);
    confirmFunding(OKAFOR_ACC);
    store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000, assumptions: "PRIVATE-NOTE-fictional" });
    const { copilotSnapshot } = await import("@/copilot/request");
    expect(JSON.stringify(copilotSnapshot(store(m) as never))).not.toContain("PRIVATE-NOTE");
    // The reserve itself is on the funding rule, which Claude already reads.
    expect(JSON.stringify(copilotSnapshot(store(m) as never))).toContain('"reserve":250000');
  });
});

describe("PR 2 (integrated acceptance, 27 Dec): Prepare says when the reserve's own account lacks the cash", () => {
  // The existing-household run: a revised $150,000 withdrawal, which the 5% target covers across the household, was
  // confirmed as a reserve in the joint account, whose eligible cash is less than that. Prepare said "enough to cover
  // it" and "You confirmed the reserve", and the advisor first learned of the gap when Approve version refused. The
  // desk's own reserve figure for the confirmed account is now stated beside the confirmation. Nothing is sold.
  it("names the account, its eligible cash and the gap, and says nothing when the cash holds the reserve", () => {
    household(m);
    withdrawal(150_000);
    confirmFunding(OKAFOR_ACC);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 150_000 })).toEqual({ ok: true });
    const r = desk().reserves.find((x) => x.accountId === OKAFOR_ACC)!;
    expect(r.available).not.toBeNull();
    expect(r.available!).toBeLessThan(150_000);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.confirmation).toBe("confirmed");
    expect(p.reserveAccount).toEqual({ accountName: "Okafor Joint Brokerage", currency: "USD", reserve: 150_000, available: r.available, short: 150_000 - r.available! });
    const msg = m.liquidityMessage(p);
    // Correction C2 (item 6): a confirmed amount the account's cash doesn't hold reads "Not funded", never "confirmed".
    expect(msg).not.toContain("You confirmed the reserve for it.");
    expect(msg).toContain(`Not funded: Okafor Joint Brokerage's eligible cash is ${m.money(r.available!, "USD")}, ${m.money(150_000 - r.available!, "USD")} below the $150,000 reserve kept there`);
    expect(msg).toMatch(/can't be approved until it raises that cash in Okafor Joint Brokerage or the reserve changes\.$/);
    const recs = store(m).recommendations.length;

    // A reserve the account's cash holds: no gap is stated.
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: Math.floor(r.available! / 2) })).toEqual({ ok: true });
    const q = plan();
    if (q.status !== "planned") throw new Error("planned");
    expect(q.reserveAccount).toBeNull();
    expect(m.liquidityMessage(q)).not.toMatch(/eligible cash is/);
    expect(store(m).recommendations.length).toBe(recs);
  });
});

describe("PR 2 (Codex on 030a2e1): a reserve confirmed in an account the proposal no longer includes is not confirmed", () => {
  it("excluding the account from the proposal makes the confirmation stale until it is back in scope", () => {
    household(m);
    withdrawal(250_000);
    confirmFunding(OKAFOR_ACC);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000 })).toEqual({ ok: true });
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("confirmed");
    store(m).setDraftScope([IRA]);
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("stale");
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.confirmation).toBe("stale");
    // Back in scope with the same answer and reserve, it reads as confirmed again.
    store(m).setDraftScope(null);
    expect(m.liquidityConfirmation(store(m).client, store(m).accounts, store(m).workingDraft, store(m).holdings)).toBe("confirmed");
  });
});

describe("PR 2 (Codex on d16caa8): the confirmation follows the eligible cash it relies on", () => {
  it("removing or reclassifying the confirmed account's cash line makes the confirmation stale, in Prepare and the share check", () => {
    household(m);
    withdrawal(250_000);
    confirmFunding(OKAFOR_ACC);
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000 })).toEqual({ ok: true });
    const s0 = store(m);
    expect(m.liquidityConfirmation(s0.client, s0.accounts, s0.workingDraft, s0.holdings)).toBe("confirmed");
    const cash = cashOf(OKAFOR_ACC);
    store(m).upsertHolding({ ...cash, assetClass: "fixed_income" });
    let s = store(m);
    expect(m.liquidityConfirmation(s.client, s.accounts, s.workingDraft, s.holdings)).toBe("stale");
    store(m).upsertHolding(cash);
    s = store(m);
    expect(m.liquidityConfirmation(s.client, s.accounts, s.workingDraft, s.holdings)).toBe("confirmed");
    store(m).removeHolding(cash.id);
    s = store(m);
    expect(m.liquidityConfirmation(s.client, s.accounts, s.workingDraft, s.holdings)).toBe("stale");
    const p = m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk: desk() });
    if (p.status !== "planned") throw new Error("planned");
    expect(p.confirmation).toBe("stale");
    expect(m.shareChecks(store(m) as never, { now: T0 }).find((c) => c.id === "liquidity_reserve")?.title).toMatch(/changed after you confirmed it/);
  });
});

describe("PR 2 (Codex on d16caa8): the reserve form never keeps an account the proposal no longer includes", () => {
  it("falls back to an in-scope account with eligible cash, then any in-scope account", async () => {
    const { reserveAccountFor } = await import("@/components/proposal/LiquidityReserve");
    const a = { id: "a", funding: undefined } as never;
    const b = { id: "b", funding: { cashHoldingId: "c", reserve: 0, reserveCurrency: "USD" } } as never;
    expect(reserveAccountFor([a, b], "b")).toBe("b");
    expect(reserveAccountFor([a, b], "gone")).toBe("b");
    expect(reserveAccountFor([a], "gone")).toBe("a");
    expect(reserveAccountFor([], "gone")).toBe("");
  });
});

describe("PR 2 (Codex on cb0eaf4): a holding the desk can't value withholds the cash and allocation comparisons", () => {
  it("names the unvalued holding instead of comparing the withdrawal with partial figures, and keeps the confirm step", () => {
    household(m);
    withdrawal(250_000);
    const vti = store(m).holdings.find((h) => h.id === VTI)!;
    store(m).upsertHolding({ ...vti, currency: "JPY" });
    const d = desk();
    expect(d.unvalued.map((u) => u.id)).toContain(VTI);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.unvalued).toEqual([{ id: VTI, name: vti.assetName }]);
    expect(p.targetCash).toBeNull();
    expect(p.after).toEqual({ ok: false, cashShort: null });
    const msg = m.liquidityMessage(p);
    expect(msg).toContain(`1 holding in the proposal has no valuation yet (${vti.assetName}), so the withdrawal isn't compared with the cash target or the allocation until it is valued.`);
    expect(msg).not.toMatch(/cash target comes to|The proposal holds/);
    expect(msg).toMatch(/Confirm the reserve, the account it comes from and the timing\.$/);

    // Valued again: the comparison returns.
    store(m).upsertHolding(vti);
    const q = plan();
    if (q.status !== "planned") throw new Error("planned");
    expect(q.unvalued).toEqual([]);
    expect(m.liquidityMessage(q)).toMatch(/The 5% cash target comes to/);
  });
});
