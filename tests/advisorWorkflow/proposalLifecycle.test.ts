import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot } from "@/domain/types";
import { load, snapshotOf, store, type M } from "../support/allocationFixture";
import { addToProposal, decide, household } from "../support/okaforTwoAccounts";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 1: the genuine claude.ai walkthrough (27 Dec) started a new proposal for
// a household with an issued version, and the working proposal kept 11 older unapproved recommendations: Start a new
// proposal set aside only a version's own actions. Claude was then told its groups would be added after them and
// declined to propose again. The next proposal now starts from the recorded holdings by default; reusing earlier drafts
// is an explicit choice. Every recommendation and version is kept. Fictional Okafor data, scripted stand-in for Claude.

const T0 = new Date("2026-12-16T12:00:00Z");
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/shareChecks")), ...(await import("@/engines/proposalScope")), ...(await import("@/components/recommendations/reviewView")), ...(await import("@/engines/tradeGroupIntegrity")), ...(await import("@/components/recommendations/StartNewProposal")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
});
afterEach(() => vi.useRealTimers());

const byId = (id: string) => store(m).recommendations.find((r) => r.id === id)!;
const show = (id: string) => store(m).upsertRecommendation({ ...byId(id), includeInPdf: true });
function preview() {
  const s = store(m);
  const d = m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
  return Object.fromEntries(d.rows.map((r) => [r.assetClass, Math.round((r.proposedPct ?? 0) * 10) / 10]));
}
async function versionOne(): Promise<{ v1: ApprovedSnapshot; ids: string[] }> {
  household(m);
  const r = await decide(m);
  const { legs, strategy, result } = addToProposal(m, r);
  expect(result).toMatchObject({ ok: true });
  show(strategy.id);
  const done = store(m).approveRecommendationsAndVersion("Fictional first version.");
  if (!done.ok) throw new Error(done.reasons.join(" | "));
  return { v1: done.snapshot, ids: [strategy.id, ...legs.map((l) => l.id)] };
}
/** Claude's next decision taken into the proposal and then left unapproved: an abandoned draft. */
async function abandonedDraft(): Promise<string[]> {
  const r = await decide(m);
  const { strategy, legs, result } = addToProposal(m, r);
  expect(result).toMatchObject({ ok: true });
  return [strategy.id, ...legs.map((l) => l.id)];
}
const scopeOverview = () => JSON.parse(m.executeTool(new m.CopilotContext(snapshotOf(m) as never, T0), "get_scope_overview", {}).content);
const frozen = () => JSON.stringify(store(m).snapshots);

describe("PR 1: the next proposal starts from the recorded holdings by default", () => {
  it("takes a version's actions and the unapproved drafts off the working proposal; every record is kept unchanged", async () => {
    const { ids } = await versionOne();
    store(m).startNewProposal();
    const drafts = await abandonedDraft();
    const before = { snapshots: frozen(), drafts: drafts.map((id) => JSON.stringify(byId(id))), holdings: JSON.stringify(store(m).holdings) };
    const out = store(m).startNewProposal();
    expect(out).toEqual({ ok: true, setAside: 0, version: 1, leftOut: drafts.length, kept: 0 });
    expect(store(m).workingDraft.memberIds).toEqual([]);
    expect(drafts.map((id) => JSON.stringify(byId(id)))).toEqual(before.drafts);
    for (const id of ids) expect(byId(id)).toBeDefined();
    expect(frozen()).toBe(before.snapshots);
    expect(JSON.stringify(store(m).holdings)).toBe(before.holdings);
  });

  it("with version 1's actions still in the proposal, sets them aside and leaves the drafts out in one step", async () => {
    const { ids } = await versionOne();
    const drafts = await abandonedDraft();
    expect(store(m).startNewProposal()).toEqual({ ok: true, setAside: ids.length, version: 1, leftOut: drafts.length, kept: 0 });
    expect(store(m).workingDraft.memberIds).toEqual([]);
  });

  it("reusing the earlier drafts is an explicit choice: they stay, version 1's actions are still set aside", async () => {
    const { ids } = await versionOne();
    const drafts = await abandonedDraft();
    expect(store(m).startNewProposal({ reuseDrafts: true })).toEqual({ ok: true, setAside: ids.length, version: 1, leftOut: 0, kept: drafts.length });
    expect([...store(m).workingDraft.memberIds].sort()).toEqual([...drafts].sort());
    for (const id of ids) expect(store(m).workingDraft.memberIds).not.toContain(id);
  });

  it("Claude then reads the recorded holdings, and its next decision previews the targets on its own", async () => {
    await versionOne();
    store(m).startNewProposal();
    await abandonedDraft();
    expect(scopeOverview().proposal_baseline).toMatch(/^Current recorded holdings plus the 7 actions/);
    store(m).startNewProposal();
    expect(scopeOverview().proposal_baseline).toMatch(/^Current recorded holdings; no actions are in this proposal yet/);
    await abandonedDraft();
    expect(preview()).toEqual({ equity: 59.8, fixed_income: 35.4, cash: 4.8 });
  });

  it("is refused when the working proposal is already empty, and changes nothing", async () => {
    await versionOne();
    store(m).startNewProposal();
    const before = JSON.stringify(store(m).recommendations);
    expect(store(m).startNewProposal()).toMatchObject({ ok: false });
    expect(JSON.stringify(store(m).recommendations)).toBe(before);
  });

  it("an approved action no version froze is unapproved when it leaves the proposal, so readiness never counts it outside", async () => {
    await versionOne();
    store(m).startNewProposal();
    const drafts = await abandonedDraft();
    store(m).upsertRecommendation({ ...byId(drafts[0]), approvedByAdvisor: true });
    store(m).startNewProposal();
    expect(byId(drafts[0]).approvedByAdvisor).toBe(false);
    expect(m.approvedOutsideProposals(store(m).recommendations, [store(m).workingDraft, ...store(m).alternatives], store(m).snapshots)).toEqual([]);
  });
});

describe("PR 1 (Codex on 0dad69d): the confirmation never offers a choice that changes nothing", () => {
  it("with only earlier drafts in the proposal, keeping them is Cancel, not a checkbox that makes Prepare a no-op", async () => {
    await versionOne();
    expect(store(m).startNewProposal()).toMatchObject({ ok: true });
    const drafts = await abandonedDraft();
    const plan = m.newProposalPlan(store(m), "");
    expect(plan).toMatchObject({ ok: true, setAside: 0, leftOut: drafts.length });
    // Keeping them would change nothing: the plan refuses it.
    expect(m.newProposalPlan(store(m), "", { reuseDrafts: true }).ok).toBe(false);
    const offer = { count: 0, version: 1, drafts: drafts.length };
    expect(m.keepDraftsChoice(offer)).toEqual({ checkbox: false, cancelLabel: "Keep working on them" });
    expect(m.newProposalConsequence(offer)).toMatch(/Moves the \d+ recommendations from earlier work out of the proposal/);
  });
  it("with version 1's actions still in the proposal, keeping the drafts is a real choice and Cancel stays Cancel", () => {
    expect(m.keepDraftsChoice({ count: 3, version: 1, drafts: 7 })).toEqual({ checkbox: true, cancelLabel: "Cancel" });
    expect(m.keepDraftsChoice({ count: 3, version: 1, drafts: 0 })).toEqual({ checkbox: false, cancelLabel: "Cancel" });
  });
});

describe("PR 1: earlier drafts are kept apart from the current proposal", () => {
  it("drafts left out are listed as earlier drafts, not in the working list", async () => {
    await versionOne();
    store(m).startNewProposal();
    const drafts = await abandonedDraft();
    store(m).startNewProposal();
    const s = store(m);
    const earlier = m.earlierDrafts(s.recommendations, [s.workingDraft, ...s.alternatives], s.snapshots);
    expect(earlier.map((r) => r.id).sort()).toEqual([...drafts].sort());
  });

  it("they can be taken back into the current proposal, whole", async () => {
    await versionOne();
    store(m).startNewProposal();
    const drafts = await abandonedDraft();
    store(m).startNewProposal();
    expect(store(m).reuseEarlierDrafts(drafts)).toEqual({ ok: true, added: drafts.length });
    expect([...store(m).workingDraft.memberIds].sort()).toEqual([...drafts].sort());
  });

  it("a trade group is never split: reusing one leg brings its whole group", async () => {
    await versionOne();
    store(m).startNewProposal();
    const drafts = await abandonedDraft();
    store(m).startNewProposal();
    const groups = [...m.tradeGroupMembers(store(m).recommendations).entries()].filter(([, recs]) => recs.length > 1 && recs.every((r) => drafts.includes(r.id)));
    const [groupId, members] = groups[0];
    const strategy = store(m).recommendations.find((r) => r.allocationStrategy?.groupIds.includes(groupId))!;
    const out = store(m).reuseEarlierDrafts([members[0].id]);
    // The whole group, and the strategy that explains it; the decision's other group stays out.
    expect(out).toEqual({ ok: true, added: members.length + 1 });
    for (const r of [...members, strategy]) expect(store(m).workingDraft.memberIds).toContain(r.id);
    expect(store(m).workingDraft.memberIds.length).toBe(members.length + 1);
  });
});

describe("PR 1: the review screen opens on the current proposal", () => {
  it("defaults to the current proposal once a version exists, even when it is empty", () => {
    expect(m.initialReviewView({ asked: null, focusOutside: false, inProposal: 0, hasVersion: true })).toBe("draft");
    expect(m.initialReviewView({ asked: null, focusOutside: false, inProposal: 3, hasVersion: false })).toBe("draft");
    // A new workspace with nothing in its proposal and no version yet still opens on everything it holds.
    expect(m.initialReviewView({ asked: null, focusOutside: false, inProposal: 0, hasVersion: false })).toBe("all");
  });
  it("an explicit view or a focused record outside the proposal still decides", () => {
    expect(m.initialReviewView({ asked: "all", focusOutside: false, inProposal: 3, hasVersion: true })).toBe("all");
    expect(m.initialReviewView({ asked: "draft", focusOutside: true, inProposal: 3, hasVersion: true })).toBe("all");
  });
});

describe("PR 1: the share names earlier work in the proposal", () => {
  it("after a version, an unapproved earlier draft in the proposal offers to start from the recorded holdings", async () => {
    await versionOne();
    store(m).startNewProposal();
    await abandonedDraft();
    const item = m.shareChecks(store(m) as never, { now: T0 }).find((c) => c.id === "new_proposal");
    expect(item).toMatchObject({ level: "optional", fix: { kind: "new_proposal" } });
    expect(item!.title).toMatch(/7 recommendations/);
    expect(item!.detail).toMatch(/added after them/);
    store(m).startNewProposal();
    expect(m.shareChecks(store(m) as never, { now: T0 }).find((c) => c.id === "new_proposal")).toBeUndefined();
  });
});

describe("PR 1: after starting a new proposal, status and the next step describe a new proposal (browser check, 27 Dec)", () => {
  // Found on the PR 1 build: the status read "Changed since approval: the facts changed after you approved" and the
  // next step "Approve a recommendation", although nothing changed and the new proposal held nothing yet.
  async function freshProposal() {
    await versionOne();
    store(m).startNewProposal();
    await abandonedDraft();
    store(m).startNewProposal();
    expect(store(m).workingDraft.memberIds).toEqual([]);
  }
  it("the clients home names preparing the recommendations, not approving one or reviewing changed facts", async () => {
    await freshProposal();
    const { summarizeEngagement } = await import("@/engines/engagementSummary");
    const { STORE_VERSION } = await import("@/store/blankWorkspace");
    const e = { id: "eng_aaaaaaaaaaaaaaa1", key: "stratovell-engagement:eng_aaaaaaaaaaaaaaa1", clientId: "cli_x", label: null, createdAt: "2026-12-10T09:00:00.000Z", archivedAt: null, deletedAt: null };
    const row = summarizeEngagement(e, JSON.stringify({ state: store(m), version: STORE_VERSION }), { now: T0 });
    expect(row.next?.label).toBe("Prepare the recommendations with Claude, or write your own");
  });
  it("status: a proposal that holds none of the latest version's actions is not a change to that version", async () => {
    await freshProposal();
    const { proposalFactsOf, proposalStatus, proposalStatusLine } = await import("@/engines/proposalStatus");
    const { latestVersionFacts } = await import("@/engines/deliverState");
    const s = store(m);
    const latest = latestVersionFacts(s.snapshots, s.pdfHistory, () => false);
    const f = proposalFactsOf({ share: null, inputRevision: "", waitingCopy: false, recommendations: s.recommendations, memberIds: s.workingDraft.memberIds, returnedIds: null, approvedNeedsReview: false, latest });
    expect(proposalStatus(f)).toBe("Not started");
    expect(proposalStatusLine(proposalStatus(f), f)).toMatch(/Version 1 stays exactly as approved/);
    // With one of version 1's actions back in the proposal, a difference is a change to version 1 again.
    const v1Id = s.snapshots[0].inputs.recommendations[0].id;
    const back = proposalFactsOf({ share: null, inputRevision: "", waitingCopy: false, recommendations: s.recommendations, memberIds: [v1Id], returnedIds: null, approvedNeedsReview: false, latest });
    expect(proposalStatus(back)).toBe("Changed since approval");
  });
});

describe("PR 1 (Codex on 78b5b6e): a keep-drafts choice never outlives the checkbox that offered it", () => {
  it("a choice made earlier is ignored once the checkbox is no longer offered", () => {
    // After a successful preparation only earlier drafts remain, so the checkbox is hidden; the earlier tick must not
    // still be sent as reuseDrafts, which the plan refuses and the advisor could not clear.
    expect(m.keepDraftsFor({ count: 0, version: 1, drafts: 4 }, true)).toBe(false);
    expect(m.keepDraftsFor({ count: 3, version: 1, drafts: 4 }, true)).toBe(true);
    expect(m.keepDraftsFor({ count: 3, version: 1, drafts: 4 }, false)).toBe(false);
    expect(m.keepDraftsFor({ count: 3, version: 1, drafts: 0 }, true)).toBe(false);
  });
  it("the dialog sends and describes only the offered choice, and each opening starts unticked", async () => {
    const src = (await import("node:fs")).readFileSync("src/components/recommendations/StartNewProposal.tsx", "utf8");
    expect(src).toMatch(/const keep = keepDraftsFor\(offer, keepDrafts\)/);
    expect(src).toMatch(/reuseDrafts=\{keep\}/);
    expect(src).toMatch(/newProposalConsequence\(offer, keep\)/);
    expect(src).toMatch(/setKeepDrafts\(false\);\s*setOpen\(true\)/);
  });
});

describe("Codex on d03bdc3: the dialog's keyboard loop", () => {
  it("every control the dialog can render, the keep-drafts checkbox included, is in its Tab loop", async () => {
    const { DIALOG_FOCUSABLE } = await import("@/components/recommendations/ApproveVersion");
    const kinds = DIALOG_FOCUSABLE.split(",").map((s) => s.trim().split(/[:[]/)[0]);
    // The dialogs render buttons, a free-text reason, links and the keep-drafts checkbox.
    for (const tag of ["button", "textarea", "a", "input", "select"]) expect(kinds).toContain(tag);
    expect(DIALOG_FOCUSABLE).toContain("input:not([disabled])");
  });
});
