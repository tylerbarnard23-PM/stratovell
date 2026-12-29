import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createHash } from "node:crypto";
import type { ApprovedSnapshot } from "@/domain/types";
import { load as loadFixture, scripted, store, approveAndShow } from "../support/allocationFixture";
import { AAPL, NVDA, VTI, okafor } from "../support/okaforFixture";

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);

// ACCEPTANCE_CORRECTIONS.md: issued versions are never rewritten. (1) A version approved while an action saved without
// an amount was sized implicitly stays valid, is shown with that size and can still be issued. (2) A version approved
// with executive-v2 reprints byte for byte after the document corrections. Fictional Okafor household.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "" } };
});

const NOW = new Date("2026-12-16T12:00:00Z");
const AGG = "h_okafor_agg";

beforeEach(() => {
  vi.resetModules();
  (globalThis as { window: { localStorage: Storage } }).window.localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  let seed = 23;
  vi.spyOn(Math, "random").mockImplementation(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function load() {
  return { ...(await loadFixture()), ...(await import("@/engines/snapshotRecord")) };
}
type L = Awaited<ReturnType<typeof load>>;

const READ = { tools: [{ name: "get_portfolio_overview", input: {} }, { name: "get_scope_overview", input: {} }, { name: "get_client_evidence", input: {} }] };
const DECISION = {
  outcome: "propose_changes",
  headline: "Move part of the equity into bonds already held",
  rationale: "The reviewed brief supports moving part of the equity into bonds already held.",
  client_basis: [{ ref: "client.objectives", supports: "Growing wealth over 15 years supports keeping most of the portfolio in equity." }],
  proposed_weights: [
    { asset_class: "equity", pct: 71 },
    { asset_class: "fixed_income", pct: 26 },
    { asset_class: "cash", pct: 3 },
  ],
  alternative: { summary: "Keep today's mix." },
  uncertainties: ["Tax treatment is not recorded for the account."],
  groups: [
    { title: "Apple into the bond fund", rationale: "Reduce Apple Inc. and add to the bond fund in the same account.", legs: [{ holding_id: AAPL, change: "reduce", amount: 300_000 }, { holding_id: AGG, change: "increase", amount: 300_000 }], evidence: ["holding.H1"], objective: "client.objectives", assumptions: [] },
    { title: "NVIDIA into the bond fund", rationale: "Trim NVIDIA Corporation next.", legs: [{ holding_id: NVDA, change: "reduce", amount: 250_000 }, { holding_id: AGG, change: "increase", amount: 250_000 }], evidence: ["holding.H2"], objective: "client.objectives", assumptions: [] },
    { title: "Rebuild cash", rationale: "Trim the total market fund to rebuild cash.", legs: [{ holding_id: VTI, change: "reduce", amount: 25_000 }], evidence: ["holding.H4"], objective: "client.objectives", assumptions: [] },
  ],
};

async function version(): Promise<{ m: L; v: ApprovedSnapshot }> {
  const m = await load();
  okafor(m);
  const client = scripted(m, [() => READ, () => ({ tools: [{ name: "propose_allocation", input: DECISION }] }), () => ({ text: "Decision returned." })]);
  const { snapshotOf } = await import("../support/allocationFixture");
  const r = (await m.runAgent(snapshotOf(m) as never, "Prepare allocation proposal", { client: client as never, mode: "live", provider: "anthropic", now: NOW, task: "allocation_proposal" })) as import("../support/allocationFixture").Prepared;
  const legs = r.allocation.groups.flatMap((g) => r.drafts.filter((d) => g.legIds.includes(d.id)));
  const strategy = r.drafts.find((d) => d.id === r.allocation.strategyDraftId)!;
  expect(store(m).acceptAgentDrafts([strategy, ...legs], r.context)).toMatchObject({ ok: true });
  approveAndShow(m, [strategy.id, ...legs.map((l) => l.id)]);
  const a = store(m).approveVersion("Fictional approval.");
  if (!a.ok) throw new Error(a.failing.join("; "));
  return { m, v: a.snapshot };
}

const html = (m: L, s: ApprovedSnapshot, presentation: "issued" | "advisor_record" | "meeting") =>
  m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, m.snapshotTemplateProps(s, { variant: "final", presentation, issuedAt: NOW.toISOString(), timeZone: "UTC" }) as never));
const sha = (x: string) => createHash("sha256").update(x).digest("hex");

/** The same version as one approved while the cash trim was saved without an amount and sized at half, as it then was. */
function approvedWithImplicitSize(m: L, v: ApprovedSnapshot): ApprovedSnapshot {
  const recommendations = v.inputs.recommendations.map((r) => (r.relatedHoldingId === VTI && r.type === "reduce" ? { ...r, actionAmount: undefined, actionAmountUnit: undefined } : r));
  const base = { ...v, inputs: { ...v.inputs, recommendations } };
  return { ...base, results: m.snapshotResults(base, { implicitSize: true }), fingerprint: m.snapshotFingerprint(base) };
}

describe("a version approved with an implicitly sized action", () => {
  it("stays valid, is shown with the size it was approved with and can still be issued", async () => {
    const { m, v } = await version();
    const legacy = approvedWithImplicitSize(m, v);
    expect(m.snapshotIntegrity(legacy)).toBeNull();
    expect(m.approvedUnderRule(legacy)).toEqual({ implicitSize: true });
    expect(m.snapshotTemplateProps(legacy, { variant: "final", presentation: "issued", timeZone: "UTC" }).evaluator).toEqual({ implicitSize: true });
    // Its stored results differ from today's rule (the trim would not be applied) and match the implicit half.
    expect(m.snapshotResults(legacy)).not.toEqual(legacy.results);
    const failing = m.snapshotReadiness(legacy, NOW).filter((c) => !c.passed).map((c) => c.code);
    expect(failing).not.toContain("actions_executable");
    expect(failing).toEqual(m.snapshotReadiness(v, NOW).filter((c) => !c.passed).map((c) => c.code));
  });

  it("an altered result is still refused", async () => {
    const { m, v } = await version();
    const legacy = approvedWithImplicitSize(m, v);
    const altered = JSON.parse(JSON.stringify(legacy)) as ApprovedSnapshot;
    altered.results.proposed.byClass[0].value += 1_000;
    expect(m.snapshotIntegrity(altered)).toMatch(/don't match its inputs/);
  });
});

// Codex review of 00b3337 (P2): recorded at a32479c for the same executive-v2 version with the cash trim saved without an
// amount, then sized at half by default. Under the implicit-size rule it still prints its effect tables, funding notes and
// sale previews, byte for byte; only a version approved before the zero floor prints them without.
const IMPLICIT_V2 = {
  issued: "044275784bc945a9c6c9638bfa4a397f3cf43124630b83f40302c71a25349879",
  advisor_record: "cfc5c84e7997f9a378ff92635389db6d914d0c6ffd2a39e11f9615102ce06666",
  meeting: "0d3b8a7b2477e6c3ef0e7daf17eafbb20c44978c14f64923558aeccc2fcd7448",
};

describe("an executive-v2 version approved with an implicitly sized action reprints byte for byte", () => {
  it("client PDF, advisor record and meeting view", async () => {
    const { m, v: approved } = await version();
    const recommendations = approved.inputs.recommendations.map((r) => (r.relatedHoldingId === VTI && r.type === "reduce" ? { ...r, actionAmount: undefined, actionAmountUnit: undefined } : r));
    const b = { ...approved, inputs: { ...approved.inputs, recommendations, clientProposal: "executive-v2" } } as ApprovedSnapshot;
    const v = { ...b, results: m.snapshotResults(b, { implicitSize: true }), fingerprint: m.snapshotFingerprint(b) };
    expect(m.snapshotIntegrity(v)).toBeNull();
    expect(m.approvedUnderRule(v)).toEqual({ implicitSize: true });
    const now = { issued: sha(html(m, v, "issued")), advisor_record: sha(html(m, v, "advisor_record")), meeting: sha(html(m, v, "meeting")) };
    expect(now).toEqual(IMPLICIT_V2);
  });
});

// Recorded at a32479c (the production baseline) for this seeded executive-v2 version, before any document correction.
const EXEC_V2 = {
  issued: "35d65a8b58584b9dea80d710dcbb95663dd47136a81ab9db64a7c777b92d8c89",
  advisor_record: "694fc418174c846a40bb780ba6f5e6b9cfe96b52184dcc8a5935c359c11e7213",
  meeting: "fa8fafbb7612a6d93f42be234b3f2a1dbe33fcbb19e27e03f65a610ccecb009b",
};

describe("an executive-v2 version reprints byte for byte", () => {
  it("client PDF, advisor record and meeting view", async () => {
    const { m, v: approved } = await version();
    // The same version as one approved with executive-v2 (before the corrections): the marker it froze, its fingerprint recomputed.
    const b = { ...approved, inputs: { ...approved.inputs, clientProposal: "executive-v2" } } as ApprovedSnapshot;
    const v = { ...b, fingerprint: m.snapshotFingerprint(b) };
    expect(m.snapshotIntegrity(v)).toBeNull();
    const now = { issued: sha(html(m, v, "issued")), advisor_record: sha(html(m, v, "advisor_record")), meeting: sha(html(m, v, "meeting")) };
    expect(now).toEqual(EXEC_V2);
  });
});
