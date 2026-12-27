import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { BONDS, EQUITY, NOW, inputs, legsOf, load, portfolio, runScripted, scripted, store, textOf, type M, type Prepared } from "../support/allocationFixture";

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 4: the advisor's review. A group's standalone effect (recorded holdings
// plus this group only) is told apart from its effect within the proposal (the proposal with and without it); counts
// say strategies and trades, not "recommendations" for both. Fictional data; a scripted stand-in for Claude.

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

beforeEach(() => {
  vi.resetModules();
  (globalThis as { window: { localStorage: Storage } }).window.localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const READ = { tools: [{ name: "get_portfolio_overview", input: {} }, { name: "get_scope_overview", input: {} }, { name: "get_client_evidence", input: {} }] };
const base = {
  outcome: "propose_changes",
  headline: "Hold the planned withdrawal in cash",
  rationale: "The client plans a withdrawal within a year, so part of each fund moves to cash in the same account.",
  client_basis: [{ ref: "client.liquidity", supports: "The withdrawal falls within a year, so it is held as cash." }],
  proposed_weights: [
    { asset_class: "equity", pct: 60 },
    { asset_class: "fixed_income", pct: 20 },
    { asset_class: "cash", pct: 20 },
  ],
  alternative: { summary: "Keep today's mix and sell when the withdrawal is due." },
  uncertainties: ["Whether the withdrawal date will move."],
};
const group = (title: string, legs: object[]) => ({
  title,
  rationale: "Reduce one fund and keep the proceeds as cash.",
  legs,
  evidence: ["client.liquidity"],
  objective: "client.objectives",
  assumptions: ["The recorded values are current."],
  judgement: "Holding the withdrawal in cash is a judgement about timing.",
  trade_offs: "Less growth for money ready when it is needed.",
});
// Recorded holdings 350k equity, 125k bonds, 25k cash (500k): cash 5%.
const BOND_GROUP = group("Trim the bond fund into cash", [{ holding_id: BONDS, change: "reduce", amount: 25_000 }]);
const EQUITY_GROUP = group("Trim the equity fund into cash", [{ holding_id: EQUITY, change: "reduce", amount: 50_000 }]);

async function decided(groups: object[]) {
  const m = await load();
  portfolio(m, "cash_and_caution");
  const client = scripted(m, [() => READ, () => ({ tools: [{ name: "propose_allocation", input: { ...base, groups } }] }), (prev) => ({ text: `Decision returned. ${JSON.stringify(prev).slice(-400)}` })]);
  const r = await runScripted(m, client);
  expect(r.allocation?.groups.length, JSON.stringify(r.allocation ?? r.answer)).toBe(groups.length);
  return { m, r };
}
/** Both groups (and the strategy) added to the working proposal, as "Add to proposal" leaves them. */
function addAll(m: M, r: Prepared) {
  const s = store(m);
  m.useAtlasStore.setState({ recommendations: [...s.recommendations, ...r.drafts], workingDraft: { ...s.workingDraft, memberIds: [...s.workingDraft.memberIds, ...r.drafts.map((d) => d.id)] } });
}
const cashRow = (rows: { assetClass: string; beforePct: number; afterPct: number }[]) => rows.find((x) => x.assetClass === "cash")!;

describe("PR 4: a group's standalone effect is told apart from its effect within the proposal", () => {
  it("with another group in the proposal, 'alone' starts from the recorded holdings and 'in this proposal' from the proposal without it", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    addAll(m, r);
    const { groupPaper } = await import("@/engines/groupPaper");
    const paper = groupPaper(inputs(m) as never, legsOf(r, 0), { classifications: [] });
    // Standalone: 25k -> 50k cash of 500k.
    expect(cashRow(paper.alone)).toMatchObject({ beforePct: 5, afterPct: 10 });
    // Within the proposal: the equity group is applied on both sides (75k -> 100k).
    expect(cashRow(paper.mix)).toMatchObject({ beforePct: 15, afterPct: 20 });
    expect(paper.othersInProposal).toBe(true);
  });
  it("with no other group in the proposal the two are the same and only the standalone row is shown", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    const { groupPaper } = await import("@/engines/groupPaper");
    const paper = groupPaper(inputs(m) as never, legsOf(r, 0), { classifications: [] });
    expect(cashRow(paper.alone)).toMatchObject({ beforePct: 5, afterPct: 10 });
    expect(paper.othersInProposal).toBe(false);
    const { WorkingPaper } = await import("@/components/recommendations/WorkingPaper");
    const html = m.renderToStaticMarkup(React.createElement(WorkingPaper, { paper, money: (n: number | null) => String(n), tradeOff: null, open: null, judgment: "" }));
    expect(textOf(html)).toMatch(/This group alone \(from the recorded holdings\)/);
    expect(textOf(html)).not.toMatch(/In this proposal/);
  });
  it("the working paper labels both rows when other groups are in the proposal", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    addAll(m, r);
    const { groupPaper } = await import("@/engines/groupPaper");
    const paper = groupPaper(inputs(m) as never, legsOf(r, 0), { classifications: [] });
    const { WorkingPaper } = await import("@/components/recommendations/WorkingPaper");
    const text = textOf(m.renderToStaticMarkup(React.createElement(WorkingPaper, { paper, money: (n: number | null) => String(n), tradeOff: null, open: null, judgment: "" })));
    expect(text).toMatch(/This group alone \(from the recorded holdings\).*?Cash & Equivalents 5\.0% → 10\.0%/);
    expect(text).toMatch(/In this proposal \(with the other groups\).*?Cash & Equivalents 15\.0% → 20\.0%/);
  });
});

describe("PR 4: counts say strategies and trades", () => {
  it("an allocation strategy is not counted as a trade, and groups are named with their trades", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    const { proposalCounts, countsText } = await import("@/engines/recommendationGroups");
    const c = proposalCounts(r.drafts);
    expect(c).toEqual({ strategies: 1, groups: 2, trades: 2, other: 0, keeps: 0 });
    expect(countsText(c)).toBe("1 allocation strategy and 2 trades in 2 groups");
    expect(countsText(proposalCounts([]))).toBe("nothing");
    void m;
  });
});

describe("PR 4: the review screen's approved count names strategies and trades", () => {
  it("approving the strategy and both groups reads as one strategy and two trades, not three recommendations", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    const { approvedNowText } = await import("@/engines/recommendationGroups");
    const approved = r.drafts.map((d) => ({ ...d, approvedByAdvisor: true }));
    expect(approvedNowText(approved)).toBe("Approved now: 1 allocation strategy and 2 trades in 2 groups.");
    expect(approvedNowText(r.drafts)).toBe("Approved now: nothing yet.");
    void m;
  });
  it("the review screen uses it, and its listing counts say strategies and trades", async () => {
    const src = (await import("node:fs")).readFileSync("src/app/recommendations/page.tsx", "utf8");
    expect(src).toMatch(/approvedNowText\(recs\)/);
    expect(src).not.toMatch(/Approved now: \$\{changes\} recommendation/);
    expect(src).toMatch(/countsText\(proposalCounts\(recs\)\)/);
  });
});

describe("PR 4: the proposal's next action and approve step count strategies and trades", () => {
  it("with the strategy and two groups waiting, the next action says what is waiting, not three recommendations", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    addAll(m, r);
    const { proposalFactsOf } = await import("@/engines/proposalStatus");
    const s = store(m);
    const f = proposalFactsOf({ recommendations: s.recommendations, memberIds: s.workingDraft.memberIds, share: null, inputRevision: "r", waitingCopy: false, approvedNeedsReview: false, latest: null } as never);
    expect(f.pending).toBe(3);
    expect(f.pendingText).toBe("1 allocation strategy and 2 trades in 2 groups");
    expect(f.approvedText).toBe("nothing");
    const { nextAction } = await import("@/engines/nextAction");
    const ready = { byStage: { client: [], portfolio: [], proposal: [], deliver: [] } } as never;
    expect(nextAction({ holdings: 3, view: ready, latest: null, proposal: f }).label).toBe("Approve 1 allocation strategy and 2 trades in 2 groups");
  });
});

describe("PR 4: the approve step and Deliver name what each count holds", () => {
  it("both read the facts' wording, not 'N recommendations'", async () => {
    const fs = await import("node:fs");
    const stage = fs.readFileSync("src/components/proposal/ProposalStage.tsx", "utf8");
    expect(stage).toMatch(/data-testid="approved-kinds"[^>]*>\{proposal\.approvedText/);
    expect(stage).toMatch(/data-testid="pending-kinds"[^>]*>\{proposal\.pendingText/);
    const deliver = fs.readFileSync("src/app/review/page.tsx", "utf8");
    expect(deliver).toMatch(/proposal\.pendingText \?\?/);
    expect(deliver).not.toMatch(/\{proposal\.pending\} \{proposal\.pending === 1 \? "recommendation waits"/);
  });
});

describe("PR 4: the proposal outlined by strategy and account", () => {
  it("groups each strategy's trade groups under the accounts they trade in, numbered as their cards are", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    addAll(m, r);
    const { tradeGroups, proposalOutline } = await import("@/engines/recommendationGroups");
    const s = store(m);
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    const outline = proposalOutline(groups);
    expect(outline).toHaveLength(1);
    expect(outline[0].strategyId).toBe(r.drafts.find((d) => d.allocationStrategy)!.id);
    expect(outline[0].accounts).toEqual([{ account: groups[0].accounts[0], groups: [{ groupId: groups[0].groupId, index: 1, title: groups[0].title, trades: 1 }, { groupId: groups[1].groupId, index: 2, title: groups[1].title, trades: 1 }] }]);
  });
});

describe("PR 4: restrictions, tax facts and concentration in one place", () => {
  it("collects each group's restriction checks, unrecorded tax facts and largest-holding changes, by group number", async () => {
    const { m, r } = await decided([BOND_GROUP, EQUITY_GROUP]);
    addAll(m, r);
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { groupPaper } = await import("@/engines/groupPaper");
    const { reviewChecks } = await import("@/engines/reviewChecks");
    const s = store(m);
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    const papers = new Map(groups.map((g) => [g.groupId, groupPaper(inputs(m) as never, g.legs, { classifications: [] })] as const));
    const c = reviewChecks(groups, papers);
    const taxFacts = [...papers.values()].reduce((n, p) => n + p.legs.reduce((k, l) => k + l.tax.length, 0), 0);
    expect(c.tax.reduce((n, t) => n + t.facts.length, 0)).toBe(taxFacts);
    expect(c.tax.every((t) => t.index >= 1 && t.index <= 2)).toBe(true);
    expect(c.restrictions).toEqual([]);
    for (const x of c.concentration) expect(x.before?.name !== x.after?.name || x.before?.pct !== x.after?.pct).toBe(true);
    expect(c.problems).toEqual([]);
  });
  it("a group without a paper is reported, never skipped silently", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    addAll(m, r);
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { reviewChecks } = await import("@/engines/reviewChecks");
    const s = store(m);
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    const c = reviewChecks(groups, new Map([[groups[0].groupId, null]]));
    expect(c.problems).toEqual([{ groupId: groups[0].groupId, index: 1, text: "Stratovell couldn't calculate this group's effect." }]);
  });
});

describe("PR 4 (Codex on 759a260): the tax all-clear covers every sale in the proposal", () => {
  it("an advisor's standalone sale with unrecorded tax facts is listed, and the proposal-wide all-clear isn't given", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    addAll(m, r);
    const leg = r.drafts.find((d) => d.allocationLeg && (d.type === "sell" || d.type === "reduce"))!;
    const { allocationLeg: _leg, ...rest } = leg;
    const solo = { ...rest, id: "advisor-solo-sale", title: "Advisor's own sale" };
    const s0 = store(m);
    m.useAtlasStore.setState({ recommendations: [...s0.recommendations, solo], workingDraft: { ...s0.workingDraft, memberIds: [...s0.workingDraft.memberIds, solo.id] } });
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { groupPaper } = await import("@/engines/groupPaper");
    const { reviewChecks, standaloneSales, taxSummary } = await import("@/engines/reviewChecks");
    const { actionTaxFacts } = await import("@/engines/actionTaxFacts");
    const { previewRecommendation } = await import("@/engines/recommendationPreview");
    const s = store(m);
    const inp = inputs(m) as never as { holdings: never[]; accounts: never[]; fx: never };
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    expect(groups.some((g) => g.legs.some((l) => l.id === solo.id))).toBe(false);
    const papers = new Map(groups.map((g) => [g.groupId, groupPaper(inputs(m) as never, g.legs, { classifications: [] })] as const));
    const factsOf = (rec: (typeof s.recommendations)[number]) =>
      actionTaxFacts(rec, { holdings: inp.holdings, accounts: inp.accounts, preview: previewRecommendation({ rec, holdings: inp.holdings, recommendations: s.recommendations, accounts: inp.accounts, fx: inp.fx, sourceDocuments: [] }) });
    const others = standaloneSales(s.recommendations, groups, factsOf);
    expect(others.map((o) => o.id)).toEqual([solo.id]);
    expect(others[0].facts.length).toBeGreaterThan(0);
    const c = reviewChecks(groups, papers, others);
    expect(c.standaloneTax).toEqual(others);
    expect(taxSummary(c)).toBeNull();
    // With nothing unrecorded anywhere, the all-clear names every sale.
    expect(taxSummary({ ...c, tax: [], standaloneTax: [] })).toBe("none for the sales in this proposal.");
  });
});

describe("PR 4 (Codex on 16ed6ab): the restriction all-clear covers every purchase in the proposal", () => {
  it("an advisor's standalone purchase of a restricted holding is listed, and the proposal-wide all-clear isn't given", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    addAll(m, r);
    const s0 = store(m);
    const target = s0.holdings.find((h) => h.assetName && !r.drafts.some((d) => d.relatedHoldingId === h.id && (d.type === "buy" || d.type === "increase")))!;
    const solo = { ...r.drafts.find((d) => d.allocationLeg)!, allocationLeg: undefined, id: "advisor-solo-buy", title: "Advisor's own purchase", type: "increase" as const, relatedHoldingId: target.id };
    m.useAtlasStore.setState({ recommendations: [...s0.recommendations, solo], workingDraft: { ...s0.workingDraft, memberIds: [...s0.workingDraft.memberIds, solo.id] } });
    m.useAtlasStore.getState().setDiscoveryAnswer("restrictedInvestments", { securities: [target.assetName], categories: [] } as never);
    m.useAtlasStore.getState().reviewDiscoveryAnswers(["restrictedInvestments"]);
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { groupPaper } = await import("@/engines/groupPaper");
    const { reviewChecks, standaloneRestrictions, restrictionSummary } = await import("@/engines/reviewChecks");
    const s = store(m);
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    expect(groups.some((g) => g.legs.some((l) => l.id === solo.id))).toBe(false);
    const papers = new Map(groups.map((g) => [g.groupId, groupPaper(inputs(m) as never, g.legs, { classifications: [] })] as const));
    const others = standaloneRestrictions(s.recommendations, groups, { client: s.client, holdings: s.holdings, classifications: [] });
    expect(others).toEqual([{ id: solo.id, title: solo.title, kind: "blocked", text: expect.stringMatching(/restricted investment for this client/) }]);
    const c = reviewChecks(groups, papers, [], others);
    expect(c.standaloneRestrictions).toEqual(others);
    expect(restrictionSummary(c)).toBeNull();
    expect(restrictionSummary({ ...c, restrictions: [], standaloneRestrictions: [] })).toBe("no purchase conflicts with the client's restrictions.");
  });
});

describe("PR 4 (Codex on cf8c427): a standalone card's restriction check follows its evaluated direction", () => {
  it("a signed rebalance that buys a restricted holding is listed, judged from the card's preview, not its type label", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    addAll(m, r);
    const s0 = store(m);
    const target = s0.holdings.find((h) => h.assetName && !r.drafts.some((d) => d.relatedHoldingId === h.id && (d.type === "buy" || d.type === "increase")))!;
    const solo = { ...r.drafts.find((d) => d.allocationLeg)!, allocationLeg: undefined, id: "advisor-solo-rebalance", title: "Advisor's own rebalance", type: "rebalance" as const, relatedHoldingId: target.id, actionAmount: 25_000, actionAmountUnit: "amount" as const, proposedValue: undefined };
    m.useAtlasStore.setState({ recommendations: [...s0.recommendations, solo], workingDraft: { ...s0.workingDraft, memberIds: [...s0.workingDraft.memberIds, solo.id] } });
    m.useAtlasStore.getState().setDiscoveryAnswer("restrictedInvestments", { securities: [target.assetName], categories: [] } as never);
    m.useAtlasStore.getState().reviewDiscoveryAnswers(["restrictedInvestments"]);
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { standaloneRestrictions } = await import("@/engines/reviewChecks");
    const { previewRecommendation } = await import("@/engines/recommendationPreview");
    const s = store(m);
    const inp = inputs(m) as never as { holdings: never[]; accounts: never[]; fx: never };
    const previewOf = (rec: (typeof s.recommendations)[number]) => previewRecommendation({ rec, holdings: inp.holdings, recommendations: s.recommendations, accounts: inp.accounts, fx: inp.fx, sourceDocuments: [] });
    const rec = s.recommendations.find((x) => x.id === solo.id)!;
    expect(previewOf(rec).standalone?.position?.change ?? 0).toBeGreaterThan(0);
    const groups = tradeGroups(s.recommendations, { holdings: s.holdings, accounts: s.accounts });
    const others = standaloneRestrictions(s.recommendations, groups, { client: s.client, holdings: s.holdings, classifications: [] }, previewOf);
    expect(others).toEqual([{ id: solo.id, title: solo.title, kind: "blocked", text: expect.stringMatching(/restricted investment for this client/) }]);
    // The same card selling instead (a negative rebalance) is not a purchase.
    const sell = { ...rec, actionAmount: -25_000 };
    m.useAtlasStore.setState({ recommendations: s.recommendations.map((x) => (x.id === solo.id ? sell : x)) });
    const s2 = store(m);
    const previewOf2 = (q: (typeof s2.recommendations)[number]) => previewRecommendation({ rec: q, holdings: inp.holdings, recommendations: s2.recommendations, accounts: inp.accounts, fx: inp.fx, sourceDocuments: [] });
    expect(standaloneRestrictions(s2.recommendations, groups, { client: s2.client, holdings: s2.holdings, classifications: [] }, previewOf2)).toEqual([]);
  });
});

describe("PR 4 (Codex on 0f0152d): a rejected standalone card leaves the review checks", () => {
  it("rejecting the advisor's own restricted purchase removes it from Before you approve, though the card stays shown", async () => {
    const { m, r } = await decided([BOND_GROUP]);
    addAll(m, r);
    const s0 = store(m);
    const target = s0.holdings.find((h) => h.assetName && !r.drafts.some((d) => d.relatedHoldingId === h.id && (d.type === "buy" || d.type === "increase")))!;
    const solo = { ...r.drafts.find((d) => d.allocationLeg)!, allocationLeg: undefined, id: "advisor-solo-rejected", title: "Advisor's own purchase", type: "increase" as const, relatedHoldingId: target.id };
    m.useAtlasStore.setState({ recommendations: [...s0.recommendations, solo], workingDraft: { ...s0.workingDraft, memberIds: [...s0.workingDraft.memberIds, solo.id] } });
    m.useAtlasStore.getState().setDiscoveryAnswer("restrictedInvestments", { securities: [target.assetName], categories: [] } as never);
    m.useAtlasStore.getState().reviewDiscoveryAnswers(["restrictedInvestments"]);
    const { tradeGroups } = await import("@/engines/recommendationGroups");
    const { standaloneRestrictions, standaloneSales } = await import("@/engines/reviewChecks");
    const ws = () => ({ client: store(m).client, holdings: store(m).holdings, classifications: [] });
    const groups = tradeGroups(store(m).recommendations, { holdings: store(m).holdings, accounts: store(m).accounts });
    expect(standaloneRestrictions(store(m).recommendations, groups, ws()).map((x) => x.id)).toEqual([solo.id]);
    m.useAtlasStore.getState().rejectRecommendation(solo.id, "Not for this client");
    // The page keeps a card rejected here in view (to reopen it), so the checks receive it: they must skip it.
    const shown = store(m).recommendations;
    expect(shown.find((x) => x.id === solo.id)?.status).toBe("excluded");
    expect(standaloneRestrictions(shown, groups, ws())).toEqual([]);
    expect(standaloneSales(shown, groups, () => [{ kind: "cost_basis" } as never])).toEqual([]);
  });
});
