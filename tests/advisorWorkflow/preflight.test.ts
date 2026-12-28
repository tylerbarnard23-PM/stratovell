import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, runScripted, scripted, snapshotOf, store, type M } from "../support/allocationFixture";
import { GROUPS, IRA_VTI, PROPOSE, READ, household } from "../support/okaforTwoAccounts";
import { CASH_ID, OKAFOR_ACC } from "../support/okaforFixture";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 3 (3a): propose_allocation was the only validation, so an accepted
// decision with an infeasible group became the share's one draft. check_allocation runs the same deterministic checks
// (limits, trade-group integrity, funding, restrictions, targets) on a complete decision and saves nothing. Fictional
// Okafor data; the scripted stand-in for Claude goes through the real agent loop and tools.

let m: M;
beforeEach(async () => {
  vi.resetModules();
  m = await load();
  household(m);
});
afterEach(() => vi.useRealTimers());

const OVERSIZED = { ...PROPOSE, groups: [GROUPS[0], { ...GROUPS[1], legs: [{ holding_id: IRA_VTI, change: "reduce", amount: 9_999_999 }, ...GROUPS[1].legs.slice(1)] }] };
type Msg = { role: string; content: { type: string; content?: unknown; is_error?: boolean }[] | string };
/** The tool results the scripted stand-in received on its latest turn. */
function results(prev: unknown): { text: string; isError: boolean }[] {
  const msgs = prev as Msg[];
  const last = msgs[msgs.length - 1];
  if (!last || typeof last.content === "string") return [];
  return last.content
    .filter((c) => c.type === "tool_result")
    .map((c) => ({ text: typeof c.content === "string" ? c.content : Array.isArray(c.content) ? (c.content as { text?: string }[]).map((x) => x.text ?? "").join("") : JSON.stringify(c.content), isError: !!c.is_error }));
}
type Seen = { text: string; isError: boolean }[][];

describe("PR 3: check_allocation, a non-writing preflight on the submission's own checks", () => {
  it("is offered with the decision tool in the allocation task and the connector, read-only, never in an ordinary question", async () => {
    const allocation = m.copilotToolsFor("allocation_proposal");
    expect(allocation.map((t) => t.name)).toContain("check_allocation");
    expect(m.copilotToolsFor(null).map((t) => t.name)).not.toContain("check_allocation");
    const { CONNECTOR_TOOLS } = await import("@/server/connector/session");
    expect(CONNECTOR_TOOLS.map((t) => t.name)).toContain("check_allocation");
    const def = allocation.find((t) => t.name === "check_allocation")!;
    const propose = allocation.find((t) => t.name === "propose_allocation")!;
    expect(def.input_schema).toEqual(propose.input_schema);
    expect(def.description).toMatch(/saves nothing/i);
  });

  it("reports an infeasible group exactly as the submission would, saves nothing, and the corrected decision then succeeds", async () => {
    const seen: Seen = [];
    const r = await runScripted(
      m,
      scripted(m, [
        () => READ,
        () => ({ tools: [{ name: "check_allocation", input: OVERSIZED }] }),
        (prev) => (seen.push(results(prev)), { tools: [{ name: "propose_allocation", input: PROPOSE }] }),
        (prev) => (seen.push(results(prev)), { text: "Decision returned." }),
      ])
    );
    expect(seen[0][0].isError).toBe(false);
    const check = JSON.parse(seen[0][0].text);
    expect(check.check).toBe("passed_with_problems");
    expect(check.saved).toBe(false);
    expect(check.groups[0]).toMatchObject({ group: 1, feasible: true });
    expect(check.groups[1]).toMatchObject({ group: 2, feasible: false });
    expect(check.groups[1].not_feasible_reason).toBeTruthy();
    expect(check.note).toMatch(/Nothing was saved/);
    // The run's one decision is the corrected one; the preflight drafted nothing.
    expect(seen[1][0].isError).toBe(false);
    expect(r.allocation.groups.map((g) => g.problem)).toEqual([null, null]);
    expect(r.drafts.length).toBe(1 + GROUPS[0].legs.length + GROUPS[1].legs.length);
  });

  it("gives the same figures as propose_allocation for the same decision", async () => {
    const seen: Seen = [];
    await runScripted(
      m,
      scripted(m, [
        () => READ,
        () => ({ tools: [{ name: "check_allocation", input: PROPOSE }] }),
        (prev) => (seen.push(results(prev)), { tools: [{ name: "propose_allocation", input: PROPOSE }] }),
        (prev) => (seen.push(results(prev)), { text: "Done." }),
      ])
    );
    const check = JSON.parse(seen[0][0].text);
    const decided = JSON.parse(seen[1][0].text);
    expect(check.check).toBe("passed");
    for (const k of ["mix", "groups", "combined_problems", "follows_targets", "scope_total"]) expect(check[k]).toEqual(decided[k]);
  });

  it("refuses what the submission would refuse, with the same reason, and leaves the decision unused", async () => {
    const bad = { ...PROPOSE, proposed_weights: [{ asset_class: "equity", pct: 70 }, { asset_class: "fixed_income", pct: 35 }, { asset_class: "cash", pct: 5 }] };
    const seen: Seen = [];
    const r = await runScripted(
      m,
      scripted(m, [
        () => READ,
        () => ({ tools: [{ name: "check_allocation", input: bad }] }),
        (prev) => (seen.push(results(prev)), { tools: [{ name: "propose_allocation", input: bad }] }),
        (prev) => (seen.push(results(prev)), { tools: [{ name: "propose_allocation", input: PROPOSE }] }),
        () => ({ text: "Done." }),
      ])
    );
    expect(seen[0][0].isError).toBe(true);
    expect(seen[0][0].text).toMatch(/^Preflight: /);
    expect(seen[0][0].text).toMatch(/Nothing was saved/);
    expect(seen[0][0].text).toContain(seen[1][0].text);
    expect(r.allocation.groups.length).toBe(2);
  });

  it("still checks after the run's decision was returned, without changing that decision", async () => {
    const seen: Seen = [];
    const r = await runScripted(
      m,
      scripted(m, [
        () => READ,
        () => ({ tools: [{ name: "propose_allocation", input: PROPOSE }] }),
        () => ({ tools: [{ name: "check_allocation", input: OVERSIZED }] }),
        (prev) => (seen.push(results(prev)), { text: "Done." }),
      ])
    );
    expect(JSON.parse(seen[0][0].text).check).toBe("passed_with_problems");
    expect(r.allocation.groups.map((g) => g.problem)).toEqual([null, null]);
    expect(r.drafts.length).toBe(1 + GROUPS[0].legs.length + GROUPS[1].legs.length);
  });

  it("needs the same reads first, as the submission does, and drafts nothing", () => {
    const ctx = new m.CopilotContext(snapshotOf(m) as never, new Date());
    ctx.task = "allocation_proposal";
    const out = m.executeTool(ctx, "check_allocation", PROPOSE);
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/get_portfolio_overview/);
    expect(ctx.drafts.length).toBe(0);
    expect(ctx.allocation).toBeNull();
    expect(store(m).recommendations.length).toBe(0);
  });
});

describe("PR 3 (integrated acceptance, 27 Dec): a group in an account already below its reserve says how to pass", () => {
  // The new-household run confirmed a $250,000 reserve in the joint account (eligible cash $96,400). A same-account
  // swap (its sales fund its purchase) was refused with the reserve sentence twice and no way forward; the scripted
  // correction only passed once that account's trades were one group that also raised the gap. Each group is still
  // checked on its own (the advisor can approve one without another): the reason now says so once, with the remedy.
  it("states the reserve breach once and what the group must do", async () => {
    store(m).setAccountFunding(OKAFOR_ACC, { cashHoldingId: CASH_ID, reserve: 250_000, reserveCurrency: "USD" });
    const seen: Seen = [];
    await runScripted(
      m,
      scripted(m, [
        () => READ,
        () => ({ tools: [{ name: "check_allocation", input: PROPOSE }] }),
        (prev) => (seen.push(results(prev)), { text: "Checked." }),
      ])
    );
    const check = JSON.parse(seen[0][0].text);
    expect(check.check).toBe("passed_with_problems");
    const reason: string = check.groups[0].not_feasible_reason;
    expect(check.groups[0].feasible).toBe(false);
    expect(reason.match(/would leave the eligible cash in Okafor Joint Brokerage/gi)?.length).toBe(1);
    expect(reason).toContain("Okafor Joint Brokerage is already below its reserve, so a group that buys there has to raise the difference itself (each group is checked on its own): include enough sales in it, or put that account's trades in one group.");
    // The other account's group is unaffected.
    expect(check.groups[1]).toMatchObject({ feasible: true, not_feasible_reason: null });
  });
});
