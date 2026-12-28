import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, store, type M } from "../support/allocationFixture";
import { addToProposal, decide, household } from "../support/okaforTwoAccounts";
import { call, connect, harness } from "../support/connectorHarness";
import { randomBytes } from "node:crypto";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 3 (3d): the readiness Claude reads (check_proposal_readiness, on the
// snapshot Stratovell shares) and the readiness Stratovell shows must judge the same proposal. Both call the one shared
// evaluator; any difference comes from what the snapshot carries. Fictional Okafor data only.

const T0 = new Date("2026-12-16T12:00:00Z");
async function extra() {
  return {
    ...(await import("@/engines/bulkApproval")),
    ...(await import("@/engines/complianceEngine")),
    ...(await import("@/copilot/request")),
    ...(await import("@/copilot/tools")),
  };
}
let m: M & Awaited<ReturnType<typeof extra>>;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
});
afterEach(() => vi.useRealTimers());

/** Stratovell's readiness (useWorkspaceReadiness's inputs) and Claude's (the tool on the snapshot Stratovell sends), by check. */
function both() {
  const s = store(m);
  const app = m.workspaceReadiness(s, T0).map((c) => [c.label, c.passed, c.detail ?? null] as const);
  const claude = (JSON.parse(m.executeTool(new m.CopilotContext(m.copilotSnapshot(s) as never), "check_proposal_readiness", {}).content) as { checks: { check: string; passed: boolean; detail: string | null }[] }).checks.map((c) => [c.check, c.passed, c.detail] as const);
  return { app, claude };
}
/** Claude's readiness through "Use in Claude": the real consent and MCP handlers on PGlite, on the share's own copy. */
async function throughConnector() {
  const h = await harness(T0);
  try {
    const { token } = await connect(h, m, randomBytes(32).toString("base64url"));
    return JSON.parse((await call(h, token, "check_proposal_readiness")).first) as { ready: boolean; checks: { check: string; passed: boolean | null; detail: string | null }[]; not_shared?: string };
  } finally {
    await h.close();
  }
}
const byId = (id: string) => store(m).recommendations.find((r) => r.id === id)!;
const pendingIds = () => store(m).workingDraft.memberIds.filter((id) => !byId(id).approvedByAdvisor);

async function issuedThenNew() {
  household(m);
  addToProposal(m, await decide(m));
  const include = m.includeAllPlan(store(m)).ids;
  expect(store(m).approveRecommendationsAndVersion("Fictional version.", pendingIds(), include)).toMatchObject({ ok: true });
  expect(store(m).startNewProposal()).toMatchObject({ ok: true });
}

// The share withholds the advisor's identity and the disclosure text (connectorInputs), so on the share's own copy the
// evaluator can't judge those two checks. Before PR 3 Claude read them as failed while Stratovell showed them passing.
// Now they are reported as not shared (passed: null), and every other check agrees with Stratovell's, result and detail.
// Compared by position: the share's copy redacts the client's name (in this fixture "Client") in labels.
const WITHHELD = ["advisor_profile", "disclosures_included"];
const NOT_SHARED = "Kept in Stratovell and not shared with Claude. Stratovell checks it before any document.";
async function agrees() {
  const s = store(m);
  const app = m.workspaceReadiness(s, T0);
  const claude = await throughConnector();
  expect(claude.checks).toHaveLength(app.length);
  app.forEach((c, i) => {
    const got = claude.checks[i];
    if (WITHHELD.includes(c.code)) expect(got).toMatchObject({ passed: null, detail: NOT_SHARED });
    else expect([got.passed, got.detail]).toEqual([c.passed, c.detail ?? null]);
  });
  const judged = app.filter((c) => !WITHHELD.includes(c.code));
  expect(claude.ready).toBe(judged.every((c) => c.passed));
  expect(claude.not_shared).toMatch(/advisor profile and the required disclosures/);
}

describe("PR 3: Claude's readiness through Use in Claude agrees with Stratovell's", () => {
  it("before any version", async () => {
    household(m);
    addToProposal(m, await decide(m));
    await agrees();
  });

  it("after version 1 is issued and the next proposal is started", async () => {
    await issuedThenNew();
    await agrees();
  });

  it("after version 1, with Claude's next proposal added", async () => {
    await issuedThenNew();
    addToProposal(m, await decide(m));
    await agrees();
  });

  it("the share never carries version membership, nor the earlier version's records", async () => {
    await issuedThenNew();
    addToProposal(m, await decide(m));
    expect(m.copilotSnapshot(store(m)).versions?.[0]?.recommendationIds.length).toBeGreaterThan(0);
    const { buildShare } = await import("@/components/connector/shareBuild");
    const body = JSON.stringify(buildShare(store(m), "0123456789abcdef0123456789abcdef", false).body);
    expect(body).not.toContain("recommendationIds");
    expect(body).not.toContain('"versions"');
  });
});

describe("PR 3: Claude's readiness in Stratovell AI agrees with Stratovell's", () => {
  it("before any version: the same checks pass and fail", async () => {
    household(m);
    addToProposal(m, await decide(m));
    const { app, claude } = both();
    expect(claude).toEqual(app);
  });

  it("after version 1 is issued and the next proposal is started: version 1's records are history in both", async () => {
    await issuedThenNew();
    const { app, claude } = both();
    expect(claude).toEqual(app);
  });

  it("after version 1, with Claude's next proposal added: the same checks pass and fail", async () => {
    await issuedThenNew();
    addToProposal(m, await decide(m));
    const { app, claude } = both();
    expect(claude).toEqual(app);
  });
});
