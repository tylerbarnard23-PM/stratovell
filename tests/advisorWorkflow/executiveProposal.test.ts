import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createHash } from "node:crypto";
import type { ApprovedSnapshot } from "@/domain/types";
import { load as loadFixture, scripted, store, textOf, approveAndShow } from "../support/allocationFixture";
import { AAPL, CASH_ID, NVDA, OKAFOR_ACC, VTI, okafor } from "../support/okaforFixture";

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);

// ADVISOR_WORKFLOW_QUALITY.md §13 (correction C4, Part 3): a version approved from C4 on freezes `clientProposal:
// "executive-v2"`. Its client PDF is an executive proposal: objectives, allocation now / recommended / target, what
// changes and why, liquidity, material risks and trade-offs, and implementation, followed by the supporting pages,
// without the repeated Executive Summary and Proposed Portfolio pages, the unestablished implementation plan, or firm
// facts the advisor never recorded. A version approved with "executive-v1", or with no marker, reprints byte for byte.
// Fictional Okafor household; the setup is tests/advisorWorkflow/clientProposal.test.ts's, with a $90,000 reserve.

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
async function okaforV2(o: { targets?: Record<string, number>; residence?: string; own?: number; confirm?: number | null; note?: string } = {}): Promise<{ m: L; v1: ApprovedSnapshot; v2: ApprovedSnapshot }> {
  const m = await load();
  okafor(m);
  if (o.residence) store(m).setClient({ countryOfResidence: o.residence });
  for (const [c, pct] of Object.entries(o.targets ?? {})) store(m).setDraftTarget(c as never, pct);
  await decide(m, V1);
  const a = store(m).approveVersion("Fictional approval: version 1.");
  if (!a.ok) throw new Error(a.failing.join("; "));
  expect(store(m).startNewProposal()).toMatchObject({ ok: true });
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 150_000, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
  // C4: the joint account's cash line, with any reserve of the account's own (none unless the test says).
  store(m).setAccountFunding(OKAFOR_ACC, { cashHoldingId: CASH_ID, reserve: o.own ?? 0, reserveCurrency: "USD" });
  // Codex on 881aa49: the advisor confirms $90,000 of that cash for the withdrawal (held before and after the
  // proposal): only this part is set aside for it. `confirm: null` confirms none.
  const confirm = o.confirm === undefined ? 90_000 : o.confirm;
  if (confirm != null) expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: confirm })).toMatchObject({ ok: true });
  await decide(m, V2);
  if (o.note) store(m).setProposalNotes(o.note);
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
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const FIRM = "Harbor & Pine Wealth Partners";
// Recorded from the base build (79b8b92, before PR 5) for the same seeded version: an older version reprints byte for byte.
const BASE_CLIENT_SHA = "bece50bec744dd2ded0f44e35284a9c98640ed2fe07fc00dc4b97e492ff6338a";
const BASE_RECORD_SHA = "a0d0f8590030022460b0b77ab00be84fd401cac3d527de0ebee7df3127d4c8ff";

/** The same version as one approved with an earlier marker (or none), its fingerprint recomputed. */
const withMarker = (m: L, v: ApprovedSnapshot, marker: "executive-v1" | "executive-v2" | null): ApprovedSnapshot => {
  // Codex on 881aa49: a version approved before C4 never froze the withdrawal reserve (an executive-v2 one did).
  if (marker !== "executive-v2") {
    const { withdrawalReserve: _wr, ...inputs } = v.inputs;
    void _wr;
    v = { ...v, inputs };
  }
  if (marker == null) return beforePr5(m, v);
  const b = { ...v, inputs: { ...v.inputs, clientProposal: marker } } as ApprovedSnapshot;
  return { ...b, fingerprint: m.snapshotFingerprint(b) };
};
// Recorded from the C3 build (be22076 + this setup, before C4) for the same seeded version 2, re-marked: a version
// approved with executive-v1, or with no marker, reprints byte for byte.
const V1_MARKER = { client: "8055b2c40465cb6a491b640bd62e05fbc10da622c73bf9e3ba504f864c79784b", record: "56abd9e6e9509b8b9ef50759f5d36496dd49676d882a39a14c9194a1516626ea" };
const NO_MARKER = { client: "fc140a79ddf2aa9d4d2ca0e3abe8220d0a7bd8a0cb61950e4e3d5e001fefeea9", record: "ff87099cebaf453ece4bc532ccbdd46572865c4d20ce692499d5319f1467c22d" };

describe("C4: the executive-v2 marker", () => {
  it("a version approved now freezes executive-v2; the fingerprint covers it; a backup restores it", async () => {
    const { m, v2 } = await okaforV2();
    // ACCEPTANCE_CORRECTIONS.md (intended update): a version approved now freezes executive-v3, which keeps executive-v2's sections.
    expect((v2.inputs as { clientProposal?: string }).clientProposal).toBe("executive-v4");
    expect(m.snapshotIntegrity(v2)).toBeNull();
    expect(m.snapshotStatus(v2, store(m) as never, NOW)).toEqual({ kind: "matches" });
    const parsed = m.parseBackup(m.serializeBackup(m.createBackup(store(m), NOW)), { disclosureIds: m.DISCLOSURE_LIBRARY.map((d) => d.id) });
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    expect(JSON.stringify(parsed.backup.engagement.snapshots.find((x) => x.id === v2.id))).toBe(JSON.stringify(v2));
  });

  it("versions approved with executive-v1, or with no marker, reprint byte for byte (client PDF and advisor record)", async () => {
    // The recorded setup: a $90,000 reserve of the joint account's own, none confirmed for the withdrawal.
    const { m, v2 } = await okaforV2({ own: 90_000, confirm: null });
    const shas = (s: ApprovedSnapshot) => ({ client: sha(html(m, s, "issued")), record: sha(html(m, s, "advisor_record")) });
    expect(m.snapshotIntegrity(withMarker(m, v2, "executive-v1"))).toBeNull();
    expect(shas(withMarker(m, v2, "executive-v1"))).toEqual(V1_MARKER);
    expect(shas(withMarker(m, v2, null))).toEqual(NO_MARKER);
  });
});

describe("C4: version 2's executive client proposal (Your Proposal)", () => {
  it("leads with the reviewed objectives, including the withdrawal, risk and tax answers", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story.indexOf("Your objectives")).toBeGreaterThanOrEqual(0);
    expect(story.indexOf("Your objectives")).toBeLessThan(story.indexOf("Your allocation now and recommended"));
    expect(story).not.toContain("Your goal");
    expect(story).toContain("Grow wealth");
    expect(story).toContain("Time horizon: 15 years");
    expect(story).toContain("Liquidity needs: Planned withdrawal: USD 150,000, within 1 year");
    expect(story).toContain("Willingness to accept losses: Moderate");
    expect(story).toContain("Tax sensitivity: High");
  });

  it("shows the allocation now and recommended; with no target recorded there is no Target column", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toMatch(/Your allocation now and recommended Asset class Now Recommended Equity/);
    expect(story).not.toMatch(/Recommended Target/);
    expect(story).not.toContain("differs from the target mix");
  });

  it("the Target column is the advisor's recorded target, not the strategy's weights, and a difference is said", async () => {
    // The advisor's 60 / 35 / 5 target; the approved strategy proposes 71 / 26 / 3.
    const { m, v2 } = await okaforV2({ targets: { equity: 60, fixed_income: 35, cash: 5 } });
    expect(v2.alternative.targets).toEqual({ equity: 60, fixed_income: 35, cash: 5 });
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toMatch(/Your allocation now and recommended Asset class Now Recommended Target/);
    expect(story).toMatch(/Equity \d+\.\d% \d+\.\d% 60\.0%/);
    expect(story).toMatch(/Fixed Income \d+\.\d% \d+\.\d% 35\.0%/);
    expect(story).toMatch(/Cash & Equivalents \d+\.\d% \d+\.\d% 5\.0%/);
    const table = story.slice(story.indexOf("Your allocation now and recommended"), story.indexOf("What changes"));
    // Recommended is what the approved actions reach; the strategy's 71 / 26 / 3 is not printed as a target.
    expect(table).toContain("Equity 87.2% 70.5% 60.0% Fixed Income 10.0% 26.0% 35.0% Cash & Equivalents 2.8% 3.5% 5.0%");
    expect(table).not.toContain("71.0%");
    expect(story).toContain("The recommended mix differs from the target mix.");
  });

  it("What changes uses whole currency units like the rest of the summary, and the strategy adds no pointer back to the table", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    const changes = story.slice(story.indexOf("What changes"), story.indexOf("stay"));
    expect(changes).toMatch(/: from \$[\d,]+ to \$[\d,]+\./);
    expect(changes).not.toMatch(/\.\d\d /);
    // The allocation table is just above: "reach the proposed mix" and "set out under Advisor Recommendations" repeat it.
    expect(story).not.toContain("The approved actions reach the proposed mix.");
    expect(story).not.toContain("set out under Advisor Recommendations");
  });

  it("orders the core sections: objectives, allocation, changes, why, liquidity, risks, implementation", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    // Each heading found after the one before it ("Liquidity needs" is an objective, so the search moves on in order).
    let from = 0;
    for (const h of ["Your objectives", "Your allocation now and recommended", "What changes", "Why", "Liquidity Planned withdrawal", "Risks, trade-offs and uncertainties", "Implementation"]) {
      const at = story.indexOf(h, from);
      expect(at, h).toBeGreaterThanOrEqual(from);
      from = at + h.length;
    }
  });

  it("liquidity: the reserve held after the proposal covers part of the withdrawal, and the rest is named as not set aside", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toContain("Planned withdrawal: USD 150,000, within 1 year.");
    expect(story).not.toContain("Planned withdrawal: Planned withdrawal");
    expect(story).toMatch(/Okafor Joint Brokerage keeps \$90,000 in cash for it; after the proposed changes its eligible cash is \$121,400\./);
    expect(story).toContain("$90,000 of the $150,000 withdrawal is set aside in the accounts this proposal covers; the other $60,000 isn't set aside in them, so how it is funded is still to be agreed.");
    expect(story).not.toMatch(/withdrawal is (fully )?funded/i);
  });

  it("Codex on 881aa49: an account's own reserve isn't counted as set aside for the withdrawal; only the confirmed part is", async () => {
    // $30,000 of the account's own plus $90,000 confirmed toward the $150,000 withdrawal (all held after the proposal):
    // $60,000 is still unfunded, not $30,000.
    const { m, v2 } = await okaforV2({ own: 30_000 });
    expect(v2.inputs.withdrawalReserve).toEqual({ accountId: OKAFOR_ACC, reserve: 90_000, currency: "USD" });
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toContain("Okafor Joint Brokerage keeps $120,000 in cash ($90,000 for it and $30,000 as its own reserve); after the proposed changes its eligible cash is");
    expect(story).toContain("$90,000 of the $150,000 withdrawal is set aside in the accounts this proposal covers; the other $60,000 isn't set aside in them, so how it is funded is still to be agreed.");
    expect(story).not.toContain("The withdrawal is set aside in full");
    expect(story).toContain("$60,000 of the planned withdrawal isn't set aside in cash in the accounts this proposal covers.");
    expect(story).toContain("Keep $120,000 of Okafor Joint Brokerage's cash ($90,000 for the planned withdrawal and $30,000 as its own reserve).");
  });

  it("Codex on 881aa49: with no reserve confirmed for the withdrawal, the account's own reserve sets none of it aside", async () => {
    const { m, v2 } = await okaforV2({ own: 90_000, confirm: null });
    expect("withdrawalReserve" in v2.inputs).toBe(false);
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toContain("Okafor Joint Brokerage keeps $90,000 in cash as a reserve; after the proposed changes its eligible cash is");
    expect(story).toContain("None of the withdrawal is set aside in cash in the accounts this proposal covers, so how it is funded is still to be agreed.");
    expect(story).not.toContain("The withdrawal is set aside in full");
    expect(story).toContain("Keep $90,000 of Okafor Joint Brokerage's cash as its reserve.");
  });

  it("Codex on 881aa49: the advisor's engagement note opens Your Proposal (the Executive Summary that printed it is gone)", async () => {
    const note = "Fictional note: we agreed to revisit the bond allocation after the withdrawal is paid.";
    const { m, v2 } = await okaforV2({ note });
    expect(v2.inputs.proposal.notes).toBe(note);
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story.indexOf(note)).toBeGreaterThan(-1);
    expect(story.indexOf(note)).toBeLessThan(story.indexOf("Your objectives"));
    expect(count(textOf(html(m, v2, "issued")), note)).toBe(1);
  });

  it("Codex on 881aa49: a target asset class with no holding now or recommended still gets its row", async () => {
    const { m, v2 } = await okaforV2({ targets: { equity: 55, fixed_income: 35, cash: 5, alternatives: 5 } });
    const story = section(html(m, v2, "issued"), "your-proposal");
    const table = story.slice(story.indexOf("Your allocation now and recommended"), story.indexOf("What changes"));
    expect(table).toContain("Alternatives 0.0% 0.0% 5.0%");
    expect(table).toContain("Equity 87.2% 70.5% 55.0%");
    expect(story).toContain("The recommended mix differs from the target mix.");
  });

  it("risks: the direction of the change, the largest holding, cost basis and tax, value dates, and the unfunded part", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toMatch(/All investments can lose value\. Equity moves from \d+\.\d% to \d+\.\d% of the investment scope: a lower equity share generally means smaller swings in value and lower expected long-term growth; neither is guaranteed\./);
    // ACCEPTANCE_CORRECTIONS.md finding 2 (intended update): executive-v3 names the holding that becomes the largest.
    expect(story).toContain("The largest single holding is Apple Inc. at 25.5% of the investment scope now. After the proposed changes it is 16.8%, and iShares Core U.S. Aggregate Bond ETF (Okafor Joint Brokerage) becomes the largest single holding at 20.2%.");
    expect(section(html(m, withMarker(m, v2, "executive-v2"), "issued"), "your-proposal")).toMatch(/The largest single holding, Apple Inc\., is 25\.5% of the investment scope now and 16\.8% after the proposed changes\./);
    // C10: counted over the investment scope, as the other figures are.
    expect(story).toContain("Cost basis is recorded for 0 of the 8 holdings in the investment scope, so the gains or losses on the proposed sales, and any tax on them, aren't estimated. This proposal includes no tax analysis.");
    expect(story).toContain("Values are statement and advisor-recorded values dated Nov 30, 2026, not live prices; they may have changed since.");
    expect(story).toContain("$60,000 of the planned withdrawal isn't set aside in cash in the accounts this proposal covers.");
  });

  it("risks: a currency or country that isn't confirmed is said as unconfirmed, never as holdings outside the reporting currency", async () => {
    // Every Okafor holding is USD in a US account, but no security record confirms it: kept as unknown, not as present.
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).not.toContain("Some holdings or accounts are outside the reporting currency or country");
    expect(story).toContain("It isn't confirmed that every holding, account and the client's residence are within the reporting currency and country; if any are outside, exchange-rate movements and cross-border tax and reporting could affect them.");
  });

  // Older layouts are held by the frozen-hash tests (V1_MARKER, NO_MARKER); both versions here are executive-v2.
  it("print: an executive-v2 client document reserves no box padding the hidden footer would use; the record keeps its", async () => {
    const { m, v2 } = await okaforV2();
    const rule = "@media print { .pdf-page { padding-bottom: 0; } }";
    // Approved under executive-v2, as this check was written: the record keeps its section-per-box layout.
    const underV2 = { ...v2, inputs: { ...v2.inputs, clientProposal: "executive-v2" } } as ApprovedSnapshot;
    expect(html(m, underV2, "issued")).toContain(rule);
    expect(html(m, underV2, "advisor_record")).not.toContain("padding-bottom: 0");
    // ACCEPTANCE_CORRECTIONS.md finding 5: approved now (executive-v3), both documents use the print rules that also keep
    // headings with their text; the record prints as one flow (tests/acceptanceCorrections/recordLayout.test.ts).
    const keep = "@media print { .pdf-page { padding-bottom: 0; } .pdf-page h3, .pdf-page h4 { break-after: avoid; page-break-after: avoid; } }";
    expect(html(m, v2, "issued")).toContain(keep);
    expect(html(m, v2, "advisor_record")).toContain(keep);
  });

  it("closes with one line naming the accounts and the figures' version, not two", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toContain("Covers Okafor Joint Brokerage; figures from approved version 2, in USD.");
    expect(story).not.toContain("The pages that follow show the detail behind them.");
    expect(story).not.toContain("This proposal covers");
  });

  it("objectives: constraints the client said are none take one line, not one line each", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    const objectives = story.slice(story.indexOf("Your objectives"), story.indexOf("Your allocation now and recommended"));
    expect(objectives).not.toMatch(/Securities to retain: None|Restricted investments: None|Other constraints: None/);
    expect(objectives).toMatch(/(Securities to retain|Restricted investments|Other constraints)[^:]*: none\./);
  });

  it("risks: a client resident outside the reporting country keeps the cross-border line as stated", async () => {
    const { m, v2 } = await okaforV2({ residence: "CA" });
    const story = section(html(m, v2, "issued"), "your-proposal");
    expect(story).toContain("Some holdings or accounts are outside the reporting currency or country");
    expect(story).not.toContain("It isn't confirmed that every holding");
  });

  it("why: each approved group's reason once, by account, without repeating the trades listed under Implementation", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    const why = story.slice(story.indexOf("Why"), story.indexOf("Liquidity Planned withdrawal"));
    expect(why).toMatch(new RegExp(`Okafor Joint Brokerage ?: ${G1_WHY.replace(/[.]/g, "\\.")}`));
    expect(why).toMatch(new RegExp(`Okafor Joint Brokerage ?: ${G2_WHY.replace(/[.]/g, "\\.")}`));
    // A single trade keeps its own title; a group's trades are named once, under Implementation.
    expect(why).toMatch(/Reduce Vanguard Total Stock Market ETF by USD 25,000 ?: Trim the total market fund/);
    expect(why).not.toContain("Reduce Apple Inc. by");
    expect(story.indexOf("Reduce Apple Inc. by")).toBeGreaterThan(story.indexOf("Implementation"));
  });

  it("implementation: the approved groups in order with their account, what to confirm first, and that no trade has been placed", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, v2, "issued"), "your-proposal");
    const impl = story.slice(story.indexOf("Implementation"));
    expect(impl).toMatch(/1\. In Okafor Joint Brokerage: Reduce Apple Inc\. by USD 300,000 and increase iShares Core U\.S\. Aggregate Bond ETF by USD 300,000, carried out together\./);
    expect(impl).toMatch(/2\. In Okafor Joint Brokerage: Reduce NVIDIA Corporation by USD 250,000 and increase iShares Core U\.S\. Aggregate Bond ETF by USD 250,000, carried out together\./);
    expect(impl).toMatch(/3\. In Okafor Joint Brokerage: Reduce Vanguard Total Stock Market ETF by USD 25,000\./);
    expect(impl).toContain("Before selling, confirm the cost basis of Apple Inc., NVIDIA Corporation and Vanguard Total Stock Market ETF: the gain or loss on these sales isn't estimated here.");
    expect(impl).toContain("Keep $90,000 of Okafor Joint Brokerage's cash for the planned withdrawal.");
    expect(impl).toContain("No trade has been placed: these are recommendations to discuss with your advisor.");
  });
});

describe("C4: repetition and unestablished firm facts are left out of the v2 client PDF", () => {
  it("no Executive Summary or Proposed Portfolio page, and no firm implementation plan", async () => {
    const { m, v2 } = await okaforV2();
    const t = textOf(html(m, v2, "issued"));
    expect(t).not.toContain("Executive Summary");
    expect(t).not.toContain("Proposed Portfolio");
    expect(t).not.toContain("Implementation considerations");
    expect(t).not.toMatch(/Post-implementation reconciliation|30, 60, 90 days|written client consent|Trade tickets are placed/);
    // The supporting pages stay.
    for (const page of ["Current Portfolio", "Advisor Recommendations", "Before / After Allocation", "Tax Considerations", "Disclosures"]) expect(t).toContain(page);
  });

  it("disclosures keep their topics in firm-neutral words: no Form ADV, Form CRS, compensation or agreement is asserted", async () => {
    const { m, v2 } = await okaforV2();
    const t = textOf(html(m, v2, "issued"));
    for (const title of ["Fees and Expenses", "Conflicts of Interest", "Not an Offer or Agreement"]) expect(t).toContain(title);
    expect(t).not.toMatch(/adviserinfo\.sec\.gov|described in its Form ADV|compensated for advisory services, which creates|begins only when both parties have signed/);
    expect(t).toContain(`Ask ${FIRM} for a description of its fees and how they are charged`);
    expect(t).toContain(`Where ${FIRM} or its representatives are compensated for advice, that compensation creates conflicts of interest`);
    // A firm name ending in "s" never gets "s's": the firm is "the firm" in the possessive.
    expect(t).toContain("an incentive to recommend placing more assets under the firm's management");
    expect(t).not.toContain(`${FIRM}'s`);
    expect(t).toContain(`the terms of any advisory relationship with ${FIRM} are those of the agreement between you and ${FIRM}`);
  });

  it("the advisor record is not shortened and still states what the client document leaves out", async () => {
    const { m, v2 } = await okaforV2();
    const record = textOf(html(m, v2, "advisor_record"));
    expect(record).toContain("Decision Trace");
    // What the client PDF shows and withholds describes this version's own layout.
    expect(record).toContain("opens with Your Proposal (the client's reviewed objectives, the allocation now and recommended, what changes and why, liquidity, risks, trade-offs and uncertainties, and the implementation steps for the approved actions)");
    expect(record).toContain("It has no separate Executive Summary or Proposed Portfolio page");
    const v1Record = textOf(html(m, withMarker(m, v2, "executive-v1"), "advisor_record"));
    expect(v1Record).toContain("opens with Your Proposal (the goal, what changes and why)");
    expect(v1Record).not.toContain("It has no separate Executive Summary");
  });
});

describe("C4: clientLiquidity tells a fully funded, partly funded and short withdrawal apart", () => {
  const reserve = (over: Partial<{ reserve: number; available: number | null; problem: string | null }> = {}) => ({
    accountId: OKAFOR_ACC,
    accountName: "Okafor Joint Brokerage",
    reserve: 150_000,
    reserveCurrency: "USD" as const,
    currency: "USD" as const,
    available: 156_400,
    problem: null,
    ...over,
  });
  const wr = (reserve = 150_000) => ({ accountId: OKAFOR_ACC, reserve, currency: "USD" as const });
  async function plan(answer: Record<string, unknown>, reserves: ReturnType<typeof reserve>[], review = true, withdrawalReserve: ReturnType<typeof wr> | null = reserves.length ? wr(reserves[0].reserve) : null) {
    const m = await load();
    okafor(m);
    store(m).setDiscoveryAnswer("liquidity", answer as never);
    if (review) store(m).recordDiscoveryReview();
    const { clientLiquidity } = await import("@/engines/clientLiquidity");
    return clientLiquidity({ client: store(m).client, desk: { reportingCurrency: "USD", reserves: reserves as never, scope: { accountIds: [...new Set([OKAFOR_ACC, ...reserves.map((r) => r.accountId)])] } as never }, fxRates: [], withdrawalReserve });
  }
  const W = { need: "planned", amount: 150_000, currency: "USD", timing: "within_1_year" };

  it("full: a held reserve that covers the withdrawal", async () => {
    expect(await plan(W, [reserve()])).toMatchObject({ kind: "planned", coverage: "full", setAside: 150_000, uncovered: 0, reserves: [{ state: "held", gap: 0 }] });
  });
  it("partial: a held reserve smaller than the withdrawal; the rest is uncovered, not called funded", async () => {
    expect(await plan(W, [reserve({ reserve: 90_000 })])).toMatchObject({ kind: "planned", coverage: "partial", setAside: 90_000, uncovered: 60_000 });
  });
  it("short: the account's cash after the proposal is below its reserve; only the cash there counts", async () => {
    expect(await plan(W, [reserve({ available: 96_400 })])).toMatchObject({ kind: "planned", coverage: "partial", setAside: 96_400, uncovered: 53_600, reserves: [{ state: "short", gap: 53_600 }] });
  });
  it("Codex on 881aa49: own plus confirmed: only the withdrawal's part counts, after the account's own is held", async () => {
    expect(await plan(W, [reserve()], true, wr(90_000))).toMatchObject({ kind: "planned", coverage: "partial", setAside: 90_000, uncovered: 60_000, reserves: [{ state: "held", withdrawal: 90_000, own: 60_000 }] });
    // $100,000 of cash: the $60,000 own reserve first, so $40,000 is set aside for the withdrawal.
    expect(await plan(W, [reserve({ available: 100_000 })], true, wr(90_000))).toMatchObject({ coverage: "partial", setAside: 40_000, uncovered: 110_000, reserves: [{ state: "short" }] });
  });
  it("Codex on 881aa49: no confirmed reserve: an account's own reserve sets none of the withdrawal aside", async () => {
    expect(await plan(W, [reserve()], true, null)).toMatchObject({ kind: "planned", coverage: "none", setAside: 0, uncovered: 150_000, reserves: [{ state: "held", withdrawal: 0, own: 150_000 }] });
  });
  it("Codex on 881aa49: another account's reserve that can't be checked doesn't make the withdrawal's unknown", async () => {
    const other = { ...reserve({ available: null, problem: "its cash line was removed" }), accountId: "acc_other", accountName: "Other" };
    expect(await plan(W, [reserve(), other], true, wr())).toMatchObject({ coverage: "full", setAside: 150_000 });
  });
  it("none: no reserve is kept in the accounts the proposal covers", async () => {
    expect(await plan(W, [])).toMatchObject({ kind: "planned", coverage: "none", setAside: 0, uncovered: 150_000 });
  });
  it("unknown: a reserve whose cash can't be valued", async () => {
    expect(await plan(W, [reserve({ available: null, problem: "its cash line was removed" })])).toMatchObject({ kind: "planned", coverage: "unknown", reserves: [{ state: "unchecked" }] });
  });
  it("no withdrawal planned, and an unreviewed answer, are told apart", async () => {
    expect(await plan({ need: "none" }, [reserve()])).toMatchObject({ kind: "none", reserves: [{ state: "held" }] });
    expect(await plan(W, [reserve()], false)).toMatchObject({ kind: "unchecked" });
  });
});

describe("Codex on 993e3a0", () => {
  it("a version approved before C4 isn't reported as changed by the withdrawal reserve it couldn't freeze", async () => {
    // The workspace holds a confirmed $90,000 withdrawal reserve, unchanged since the version was approved.
    const { m, v2 } = await okaforV2();
    expect(v2.inputs.withdrawalReserve).toEqual({ accountId: OKAFOR_ACC, reserve: 90_000, currency: "USD" });
    expect(m.snapshotStatus(withMarker(m, v2, "executive-v1"), store(m) as never, NOW)).toEqual({ kind: "matches" });
    expect(m.snapshotStatus(withMarker(m, v2, null), store(m) as never, NOW)).toEqual({ kind: "matches" });
  });

  it("a version that froze the withdrawal reserve is still compared on it", async () => {
    const { m, v2 } = await okaforV2();
    const b = { ...v2, inputs: { ...v2.inputs, withdrawalReserve: { accountId: OKAFOR_ACC, reserve: 80_000, currency: "USD" as const } } };
    expect(m.snapshotStatus({ ...b, fingerprint: m.snapshotFingerprint(b) }, store(m) as never, NOW).kind).toBe("changed");
  });

  /** Version 2 with an approved value on the total market fund, at its current amount, from `asOf`. */
  const approvedOn = (m: L, v2: ApprovedSnapshot, asOf: string | undefined): ApprovedSnapshot => {
    const s = json(v2);
    const h = s.inputs.holdings.find((x) => x.id === VTI)!;
    h.proposalApprovedValue = { amount: h.nativeMarketValue, currency: h.currency, source: { kind: "statement", ...(asOf ? { asOf } : {}), confidence: "high" } as never, lockedAt: NOW.toISOString(), lockedBy: "Fictional Approver" };
    return { ...s, fingerprint: m.snapshotFingerprint(s) };
  };

  it("risks: the value dates are the dates of the values used, including an approved value's own date", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, approvedOn(m, v2, "2026-12-10"), "issued"), "your-proposal");
    expect(story).toContain("Values are statement and advisor-recorded values dated Nov 30, 2026 to Dec 10, 2026, not live prices; they may have changed since.");
  });

  it("Codex on 402e70b: a value with no recorded source is said as unconfirmed, never as a manual or sponsor-reported valuation", async () => {
    const { m, v2 } = await okaforV2();
    const { EXEC_TOPIC_LINE } = await import("@/engines/pdfDocuments");
    const s = json(v2);
    const h = s.inputs.holdings.find((x) => x.id === VTI)!;
    h.valuationSource = { ...h.valuationSource, kind: "mock" } as never;
    const story = section(html(m, { ...s, fingerprint: m.snapshotFingerprint(s) }, "issued"), "your-proposal");
    expect(story).not.toContain("Some values are manual or sponsor-reported valuations");
    expect(story).toContain(EXEC_TOPIC_LINE.manualValuesUnconfirmed);
    expect(EXEC_TOPIC_LINE.manualValuesUnconfirmed).toBe("Some values have no recorded source, so it isn't confirmed whether they are statement values or estimates; an estimate may not be what a holding would sell for.");
  });

  it("risks: a value used without a recorded date stays undated, never given the holding's statement date", async () => {
    const { m, v2 } = await okaforV2();
    const story = section(html(m, approvedOn(m, v2, undefined), "issued"), "your-proposal");
    expect(story).toContain("Values are statement and advisor-recorded values dated Nov 30, 2026, not live prices; they may have changed since. 1 value has no recorded date.");
  });
});

describe("Codex on c1d105f: a draft document reads the reviewed alternative's inputs", () => {
  it("targets and the withdrawal reserve come from the alternative whose actions are approved, not the active draft", async () => {
    const m = await load();
    okafor(m);
    for (const [c, pct] of Object.entries({ equity: 60, fixed_income: 35, cash: 5 })) store(m).setDraftTarget(c as never, pct);
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 150_000, currency: "USD", timing: "within_1_year" });
    store(m).recordDiscoveryReview();
    store(m).setAccountFunding(OKAFOR_ACC, { cashHoldingId: CASH_ID, reserve: 0, reserveCurrency: "USD" });
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 90_000 })).toMatchObject({ ok: true });
    await decide(m, V1);
    const reviewed = store(m).workingDraft;
    // The advisor opens another alternative with a different target and no reserve confirmed; the approvals stay.
    store(m).duplicateDraft("Fictional alternative B");
    const other = [store(m).workingDraft, ...store(m).alternatives].find((d) => d.id !== reviewed.id && d.name === "Fictional alternative B")!;
    if (store(m).workingDraft.id !== other.id) store(m).setActiveDraft(other.id);
    store(m).setDraftTarget("equity" as never, 80);
    store(m).setDraftTarget("fixed_income" as never, 15);
    expect(store(m).workingDraft.id).toBe(other.id);
    const { documentDraftInputs } = await import("@/engines/approvedSnapshot");
    expect(documentDraftInputs(store(m) as never)).toEqual({ allocationTargets: reviewed.targets, withdrawalReserve: { accountId: OKAFOR_ACC, reserve: 90_000, currency: "USD" }, scopeAccountIds: reviewed.scopeAccountIds });
    // The preview and the final-PDF route both read them through it.
    const fs = await import("node:fs");
    expect(fs.readFileSync("src/app/proposal-pdf/[id]/page.tsx", "utf8")).toMatch(/documentDraftInputs\(/);
    expect(fs.readFileSync("src/app/api/proposals/[id]/generate-pdf/route.ts", "utf8")).toMatch(/documentDraftInputs\(/);
  });
});

// Codex on c11c514 (#193): a workspace draft with no approved allocation strategy (advisor-written actions) took its
// executive figures from every eligible account. The draft's figures come from the reviewed alternative's own scope,
// in the preview and the final-PDF route alike. Fictional second account, outside the proposal's scope.
describe("Codex on c11c514: a draft's executive figures use the reviewed alternative's scope", () => {
  const IRA = "acc_okafor_ira_fictional";
  async function draftWithExcludedAccount() {
    const m = await load();
    okafor(m);
    const { account, holding } = await import("../support/allocationFixture");
    const dated = { valuationDate: "2026-11-30", valuationSource: { kind: "statement", asOf: "2026-11-30", confidence: "high", note: "Fictional statement" }, quoteType: "manual" };
    m.useAtlasStore.setState({
      accounts: [...store(m).accounts, { ...account(IRA, "Fictional Okafor IRA"), funding: { cashHoldingId: "h_ira_cash", reserve: 70_000, reserveCurrency: "USD" } }] as never,
      holdings: [...store(m).holdings, holding("h_ira_growth", "Fictional Large-Cap Growth Fund", "equity", 3_000_000, dated, IRA), holding("h_ira_cash", "Fictional IRA Cash", "cash", 80_000, dated, IRA)] as never,
    });
    expect(m.scopeAccountIds(store(m).accounts, store(m).workingDraft)).toEqual([OKAFOR_ACC]);
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 150_000, currency: "USD", timing: "within_1_year" });
    store(m).recordDiscoveryReview();
    store(m).setAccountFunding(OKAFOR_ACC, { cashHoldingId: CASH_ID, reserve: 0, reserveCurrency: "USD" });
    expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 90_000 })).toMatchObject({ ok: true });
    // An advisor-written action: no allocation strategy is approved.
    const aapl = store(m).holdings.find((h) => h.id === AAPL)!;
    const rec = m.positionEditRecommendation({ holding: aapl as never, kind: "reduce", amount: 100_000, reportingCurrency: "USD", id: "rec_reduce_aapl", now: NOW.toISOString() });
    store(m).addDraftEdit(rec);
    const added = store(m).recommendations.find((r) => r.id === "rec_reduce_aapl")!;
    store(m).upsertRecommendation({ ...added, approvedByAdvisor: true, status: "approved", includeInPdf: true });
    expect(store(m).recommendations.some((r) => r.allocationStrategy)).toBe(false);
    return m;
  }

  it("the draft PDF's liquidity and largest-holding lines leave out an account the proposal excludes", async () => {
    const m = await draftWithExcludedAccount();
    const { chromium } = await import("../support/fakeChromium");
    chromium.reset();
    const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
    const s = store(m);
    const state = {
      client: s.client, advisor: s.advisor, accounts: s.accounts, holdings: s.holdings, recommendations: s.recommendations,
      sections: s.proposal.sections, disclosures: s.disclosures.filter((d) => s.proposal.disclosureIds.includes(d.id)), proposal: s.proposal,
      fxRates: s.fxRates, sourceDocuments: [], fxConfirmation: s.fxConfirmation, workingDraft: s.workingDraft, alternatives: s.alternatives,
      strategies: s.strategies, models: s.models, modelPin: null,
    };
    const res = await POST(new Request("http://localhost/api/proposals/p1/generate-pdf?variant=draft", { method: "POST", body: JSON.stringify({ state, timeZone: "UTC" }) }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const story = section(chromium.html[chromium.html.length - 1], "your-proposal");
    // The allocation table and the direction line are the scope's (the joint account: equity 87.2% now, 84.3% after).
    expect(story).toContain("Equity 87.2% 84.3%");
    expect(story).toContain("Equity moves from 87.2% to 84.3% of the investment scope");
    expect(story).toContain("The largest single holding, Apple Inc., is 25.5% of the investment scope now");
    expect(story).not.toContain("Fictional Large-Cap Growth Fund");
    // C10: the excluded account appears only in the household-context line, as in an approved version.
    const context = "Household context, shown for reference and not included in its figures: Fictional Okafor IRA";
    expect(story).toContain(context);
    expect(story.split(context).join("")).not.toContain("Fictional Okafor IRA");
    expect(story).toMatch(/Okafor Joint Brokerage keeps \$90,000 in cash for it/);
  });

  it("documentDraftInputs gives the reviewed alternative's scope, and the preview passes it to the document", async () => {
    const m = await draftWithExcludedAccount();
    const { documentDraftInputs } = await import("@/engines/approvedSnapshot");
    expect(documentDraftInputs(store(m) as never).scopeAccountIds).toEqual([OKAFOR_ACC]);
    const fs = await import("node:fs");
    expect(fs.readFileSync("src/app/proposal-pdf/[id]/page.tsx", "utf8")).toMatch(/draftScopeAccountIds=\{draftScopeAccountIds\}/);
    expect(fs.readFileSync("src/app/api/proposals/[id]/generate-pdf/route.ts", "utf8")).toMatch(/withdrawalReserve, draftScopeAccountIds(, layout)? \}/);
  });

  // C10 (release corrections, item 1): one investment scope throughout. A draft's supporting pages use the reviewed
  // alternative's scope, as the version approved from it does; the pages that stay household-wide say so.
  async function draftPdf(m: L) {
    const { chromium } = await import("../support/fakeChromium");
    chromium.reset();
    const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
    const s = store(m);
    const state = {
      client: s.client, advisor: s.advisor, accounts: s.accounts, holdings: s.holdings, recommendations: s.recommendations,
      sections: s.proposal.sections, disclosures: s.disclosures.filter((d) => s.proposal.disclosureIds.includes(d.id)), proposal: s.proposal,
      fxRates: s.fxRates, sourceDocuments: [], fxConfirmation: s.fxConfirmation, workingDraft: s.workingDraft, alternatives: s.alternatives,
      strategies: s.strategies, models: s.models, modelPin: null,
    };
    const res = await POST(new Request("http://localhost/api/proposals/p1/generate-pdf?variant=draft", { method: "POST", body: JSON.stringify({ state, timeZone: "UTC" }) }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    return chromium.html[chromium.html.length - 1];
  }
  /** The in-app draft preview: the template with the inputs proposal-pdf/[id]/page.tsx gives it. */
  async function draftPreview(m: L) {
    const s = store(m);
    const holdings = m.normalizeHoldings(s.holdings, s.fxRates, s.client.proposalOutputCurrency);
    const inputs = m.documentDraftInputs({ client: s.client, accounts: s.accounts, holdings, recommendations: s.recommendations, workingDraft: s.workingDraft, alternatives: s.alternatives } as never);
    const d = await import("@/engines/clientDiscovery");
    const c = await import("@/engines/complianceEngine");
    const props = {
      client: s.client, advisor: s.advisor, accounts: s.accounts, holdings, recommendations: s.recommendations, proposal: s.proposal,
      sections: s.proposalSections, disclosures: s.disclosures.filter((x) => s.proposal.disclosureIds.includes(x.id) || x.required),
      fxRates: s.fxRates, fxConfirmation: s.fxConfirmation, strategies: s.strategies, models: s.models, modelPin: null,
      clientBrief: d.presentedClientBrief(s.client), riskAssessment: d.presentedRiskAssessment(s.client),
      accountWording: (await import("@/domain/accountTaxonomy")).ACCOUNT_WORDING, deliveryLayout: (await import("@/domain/deliveryLayout")).DELIVERY_LAYOUT,
      holdingCurrencyLabels: (await import("@/domain/holdingCurrencyLabels")).HOLDING_CURRENCY_LABELS, recordLayout: (await import("@/domain/recordLayout")).RECORD_LAYOUT,
      clientSections: (await import("@/domain/clientSections")).CLIENT_SECTIONS, clientWording: (await import("@/domain/clientWording")).CLIENT_WORDING,
      clientProposal: (await import("@/domain/clientProposal")).CLIENT_PROPOSAL,
      requiredDiscovery: d.requiredDiscoveryCount(s.client, c.discoveryFactsOfNormalized(holdings, s.classifications)),
      allocationTargets: inputs.allocationTargets, withdrawalReserve: inputs.withdrawalReserve, draftScopeAccountIds: inputs.scopeAccountIds,
      classifications: s.classifications, now: NOW.toISOString(), variant: "draft",
    };
    return m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, props as never));
  }
  /** The supporting pages from Current Portfolio to Tax Considerations, without page furniture. */
  const supporting = (markup: string) => {
    const t = textOf(markup);
    const at = t.indexOf("Current Portfolio Okafor Household");
    return t
      .slice(at, t.indexOf("Tax Considerations Okafor Household", at))
      .replace(/\b(DRAFT|SAMPLE)\b/g, "")
      .replace(/Page \d+/g, "")
      .replace(/ · Approved version \d+/g, "")
      .replace(/\s+/g, " ");
  };
  const HOUSEHOLD_PAGES = "Covers every holding in the household, including Fictional Okafor IRA, which is outside the investment scope: household context, not included in this proposal's figures.";

  it("C10: the draft PDF's supporting pages use the reviewed scope and label what is household-wide", async () => {
    const m = await draftWithExcludedAccount();
    const t = textOf(await draftPdf(m));
    expect(t).toContain("Investment scope $3.45M 8 holdings · 1 of 2 accounts");
    expect(t).toContain("Household net worth $6.53M");
    expect(t).not.toContain("Investible Assets");
    expect(t).toContain("By Asset Class (investment scope) Equity 87.2% $3.01M");
    expect(t).toContain("Current portfolio (investment scope) $3.45M");
    expect(t).toContain("Proposed portfolio (investment scope) $3.45M Equity 84.3%");
    expect(t).toContain("Liquidity Profile (investment scope)");
    expect(t).toContain("Covers Okafor Joint Brokerage; figures from the current draft, in USD. Household context, shown for reference and not included in its figures: Fictional Okafor IRA");
    // The four pages that stay household-wide say so, once each.
    expect(count(t, HOUSEHOLD_PAGES)).toBe(4);
  });

  it("C10: the executive cost-basis line counts the investment scope's holdings, not the household's", async () => {
    const m = await draftWithExcludedAccount();
    const story = section(await draftPdf(m), "your-proposal");
    expect(story).toContain("Cost basis is recorded for 0 of the 8 holdings in the investment scope, so the gains or losses on the proposed sales, and any tax on them, aren't estimated.");
    expect(story).not.toContain("0 of 10 holdings");
  });

  it("C10: the draft preview, the draft PDF and the approved client proposal print the same scoped supporting pages", async () => {
    const m = await draftWithExcludedAccount();
    const preview = supporting(await draftPreview(m));
    const pdf = supporting(await draftPdf(m));
    const a = store(m).approveVersion("Fictional approval: excluded-account scenario.");
    if (!a.ok) throw new Error(a.failing.join("; "));
    const issued = html(m, a.snapshot, "issued");
    expect(preview).toContain("Investment scope $3.45M");
    expect(pdf).toBe(preview);
    expect(supporting(issued)).toBe(pdf);
    const story = section(issued, "your-proposal");
    expect(story).toContain("Cost basis is recorded for 0 of the 8 holdings in the investment scope");
    expect(count(textOf(issued), HOUSEHOLD_PAGES)).toBe(4);
  });

  it("C10: the advisor record keeps its scope table and household-wide checks, without the client document's notes", async () => {
    const m = await draftWithExcludedAccount();
    const a = store(m).approveVersion("Fictional approval: excluded-account scenario.");
    if (!a.ok) throw new Error(a.failing.join("; "));
    const r = textOf(html(m, a.snapshot, "advisor_record"));
    expect(r).toContain("Investment scope and household context");
    expect(r).toMatch(/Fictional Okafor IRA \$3\.08M Household context outside the investment scope/);
    expect(r).toContain("Readiness, valuation and exchange-rate checks cover the whole household.");
    expect(r).not.toContain(HOUSEHOLD_PAGES);
  });

  it("C10: a document whose scope is the whole household adds no household note", async () => {
    const { m, v2 } = await okaforV2();
    const t = textOf(html(m, v2, "issued"));
    expect(t).not.toContain("Covers every holding in the household");
  });
});

describe("Codex on 21327c7: the executive tax warnings recognise every kind of sale", () => {
  /** Fictional Okafor draft with one advisor-written action on Apple Inc. (no cost basis recorded), approved and shown. */
  async function draftWith(rec: Record<string, unknown>) {
    const m = await load();
    okafor(m);
    const aapl = store(m).holdings.find((h) => h.id === AAPL)!;
    const base = m.positionEditRecommendation({ holding: aapl as never, kind: "reduce", amount: 100_000, reportingCurrency: "USD", id: "rec_aapl", now: NOW.toISOString() });
    store(m).addDraftEdit({ ...base, ...rec } as never);
    const added = store(m).recommendations.find((r) => r.id === "rec_aapl")!;
    store(m).upsertRecommendation({ ...added, approvedByAdvisor: true, status: "approved", includeInPdf: true });
    const { chromium } = await import("../support/fakeChromium");
    chromium.reset();
    const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
    const s = store(m);
    const state = {
      client: s.client, advisor: s.advisor, accounts: s.accounts, holdings: s.holdings, recommendations: s.recommendations,
      sections: s.proposal.sections, disclosures: s.disclosures.filter((d) => s.proposal.disclosureIds.includes(d.id)), proposal: s.proposal,
      fxRates: s.fxRates, sourceDocuments: [], fxConfirmation: s.fxConfirmation, workingDraft: s.workingDraft, alternatives: s.alternatives,
      strategies: s.strategies, models: s.models, modelPin: null,
    };
    const res = await POST(new Request("http://localhost/api/proposals/p1/generate-pdf?variant=draft", { method: "POST", body: JSON.stringify({ state, timeZone: "UTC" }) }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    return section(chromium.html[chromium.html.length - 1], "your-proposal");
  }
  const CONFIRM = "Before selling, confirm the cost basis of Apple Inc.: the gain or loss on this sale isn't estimated here.";
  const BASIS = /Cost basis is recorded for 0 of the \d+ holdings in the investment scope, so the gains or losses on the proposed sales, and any tax on them, aren't estimated\./;

  for (const [name, rec] of [
    ["raise_cash", { type: "raise_cash", title: "Raise cash from Apple Inc." }],
    ["reduce_concentration", { type: "reduce_concentration", title: "Reduce the Apple Inc. concentration" }],
    ["a negative rebalance", { type: "rebalance", title: "Rebalance Apple Inc.", actionAmount: -100_000 }],
  ] as const) {
    it(`${name} that sells Apple Inc. asks for its cost basis and says the gains aren't estimated`, async () => {
      const story = await draftWith(rec);
      expect(story).toContain(CONFIRM);
      expect(story).toMatch(BASIS);
    });
  }

  it("a positive rebalance buys, so it asks for no cost basis and claims no sale", async () => {
    const story = await draftWith({ type: "rebalance", title: "Rebalance Apple Inc.", actionAmount: 100_000 });
    expect(story).not.toContain("Before selling, confirm the cost basis");
    expect(story).not.toMatch(BASIS);
    expect(story).toContain("This proposal includes no tax analysis.");
  });
});

// C10 (release corrections, item 2): an advisor-written title's own full stop isn't doubled in the Implementation list.
describe("C10: the Implementation list doesn't double an advisor's full stop", () => {
  async function implementation(title: string) {
    const m = await load();
    okafor(m);
    const aapl = store(m).holdings.find((h) => h.id === AAPL)!;
    const base = m.positionEditRecommendation({ holding: aapl as never, kind: "reduce", amount: 100_000, reportingCurrency: "USD", id: "rec_aapl", now: NOW.toISOString() });
    store(m).addDraftEdit({ ...base, title } as never);
    const added = store(m).recommendations.find((r) => r.id === "rec_aapl")!;
    store(m).upsertRecommendation({ ...added, approvedByAdvisor: true, status: "approved", includeInPdf: true });
    const { chromium } = await import("../support/fakeChromium");
    chromium.reset();
    const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
    const s = store(m);
    const state = {
      client: s.client, advisor: s.advisor, accounts: s.accounts, holdings: s.holdings, recommendations: s.recommendations,
      sections: s.proposal.sections, disclosures: s.disclosures.filter((d) => s.proposal.disclosureIds.includes(d.id)), proposal: s.proposal,
      fxRates: s.fxRates, sourceDocuments: [], fxConfirmation: s.fxConfirmation, workingDraft: s.workingDraft, alternatives: s.alternatives,
      strategies: s.strategies, models: s.models, modelPin: null,
    };
    const res = await POST(new Request("http://localhost/api/proposals/p1/generate-pdf?variant=draft", { method: "POST", body: JSON.stringify({ state, timeZone: "UTC" }) }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const markup = chromium.html[chromium.html.length - 1];
    const at = markup.indexOf('data-testid="story-implementation"');
    return textOf(markup.slice(at, markup.indexOf("No trade has been placed", at)));
  }

  it("a title ending with a sentence's full stop prints one full stop", async () => {
    const t = await implementation("Trim the Apple position.");
    expect(t).toContain("1. In Okafor Joint Brokerage: Trim the Apple position.");
    expect(t).not.toContain("..");
  });

  it("a title ending with an abbreviation keeps it and gets no second full stop", async () => {
    const t = await implementation("Reduce Apple Inc.");
    expect(t).toContain("1. In Okafor Joint Brokerage: Reduce Apple Inc.");
    expect(t).not.toContain("..");
  });

  it("a title with no full stop still ends with one", async () => {
    const t = await implementation("Trim the Apple position");
    expect(t).toContain("1. In Okafor Joint Brokerage: Trim the Apple position.");
  });
});
