import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createHash } from "node:crypto";
import type { ApprovedSnapshot } from "@/domain/types";
import { load as loadFixture, scripted, store, textOf, approveAndShow } from "../support/allocationFixture";
import { AAPL, NVDA, VTI, okafor } from "../support/okaforFixture";

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);

// ADVISOR_WORKFLOW_QUALITY.md PR 5 (findings 5a-5d): a version approved from this PR on freezes `clientProposal`
// ("executive-v1") and the required discovery count. Its documents resolve [Firm] to the recorded firm name (the
// fictional sample firm included: every page says the firm is fictional), put the before/after allocation on Your
// Proposal, describe data completeness in words instead of an unexplained score, and count the required discovery
// questions instead of the legacy ten. A version approved before it reprints byte for byte. Fictional Okafor household.
// The setup (scripted Claude decision, versions 1 and 2) is the one tests/pdf/clientWording.test.ts uses.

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
  // IDs come from Math.random: seeded, so the byte-for-byte hashes below are reproducible.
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
const weights = [
  { asset_class: "equity", pct: 71 },
  { asset_class: "fixed_income", pct: 26 },
  { asset_class: "cash", pct: 3 },
];

// Claude's wording as it reached the client PDF in the 23 Dec genuine run: attribution labels, a revision clause, a
// sentence about Stratovell itself and evidence references, around the reasons the advisor approved.
const V1 = {
  outcome: "propose_changes",
  headline: "Move part of the equity into bonds already held",
  rationale: "Stratovell calculated: equity is 87.2% of the scope, fixed income 10.0% and cash 2.8%. Claude suggests: the reviewed brief (client.objectives, client.time_horizon@1a2b3c4d) supports moving part of the equity into bonds already held.",
  client_basis: [{ ref: "client.objectives", supports: "Growing wealth over 15 years supports keeping most of the portfolio in equity." }],
  proposed_weights: weights,
  alternative: { summary: "Keep today's mix." },
  uncertainties: ["Tax treatment is not recorded for the account."],
};
const V2 = {
  ...V1,
  headline: "Revised: reach a steadier mix without selling Microsoft",
  rationale:
    "Revised after the advisor shared update 2: the planned withdrawal is now recorded. Stratovell calculated: equity is 87.2% of the scope, fixed income 10.0% and cash 2.8%. Claude suggests: the reviewed brief (client.objectives, client.liquidity@9f8e7d6c) supports moving part of the equity into bonds already held. Stratovell's evaluator decides what the approved actions achieve.",
};
const G1_WHY = "Reduce Apple Inc., the largest position, and add to the bond fund in the same account.";
const G2_WHY = "Trim NVIDIA Corporation next, as in the version approved earlier.";
const G3_WHY = "Trim the total market fund to rebuild cash.";
const groups = [
  { title: "Apple into the bond fund", rationale: "Reduce Apple Inc., the largest position (holding.H1), and add to the bond fund in the same account.", legs: [{ holding_id: AAPL, change: "reduce", amount: 300_000 }, { holding_id: AGG, change: "increase", amount: 300_000 }], evidence: ["holding.H1"], objective: "client.objectives", assumptions: [] },
  { title: "NVIDIA into the bond fund", rationale: "Claude suggests: trim NVIDIA Corporation next, as in the version approved earlier. Stratovell's evaluator decides what this achieves.", legs: [{ holding_id: NVDA, change: "reduce", amount: 250_000 }, { holding_id: AGG, change: "increase", amount: 250_000 }], evidence: ["holding.H2"], objective: "client.objectives", assumptions: [] },
  // One trade on its own: the only kind whose entry prints its cash (a linked leg's effect is the group's).
  { title: "Rebuild cash", rationale: "Trim the total market fund (holding.H4) to rebuild cash.", legs: [{ holding_id: VTI, change: "reduce", amount: 25_000 }], evidence: ["holding.H4"], objective: "client.objectives", assumptions: [] },
];

/** Claude's decision through the real agent loop and tools, accepted, approved and shown in the client proposal. */
async function decide(m: L, decision: typeof V1) {
  const client = scripted(m, [() => READ, () => ({ tools: [{ name: "propose_allocation", input: { ...decision, groups } }] }), () => ({ text: "Decision returned." })]);
  const { snapshotOf } = await import("../support/allocationFixture");
  const r = (await m.runAgent(snapshotOf(m) as never, "Prepare allocation proposal", { client: client as never, mode: "live", provider: "anthropic", now: NOW, task: "allocation_proposal" })) as import("../support/allocationFixture").Prepared;
  expect(r.allocation?.groups.length, JSON.stringify(r.allocation ?? r.answer)).toBe(3);
  const legs = r.allocation.groups.flatMap((g) => r.drafts.filter((d) => g.legIds.includes(d.id)));
  const strategy = r.drafts.find((d) => d.id === r.allocation.strategyDraftId)!;
  expect(store(m).acceptAgentDrafts([strategy, ...legs], r.context)).toMatchObject({ ok: true });
  approveAndShow(m, [strategy.id, ...legs.map((l) => l.id)]);
}

/** Okafor version 1 from Claude's first draft, then version 2 from its revised draft after the withdrawal changed. */
async function okaforV2(): Promise<{ m: L; v1: ApprovedSnapshot; v2: ApprovedSnapshot }> {
  const m = await load();
  okafor(m);
  await decide(m, V1);
  const a = store(m).approveVersion("Fictional approval: version 1.");
  if (!a.ok) throw new Error(a.failing.join("; "));
  expect(store(m).startNewProposal()).toMatchObject({ ok: true });
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 150_000, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
  await decide(m, V2);
  const b = store(m).approveVersion("Fictional approval: version 2 after the withdrawal changed.");
  if (!b.ok) throw new Error(b.failing.join("; "));
  expect(b.snapshot.version).toBe(2);
  return { m, v1: a.snapshot, v2: b.snapshot };
}

const html = (m: L, s: ApprovedSnapshot, presentation: "issued" | "advisor_record") =>
  m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, m.snapshotTemplateProps(s, { variant: "final", presentation, issuedAt: NOW.toISOString(), timeZone: "UTC" }) as never));
/** One `data-section` block's text: from its opening tag to the next section's. */
const section = (markup: string, name: string) => {
  const at = markup.indexOf(`data-section="${name}"`);
  if (at < 0) return "";
  const next = markup.indexOf("data-section=", at + 10);
  return textOf(markup.slice(at, next < 0 ? undefined : next));
};
/** The Advisor Recommendations page's text (Your Proposal names the page too: this is its own heading). */
const recsPage = (markup: string) => {
  const t = textOf(markup);
  const at = t.indexOf("05 Advisor Recommendations");
  const end = t.indexOf("Before / After Allocation", at);
  return t.slice(at, end < 0 ? undefined : end);
};
const count = (text: string, part: string) => text.split(part).length - 1;
const json = (v: ApprovedSnapshot) => JSON.parse(JSON.stringify(v)) as ApprovedSnapshot;
/** The same version as one approved before PR 5: no marker, no frozen count, its fingerprint recomputed. */
const beforePr5 = (m: L, v: ApprovedSnapshot): ApprovedSnapshot => {
  const inputs = { ...v.inputs } as ApprovedSnapshot["inputs"] & { clientProposal?: string; requiredDiscovery?: unknown };
  delete inputs.clientProposal;
  delete inputs.requiredDiscovery;
  const b = { ...v, inputs };
  return { ...b, fingerprint: m.snapshotFingerprint(b) };
};
/** C4: the same version as approved with executive-v1 (the PR 5 layout), the fingerprint recomputed. */
const asV1 = (m: L, v: ApprovedSnapshot): ApprovedSnapshot => {
  const b = { ...v, inputs: { ...v.inputs, clientProposal: "executive-v1" as const } };
  return { ...b, fingerprint: m.snapshotFingerprint(b) };
};
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const FIRM = "Harbor & Pine Wealth Partners";
// Recorded from the base build (79b8b92, before PR 5) for the same seeded version: an older version reprints byte for byte.
const BASE_CLIENT_SHA = "bece50bec744dd2ded0f44e35284a9c98640ed2fe07fc00dc4b97e492ff6338a";
const BASE_RECORD_SHA = "a0d0f8590030022460b0b77ab00be84fd401cac3d527de0ebee7df3127d4c8ff";

describe("PR 5: the executive-proposal marker is part of the version", () => {
  it("a version approved now freezes it and the required count; the fingerprint covers both; a backup keeps them", async () => {
    const { m, v2 } = await okaforV2();
    const i = v2.inputs as { clientProposal?: string; requiredDiscovery?: { total: number; complete: number } };
    // C4: a version approved now freezes executive-v2; executive-v1 versions keep theirs (below).
    // ACCEPTANCE_CORRECTIONS.md (intended update): a version approved now freezes executive-v3, which keeps executive-v2's sections.
    expect(i.clientProposal).toBe("executive-v3");
    expect(i.requiredDiscovery).toEqual({ total: expect.any(Number), complete: expect.any(Number) });
    expect(i.requiredDiscovery!.total).toBeGreaterThan(10);
    expect(i.requiredDiscovery!.complete).toBe(i.requiredDiscovery!.total);
    expect(m.snapshotIntegrity(v2)).toBeNull();
    for (const key of ["clientProposal", "requiredDiscovery"]) {
      const stripped = json(v2) as unknown as { inputs: Record<string, unknown> };
      delete stripped.inputs[key];
      expect(m.snapshotIntegrity(stripped as never), key).not.toBeNull();
    }
    const unknown = json(v2) as unknown as { inputs: Record<string, unknown> };
    unknown.inputs.clientProposal = "executive-v9";
    expect(m.checkSnapshot(unknown).ok).toBe(false);
    expect(m.snapshotStatus(v2, store(m) as never, NOW)).toEqual({ kind: "matches" });
    expect(m.snapshotStatus(beforePr5(m, v2), store(m) as never, NOW)).toEqual({ kind: "matches" });
    expect(m.snapshotIntegrity(asV1(m, v2))).toBeNull();
    expect(m.checkSnapshot(json(asV1(m, v2))).ok).toBe(true);
    expect(m.snapshotStatus(asV1(m, v2), store(m) as never, NOW)).toEqual({ kind: "matches" });
    const parsed = m.parseBackup(m.serializeBackup(m.createBackup(store(m), NOW)), { disclosureIds: m.DISCLOSURE_LIBRARY.map((d) => d.id) });
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    expect(JSON.stringify(parsed.backup.engagement.snapshots.find((x) => x.id === v2.id))).toBe(JSON.stringify(v2));
  });
});

describe("PR 5: version 2's client proposal", () => {
  it("5a: disclosures name the recorded firm; no [Firm] placeholder and no added regulatory claim", async () => {
    const { m, v2 } = await okaforV2();
    expect(v2.inputs.advisor.firmName).toBe(FIRM);
    expect(textOf(html(m, v2, "issued"))).not.toContain("[Firm]");
    // The library wording with the name is executive-v1's; executive-v2's firm-neutral wording is in executiveProposal.test.ts.
    const text = textOf(html(m, asV1(m, v2), "issued"));
    expect(text).not.toContain("[Firm]");
    expect(text).toContain(`${FIRM} and its representatives are compensated for advisory services`);
    expect(text).toContain(`An advisory relationship with ${FIRM} begins only`);
    // The library's wording, unchanged apart from the name: nothing about registration is added.
    expect(text).not.toMatch(/registered (investment )?advis/i);
  });

  it("5b: Your Proposal shows the allocation before and after, by asset class, before the detail pages", async () => {
    const { m, v2 } = await okaforV2();
    // executive-v1's table; executive-v2 shows Now, Recommended and Target (executiveProposal.test.ts).
    const markup = html(m, asV1(m, v2), "issued");
    const story = section(markup, "your-proposal");
    expect(story).toMatch(/Your allocation before and after Asset class Now Proposed/);
    expect(story).toMatch(/Equity \d+\.\d% \d+\.\d%/);
    expect(story).toMatch(/Fixed Income \d+\.\d% \d+\.\d%/);
    const t = textOf(markup);
    // Straight after the goal: before what changes and every detail page.
    expect(story.indexOf("Your allocation before and after")).toBeGreaterThan(story.indexOf("Your goal"));
    expect(story.indexOf("Your allocation before and after")).toBeLessThan(story.indexOf("What changes"));
    expect(t.indexOf("Your allocation before and after")).toBeLessThan(t.indexOf("Executive Summary"));
  });

  it("5c: data completeness in words, never an unexplained score", async () => {
    const { m, v2 } = await okaforV2();
    const text = textOf(html(m, v2, "issued"));
    expect(text).not.toContain("Data Quality Score");
    expect(text).toMatch(/Data completeness \d+ of \d+ holdings valued/);
    expect(text).toMatch(/cost basis recorded for \d+ of \d+/);
  });

  it("5d: both documents count the required discovery questions, not the legacy ten", async () => {
    const { m, v2 } = await okaforV2();
    const n = (v2.inputs as { requiredDiscovery: { total: number } }).requiredDiscovery.total;
    for (const presentation of ["issued", "advisor_record"] as const) {
      const text = textOf(html(m, v2, presentation));
      expect(text, presentation).not.toMatch(/of 10 (questions )?answered/);
      expect(text, presentation).toContain(`${n} of ${n} required discovery questions answered and reviewed`);
    }
  });
});

describe("PR 5: a version approved before it reprints exactly as approved", () => {
  it("keeps [Firm], the score and the legacy count, byte for byte", async () => {
    const { m, v2 } = await okaforV2();
    const old = beforePr5(m, v2);
    const client = html(m, old, "issued");
    const record = html(m, old, "advisor_record");
    expect(textOf(client)).toContain("[Firm] and its representatives");
    expect(textOf(client)).toContain("Data Quality Score");
    expect(textOf(client)).toMatch(/\d+ of 10 questions answered/);
    if (process.env.PRINT_SHA) console.log("SHA", sha(client), sha(record));
    expect(sha(client)).toBe(BASE_CLIENT_SHA);
    expect(sha(record)).toBe(BASE_RECORD_SHA);
  });
});

describe("PR 5: a workspace draft gets the executive layout from the PDF route", () => {
  it("the draft route resolves [Firm], shows before and after, and counts the required questions it computes itself", async () => {
    const { m } = await okaforV2();
    const { chromium } = await import("../support/fakeChromium");
    chromium.reset();
    const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
    const st = store(m) as unknown as Record<string, unknown>;
    const state = { client: st.client, advisor: st.advisor, accounts: st.accounts, holdings: st.holdings, recommendations: st.recommendations, disclosures: st.disclosures, fxRates: st.fxRates, sourceDocuments: [], sections: st.proposalSections, proposal: st.proposal, classifications: st.classifications };
    // A caller can't supply the count: the route computes it from the client record.
    const res = await POST(new Request("http://localhost/api/proposals/p1/generate-pdf?variant=draft", { method: "POST", body: JSON.stringify({ state, timeZone: "UTC", requiredDiscovery: { total: 99, complete: 1 } }) }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const text = textOf(chromium.html[chromium.html.length - 1]);
    expect(text).not.toContain("[Firm]");
    // C4: the draft gets the current layout, executive-v2, with its sections computed from the draft's own desk.
    expect(text).toContain("Your allocation now and recommended");
    expect(text).toContain("Planned withdrawal: USD 150,000, within 1 year.");
    expect(text).toContain("Risks, trade-offs and uncertainties");
    expect(text).not.toContain("Executive Summary");
    expect(text).toMatch(/Data completeness \d+ of \d+ holdings valued/);
    expect(text).not.toContain("99 required");
    expect(text).toMatch(/(\d+) of \1 required discovery questions answered and reviewed/);
  });
});
