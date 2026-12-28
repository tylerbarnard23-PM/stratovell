import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { load, store, type M } from "../support/allocationFixture";
import { household, IRA } from "../support/okaforTwoAccounts";
import { OKAFOR_ACC } from "../support/okaforFixture";
import { call, connect, harness, list, shareBody, type Harness } from "../support/connectorHarness";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, correction C5 (Part 2 of the 27 Dec instruction). The fictional Okafor
// household holds $4,019,135; the advisor's 60 / 35 / 5 target puts $200,957 in cash, against a reviewed $250,000
// withdrawal within a year. Stratovell must name that gap, check the reserve in the account that pays it rather than
// in household totals, and never resolve it by quietly moving off the advisor's target: the advisor either changes the
// target or documents how the withdrawal is funded. Then, through the real connector: a refused submission saves nothing,
// a partly accepted one is the share's decision, and the 30-call budget is measured on realistic workflows.

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/liquidityPlan")), ...(await import("@/engines/allocationDesk")), ...(await import("@/server/connector/session")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
  household(m);
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 250_000, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
});
afterEach(() => vi.useRealTimers());

const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
const eligible = (accountId: string) => store(m).setAccountFunding(accountId, { cashHoldingId: cashOf(accountId).id, reserve: 0, reserveCurrency: "USD" });
const confirm = (accountId: string, reserve: number, assumptions?: string) => expect(store(m).confirmLiquidityReserve({ accountId, reserve, assumptions })).toEqual({ ok: true });
function desk() {
  const s = store(m);
  return m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
}
function plan() {
  const s = store(m);
  return m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk: desk() });
}
const review = () => m.liquidityReview(plan(), desk(), store(m).workingDraft);

describe("C5: the $250,000 withdrawal against the 5% cash target is named, never silently resolved", () => {
  it("names the gap from the household's own figures before anything is confirmed", () => {
    expect(desk().totals.current).toBe(4_019_135);
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.targetCash).toMatchObject({ pct: 5 });
    expect(Math.round(p.targetCash!.amount)).toBe(200_957);
    expect(Math.round(p.targetCash!.shortfall)).toBe(49_043);
    expect(m.liquidityMessage(p)).toContain("A $250,000 withdrawal is planned within 1 year. The 5% cash target comes to $200,957, $49,043 less.");
    expect(review().steps[0]).toMatchObject({ label: "Confirm the reserve for the $250,000 withdrawal", button: "Confirm the reserve" });
  });

  it("checks the reserve in the account that pays it: household cash ($193,390) and a larger target don't fund the joint account", () => {
    eligible(OKAFOR_ACC);
    eligible(IRA);
    confirm(OKAFOR_ACC, 250_000, "Paid from the joint account.");
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "short", accountName: "Okafor Joint Brokerage", available: 96_400, gap: 153_600 });
    expect(m.liquidityMessage(p)).toMatch(/Not funded: Okafor Joint Brokerage's eligible cash is \$96,400, \$153,600 below the \$250,000 reserve kept there/);
    expect(review().steps[0]).toMatchObject({ label: "Raise $153,600 in Okafor Joint Brokerage for its $250,000 reserve" });
    // A target large enough at household level changes nothing in the account: still short, still a step.
    store(m).setDraftTarget("equity", 58);
    store(m).setDraftTarget("cash", 7);
    const q = plan();
    if (q.status !== "planned") throw new Error("planned");
    expect(m.liquidityMessage(q)).toContain("The 7% cash target comes to $281,339, enough to cover it.");
    expect(q.funding).toMatchObject({ state: "short", gap: 153_600 });
  });

  it("an advisor-approved alternative allocation: the advisor's own target change is what the plan and Claude work from", () => {
    store(m).setDraftTarget("equity", 58);
    store(m).setDraftTarget("cash", 7);
    expect(store(m).workingDraft.targets).toMatchObject({ equity: 58, fixed_income: 35, cash: 7 });
    expect(m.liquidityMessage(plan())).toContain("The 7% cash target comes to $281,339, enough to cover it.");
  });

  it("a documented funding plan: a partial reserve in the joint account and the advisor's note for the rest stay 'partly funded'", () => {
    eligible(OKAFOR_ACC);
    confirm(OKAFOR_ACC, 96_400, "The other $153,600 comes from the IRA distribution the client has already requested, outside this proposal.");
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    expect(p.funding).toMatchObject({ state: "partial", reserve: 96_400, uncovered: 153_600, noted: true });
    const msg = m.liquidityMessage(p);
    expect(msg).toContain("Partly funded: the $96,400 reserve in Okafor Joint Brokerage covers part of the withdrawal; the other $153,600 relies on your funding note.");
    expect(msg).not.toMatch(/fully funded/);
    expect(review().steps).toEqual([]);
  });

  it("a proposal that holds cash above the advisor's target to keep the reserve says it departs from the target", () => {
    // The plan as the desk reports it once the decision raises the joint account's cash to hold the reserve: 8.8% cash.
    const p = plan();
    if (p.status !== "planned") throw new Error("planned");
    const raised = { ...p, proposedCash: { amount: 353_390, shortfall: 0 } };
    const msg = m.liquidityMessage(raised);
    expect(msg).toContain("The 5% cash target comes to $200,957, $49,043 less.");
    expect(msg).toContain("The proposal holds $353,390 in cash, $152,433 above the 5% target, to cover it: approving the proposal approves that departure from your target. Or change the target.");
    const r = m.liquidityReview(raised, desk(), store(m).workingDraft);
    expect(r.lines).toContainEqual(expect.objectContaining({ tone: "warn", text: expect.stringContaining("$152,433 above the 5% target") }));
    // Within the target, nothing is said about a departure.
    expect(m.liquidityMessage({ ...p, proposedCash: { amount: 190_000, shortfall: 60_000 } })).not.toMatch(/departure/);
  });
});

// ---- Through the real connector (consent, token, MCP handler on PGlite); the decisions stand in for Claude's. ----

let h: Harness;
const connectorSuite = () => {
  beforeEach(async () => {
    h = await harness(T0);
  });
  afterEach(async () => {
    await h.close();
  });
};
/** Claude's reads, then the scripted stand-in's decision drafted from what it read (the advisor's 60 / 35 / 5). */
async function readAndDraft(token: string, tool = (name: string, args?: Record<string, unknown>) => call(h, token, name, args)) {
  const overview = await tool("get_portfolio_overview");
  const scope = await tool("get_scope_overview");
  const { shareRevisionIn } = await import("../support/shareRevision");
  const { scriptedAllocationDecision } = await import("@/copilot/testProvider");
  const brief = (JSON.parse(overview.first) as { client: { client_brief: never } }).client.client_brief;
  const positions = (JSON.parse(scope.first) as { positions: Position[] }).positions;
  const decision = scriptedAllocationDecision(brief, JSON.parse(scope.first) as never) as unknown as Decision;
  return { decision, positions, revision: shareRevisionIn(overview.text), shareRevisionIn };
}
type Position = { holding_id: string; account: string; asset_class: string };
type Decision = { proposed_weights: { asset_class: string; pct: number }[]; groups: { legs: { holding_id: string; change: string; amount: number }[] }[] } & Record<string, unknown>;
/** Weights that total 105: refused before anything is saved. */
const over105 = (d: Decision): Decision => ({ ...d, proposed_weights: d.proposed_weights.map((w, i) => (i === 0 ? { ...w, pct: w.pct + 5 } : w)) });
/** A second group sells far more of Account 2's bonds than it holds: the decision is valid, its first group can be
 *  funded and the second can't. */
function oversold(d: Decision, positions: Position[]): Decision {
  const sell = positions.find((p) => p.account === "Account 2" && p.asset_class === "fixed_income")!;
  const buy = positions.find((p) => p.account === "Account 2" && p.asset_class === "equity")!;
  const group = { title: "Account 2: bonds into equities", rationale: "Funded by the group's own sale.", legs: [{ holding_id: sell.holding_id, change: "reduce", amount: 9_999_999 }, { holding_id: buy.holding_id, change: "increase", amount: 9_999_999 }], evidence: ["client.objectives"] };
  return { ...d, groups: [...d.groups, group] };
}

describe("C5 through the connector: a refused submission saves nothing; a partly accepted one is the share's decision", () => {
  connectorSuite();
  it("refused, then partly accepted, then every later submission refused until the advisor shares an update", async () => {
    const owner = randomBytes(32).toString("base64url");
    const { token } = await connect(h, m, owner);
    const { decision, positions, revision } = await readAndDraft(token);
    // Refused: the weights total 105. Nothing saved; the share's decision is still unused.
    const refused = await call(h, token, "propose_allocation", { ...over105(decision), share_revision: revision });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("Proposed weights not usable: The weights total 105%, not 100% (cash included).");
    expect((await list(h, owner))[0].hasDraft).toBe(false);
    // Partly accepted: one group can't be funded. It is saved as the share's one decision, with that group marked.
    const partial = await call(h, token, "propose_allocation", { ...oversold(decision, positions), share_revision: revision });
    expect(partial.isError).toBe(false);
    expect(JSON.parse(partial.first).groups).toEqual([
      { group: 1, feasible: true, not_feasible_reason: null },
      { group: 2, feasible: false, not_feasible_reason: expect.stringContaining("is more than its USD 99,100 value in the draft") },
    ]);
    expect(partial.text).toContain("Saved for the advisor's review in Stratovell");
    expect((await list(h, owner))[0].hasDraft).toBe(true);
    // The corrected decision is now refused: the share's decision is used until the advisor shares an update.
    const again = await call(h, token, "propose_allocation", { ...decision, share_revision: revision });
    expect(again.isError).toBe(true);
    expect(again.text).toContain(`A proposal was already returned for update ${revision} and is waiting for the advisor's review. Nothing was saved.`);
  });
});

describe("C5: the 30-call budget on realistic advisor workflows (measured, not changed)", () => {
  connectorSuite();
  it("one call per tool call; refusals and checks count; an identical retry of the saved decision doesn't; an update resets the count", async () => {
    expect(m.MAX_CONNECTOR_CALLS).toBe(30);
    const owner = randomBytes(32).toString("base64url");
    const { token, grantId, salt } = await connect(h, m, owner);
    let used = 0;
    const tool = async (name: string, args: Record<string, unknown> = {}) => (used++, call(h, token, name, args));
    // A realistic first pass: four reads, readiness, two simulations, a preflight that finds a problem, a refused
    // send, a clean preflight and the send: 11 calls.
    const { decision: d, positions, revision, shareRevisionIn } = await readAndDraft(token, tool);
    await tool("get_client_evidence");
    await tool("get_exposures");
    await tool("check_proposal_readiness");
    await tool("simulate_scope_change", { holding_id: d.groups[0].legs[0].holding_id, change: "reduce", amount: d.groups[0].legs[0].amount });
    await tool("simulate_scope_change", { holding_id: d.groups[0].legs[0].holding_id, change: "reduce", amount: 2 * d.groups[0].legs[0].amount });
    expect(JSON.parse((await tool("check_allocation", oversold(d, positions))).first)).toMatchObject({ check: "passed_with_problems", saved: false });
    expect((await tool("propose_allocation", { ...over105(d), share_revision: revision })).isError).toBe(true);
    expect(JSON.parse((await tool("check_allocation", d)).first)).toMatchObject({ saved: false });
    expect((await tool("propose_allocation", { ...d, share_revision: revision })).isError).toBe(false);
    expect(used).toBe(11);
    // An identical retry (a dropped response) returns the saved decision and isn't counted.
    expect((await call(h, token, "propose_allocation", { ...d, share_revision: revision })).isError).toBe(false);
    // The rest of the budget: 19 more calls are answered; the 31st is refused and says what to do.
    while (used < 30) expect((await tool("get_portfolio_overview")).isError).toBe(false);
    const over = await call(h, token, "get_portfolio_overview");
    expect(over.isError).toBe(true);
    expect(over.text).toContain("This share has reached its limit of 30 tool calls. Ask the advisor to share the engagement again from Stratovell.");
    // A revision: the advisor shares an update; the share's calls start again from zero.
    const body = await shareBody(m, salt);
    const res = await h.fetch("/api/connector", { method: "POST", body: JSON.stringify({ action: "update", owner_key: owner, grant_id: grantId, ...body, base_revision: revision, idempotency_key: `upd_${randomBytes(12).toString("hex")}` }) });
    expect(res.status).toBe(200);
    const after = await call(h, token, "get_portfolio_overview");
    expect(after.isError).toBe(false);
    expect(shareRevisionIn(after.text)).toBe(revision + 1);
  });
});
