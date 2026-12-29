import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { ApprovedSnapshot } from "@/domain/types";
import { load as loadFixture, scripted, store, approveAndShow } from "../support/allocationFixture";
import { AAPL, NVDA, VTI, okafor } from "../support/okaforFixture";
import { chromiumExecutable, printHtmlToPdf, readPdfPages, squash } from "../support/realPdf";

// ACCEPTANCE_CORRECTIONS.md finding 5: an advisor record generated under executive-v3 prints as one flow after its
// cover, so its footers number physical pages, no page before the last is left mostly blank and every page carries
// one watermark. A record of a version approved under executive-v2 keeps its section-per-box layout. Fictional data.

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

function record(m: L, s: ApprovedSnapshot): string {
  const props = m.snapshotTemplateProps(s, { variant: "final", presentation: "advisor_record", issuedAt: NOW.toISOString(), timeZone: "UTC" });
  return m.buildPrintableHtml(props as never, m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, props as never)));
}
/** The same version as one approved under executive-v2: its stored marker only, as an older approval holds it. */
const underV2 = (v: ApprovedSnapshot): ApprovedSnapshot => ({ ...v, inputs: { ...v.inputs, clientProposal: "executive-v2" } }) as ApprovedSnapshot;

describe("finding 5: advisor record layout", () => {
  it("executive-v3 prints the record as one flow with physical page numbers and one watermark per page", async () => {
    const { m, v } = await version();
    expect(v.inputs.clientProposal).toBe("executive-v4");
    const html = record(m, v);
    expect(html).toContain('class="pdf-document pdf-record-flow"');
    expect(html).toContain('"Page " counter(page)');
    expect(html.match(/pdf-watermark-page/g)?.length).toBe(1 + 2);
    const old = record(m, underV2(v));
    expect(old).not.toContain("pdf-record-flow");
    expect(old).not.toContain("counter(page)");
  });

  const exe = chromiumExecutable();
  it.skipIf(!exe)("in real Chromium, the footers number physical pages and no page before the last is mostly blank", async () => {
    const { m, v } = await version();
    const pages = await readPdfPages(await printHtmlToPdf(record(m, v), exe!));
    const body = pages.slice(1);
    for (const p of body) expect(squash(p.items.map((i) => i.str).join(" "))).toContain(squash(`Page ${p.number}`));
    for (const p of body.slice(0, -1)) {
      // Lowest line of text above the footer band (y is measured up from the page's bottom edge).
      const lowest = Math.min(...p.items.filter((i) => i.y > 72).map((i) => i.y));
      expect(lowest, `page ${p.number} ends ${Math.round(lowest)}pt above the bottom`).toBeLessThan(p.height / 3);
    }
    expect(pages.length).toBeLessThan(13);
  }, 120_000);
});
