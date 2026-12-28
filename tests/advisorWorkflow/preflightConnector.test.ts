import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { load, type M } from "../support/allocationFixture";
import { household } from "../support/okaforTwoAccounts";
import { ORIGIN, call, connect, harness, list, type Harness } from "../support/connectorHarness";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 3 (3a) through "Use in Claude": check_allocation is listed read-only,
// saves no draft and records no decision, leaves the share's one decision unused, and, once a decision is saved,
// says that propose_allocation will be refused until the advisor shares an update. Real consent, token, owner and MCP
// handlers on PGlite; fictional Okafor data; the scripted test decision stands in for Claude.

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M;
let h: Harness;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = await load();
  household(m);
  h = await harness(T0);
});
afterEach(async () => {
  await h.close();
  vi.useRealTimers();
});

async function tools(token: string) {
  const { handleMcp } = await import("@/server/connector/connector");
  const res = await handleMcp(new Request(`${ORIGIN}/api/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), h.deps());
  return ((await res.json()) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean }; inputSchema: { properties: Record<string, unknown> } }[] } }).result.tools;
}
/** Claude reads the brief and the scope, and drafts the scripted decision from them (not yet sent). */
async function readAndDraft(token: string) {
  const overview = await call(h, token, "get_portfolio_overview");
  const scope = await call(h, token, "get_scope_overview");
  const { shareRevisionIn } = await import("../support/shareRevision");
  const { scriptedAllocationDecision } = await import("@/copilot/testProvider");
  const brief = (JSON.parse(overview.first) as { client: { client_brief: never } }).client.client_brief;
  return { decision: scriptedAllocationDecision(brief, JSON.parse(scope.first) as never) as Record<string, unknown>, revision: shareRevisionIn(overview.text) };
}

describe("PR 3: check_allocation through the connector", () => {
  it("is listed read-only, without share_revision, beside the one writing tool", async () => {
    const owner = randomBytes(32).toString("base64url");
    const { token } = await connect(h, m, owner);
    const t = await tools(token);
    const check = t.find((x) => x.name === "check_allocation")!;
    expect(check.annotations.readOnlyHint).toBe(true);
    expect(check.inputSchema.properties).not.toHaveProperty("share_revision");
    expect(t.filter((x) => !x.annotations.readOnlyHint).map((x) => x.name)).toEqual(["propose_allocation"]);
  });

  it("saves no draft and records no decision; the share's one decision is still available afterwards", async () => {
    const owner = randomBytes(32).toString("base64url");
    const { token } = await connect(h, m, owner);
    const { decision, revision } = await readAndDraft(token);
    const checked = await call(h, token, "check_allocation", decision);
    expect(checked.isError).toBe(false);
    expect(JSON.parse(checked.first)).toMatchObject({ saved: false });
    const before = (await list(h, owner))[0];
    expect(before.hasDraft).toBe(false);
    expect(before.timeline.map((e) => e.kind)).not.toContain("decided");
    const sent = await call(h, token, "propose_allocation", { ...decision, share_revision: revision });
    expect(sent.isError).toBe(false);
    expect((await list(h, owner))[0].hasDraft).toBe(true);
  });

  it("after the share's decision is saved, still checks and says the next decision needs an update from the advisor", async () => {
    const owner = randomBytes(32).toString("base64url");
    const { token } = await connect(h, m, owner);
    const { decision, revision } = await readAndDraft(token);
    expect((await call(h, token, "propose_allocation", { ...decision, share_revision: revision })).isError).toBe(false);
    const events = (await list(h, owner))[0].timeline.length;
    const checked = await call(h, token, "check_allocation", decision);
    expect(checked.isError).toBe(false);
    expect(checked.text).toMatch(new RegExp(`A decision for update ${revision} is already saved for the advisor's review`));
    expect(checked.text).toMatch(/Ask Claude to revise/);
    // Nothing recorded as a refusal or a decision.
    expect((await list(h, owner))[0].timeline.length).toBe(events);
  });
});
