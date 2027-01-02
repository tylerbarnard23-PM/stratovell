import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createHash } from "node:crypto";
import type { ApprovedSnapshot } from "@/domain/types";
import { load as loadFixture, scripted, store, approveAndShow } from "../support/allocationFixture";
import { AAPL, NVDA, VTI, okafor } from "../support/okaforFixture";

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);

// Issue #216 A1 (docs/roadmap/POST_215_CORRECTIONS.md): today a sale larger than its holding is refused. A version
// approved while such a sale was cut off at a full exit keeps its frozen results: it is verified and shown as approved,
// reprints byte for byte, and readiness still refuses to issue it, as it always did. Fictional Okafor household.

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

/**
 * The same version as one approved while the total market fund trim (USD 25,000) was entered as USD 100,000 more than
 * the fund's USD 567,625, and cut off at a full exit. Its results are computed with that earlier rule.
 */
function approvedWithClampedSale(m: L, v: ApprovedSnapshot): ApprovedSnapshot {
  const recommendations = v.inputs.recommendations.map((r) => (r.relatedHoldingId === VTI && r.type === "reduce" ? { ...r, actionAmount: 667_625, actionAmountUnit: "amount" as const } : r));
  const base = { ...v, inputs: { ...v.inputs, recommendations } };
  return { ...base, results: m.snapshotResults(base, { clampOversizedSale: true }), fingerprint: m.snapshotFingerprint(base) };
}

// Recorded on 56be412 (production before the correction), where every standalone oversized sale was cut off.
const CLAMPED = {
  issued: "06bea26995ae12f0d466af2a294659c4117d713c896317f935768c0b90ea5d56",
  advisor_record: "b49e8003efbe97d438c944b87231cd05d041cb9303006cd381addcf54fc5a6bf",
  meeting: "1515c350a3ffdadda17a2488e87fc93d33787baded99bd301872a84af8c0dd2a",
};

describe("a version approved while an oversized sale was cut off at a full exit", () => {
  it("stays verified and is shown under the rule it was approved with", async () => {
    const { m, v } = await version();
    const legacy = approvedWithClampedSale(m, v);
    expect(m.snapshotIntegrity(legacy)).toBeNull();
    expect(m.approvedUnderRule(legacy)).toEqual({ clampOversizedSale: true });
    expect(m.snapshotTemplateProps(legacy, { variant: "final", presentation: "issued", timeZone: "UTC" }).evaluator).toEqual({ clampOversizedSale: true });
    // Hand-calculated: the full exit moved the fund's whole USD 567,625 into cash; today's rule leaves both unchanged.
    const cls = (s: ApprovedSnapshot["results"], c: string) => s.proposed.byClass.find((b) => b.assetClass === c)?.value ?? 0;
    const today = m.snapshotResults(legacy);
    expect(cls(legacy.results, "cash") - cls(today, "cash")).toBeCloseTo(567_625, 2);
    expect(cls(today, "equity") - cls(legacy.results, "equity")).toBeCloseTo(567_625, 2);
    expect(legacy.results.proposed.total).toBeCloseTo(today.proposed.total!, 2);
  });

  it("readiness still refuses to issue it", async () => {
    const { m, v } = await version();
    const failing = m.snapshotReadiness(approvedWithClampedSale(m, v), NOW).filter((c) => !c.passed).map((c) => c.code);
    expect(failing).toContain("actions_executable");
  });

  it("an altered result is still refused", async () => {
    const { m, v } = await version();
    const altered = JSON.parse(JSON.stringify(approvedWithClampedSale(m, v))) as ApprovedSnapshot;
    altered.results.proposed.byClass[0].value += 1_000;
    expect(m.snapshotIntegrity(altered)).toMatch(/don't match its inputs/);
  });

  it("reprints byte for byte: client PDF, advisor record and meeting view", async () => {
    const { m, v } = await version();
    const legacy = approvedWithClampedSale(m, v);
    const now = { issued: sha(html(m, legacy, "issued")), advisor_record: sha(html(m, legacy, "advisor_record")), meeting: sha(html(m, legacy, "meeting")) };
    expect(now).toEqual(CLAMPED);
  });
});
