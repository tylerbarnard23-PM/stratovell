import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { load, store, type M } from "../support/allocationFixture";
import { household } from "../support/okaforTwoAccounts";
import { call, connect, harness, list, propose, shareBody, type Harness } from "../support/connectorHarness";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 3 (3b): after Claude returned a proposal, the server refuses another
// decision until the advisor shares an update, and Stratovell offered "Share the update" only when what Claude would
// receive had changed: in the genuine walkthrough the advisor changed a client fact just to get a new revision. "Ask
// Claude to revise" shares the same facts again as a new update, through the same consent, revision and idempotency
// rules. Real connector handlers on PGlite; fictional Okafor data; the scripted test decision stands in for Claude.

const T0 = new Date("2026-12-27T12:00:00Z");
const S = () => import("@/components/connector/shareStatus");
const base = { known: true, ended: false, unchecked: false, sending: null, pending: null, failure: null, seenRevision: 0 };

function memoryStorage(): Storage {
  const s = new Map<string, string>();
  return {
    get length() {
      return s.size;
    },
    clear: () => s.clear(),
    getItem: (k) => s.get(k) ?? null,
    key: (i) => [...s.keys()][i] ?? null,
    removeItem: (k) => void s.delete(k),
    setItem: (k, v) => void s.set(k, String(v)),
  };
}

let m: M;
let h: Harness;
let owner: string;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = await load();
  household(m);
  h = await harness(T0);
  owner = randomBytes(32).toString("base64url");
});
afterEach(async () => {
  await h.close();
  vi.useRealTimers();
});
const deps = () => ({ fetch: h.fetch, storage: memoryStorage(), session: memoryStorage(), ownerKey: owner });

describe("PR 3: Ask Claude to revise, without changing client facts", () => {
  it("is offered for a returned proposal, saying what happens; not while waiting, nor for a question", async () => {
    const { reviseOffer, shareStatus } = await S();
    const { token } = await connect(h, m, owner);
    const waiting = (await list(h, owner))[0];
    expect(reviseOffer(waiting, shareStatus({ ...base, view: waiting, inputRevision: waiting.engagement.inputRevision }))).toBeNull();
    expect((await propose(h, token)).isError).toBe(false);
    const returned = (await list(h, owner))[0];
    const offer = reviseOffer(returned, shareStatus({ ...base, view: returned, inputRevision: returned.engagement.inputRevision }));
    expect(offer).toEqual({
      next: 2,
      consequence:
        "Shares the same facts again as update 2, so Claude can correct its proposal. Nothing you recorded changes. Claude's proposal for update 1 is then no longer offered from the share; anything you already added from it stays in your proposal.",
    });
    const question = { ...returned, decision: { ...returned.decision!, kind: "question" as const } };
    expect(reviseOffer(question, shareStatus({ ...base, view: question, inputRevision: returned.engagement.inputRevision }))).toBeNull();
  });

  it("shares the unchanged copy as the next revision; Claude's corrected decision is then accepted and the earlier revision refused", async () => {
    const { authorizeShare, submitShare, shareStatus, REVISE_PROMPT } = await S();
    const { grantId, salt, token } = await connect(h, m, owner);
    expect((await propose(h, token)).isError).toBe(false);
    const facts = JSON.stringify({ client: store(m).client, holdings: store(m).holdings, accounts: store(m).accounts, draft: store(m).workingDraft });
    const before = (await list(h, owner))[0];
    const a = authorizeShare(grantId, await shareBody(m, salt), before.revision);
    expect(await submitShare(a, deps())).toMatchObject({ kind: "saved", revision: 2 });
    const after = (await list(h, owner))[0];
    expect(after).toMatchObject({ revision: 2, hasDraft: false });
    expect(after.contentHash).toBe(before.contentHash);
    expect(after.engagement.inputRevision).toBe(before.engagement.inputRevision);
    expect(shareStatus({ ...base, view: after, inputRevision: after.engagement.inputRevision }).state).toBe("saved");
    // The old revision's decision is stale; one for the new revision, read again, is accepted.
    const stale = await call(h, token, "propose_allocation", { outcome: "maintain_current_mix", headline: "x", rationale: "x", share_revision: 1 });
    expect(stale.isError).toBe(true);
    expect((await propose(h, token)).isError).toBe(false);
    expect((await list(h, owner))[0]).toMatchObject({ revision: 2, hasDraft: true });
    expect(JSON.stringify({ client: store(m).client, holdings: store(m).holdings, accounts: store(m).accounts, draft: store(m).workingDraft })).toBe(facts);
    expect(REVISE_PROMPT).toMatch(/same engagement again/);
  });
});

// Found in the PR 3 browser check (awq3.localhost, scripted connector): once Claude's draft is back, Proposal's step is
// "Review proposal" and the share control (where Ask Claude to revise first lived) isn't on the page, so the action the
// advisor needs when the draft misses the targets was unreachable. The review step offers it too, through one shared
// component, and the prompt to paste survives the step change that sharing causes.
describe("Ask Claude to revise is reachable when Claude's draft is back", () => {
  const fs = () => import("node:fs");
  it("the review step renders the revise action beside Review proposal", async () => {
    const src = (await fs()).readFileSync("src/components/copilot/ProposalStart.tsx", "utf8");
    const review = src.slice(src.indexOf('step.key === "review" ? ('), src.indexOf('step.key === "answer" || step.key === "approve"'));
    expect(review).toMatch(/<ReviseShare\b/);
    const share = (await fs()).readFileSync("src/components/connector/ShareStatus.tsx", "utf8");
    expect(share).toMatch(/export function ReviseShare\(/);
    // One panel, used in both places: the share control's returned state renders the same component.
    expect(share.match(/data-testid="share-revise"/g)?.length).toBe(1);
  });
  it("the revise prompt is kept per share across the step change", async () => {
    const s = await S();
    expect(s.revisedPrompt).toBeTypeOf("function");
    s.markRevised("sh_1", 2);
    expect(s.revisedPrompt("sh_1", 2)).toBe(s.REVISE_PROMPT);
    expect(s.revisedPrompt("sh_1", 3)).toBeNull();
    expect(s.revisedPrompt("sh_2", 2)).toBeNull();
  });
});

// Found in the same browser check: after Ask Claude to revise, the share holds no draft for update 2, so Proposal stops
// naming it, and the update-1 draft stayed on the page with "Review proposal" as the next action instead of Continue in
// Claude. A draft shown from a share is withdrawn once that share has moved to a newer update with no draft yet; an
// answered question stays on the page, as answered, exactly as when the share is read directly (shareResultStep).
describe("a draft from a share gives way to a newer update with no draft yet", () => {
  const St = () => import("@/components/connector/shareState");
  const shown = { key: "k1", shareId: "sh_1", revision: 1, question: false };
  it("withdraws the update-1 proposal once the share is at update 2 with no draft", async () => {
    const { supersededOnPage } = await St();
    expect(supersededOnPage(shown, [{ id: "sh_1", revision: 2, hasDraft: false }])).toBe(true);
  });
  it("keeps it while the share is still at its update, or holds a draft (read by its review link), or isn't listed", async () => {
    const { supersededOnPage } = await St();
    expect(supersededOnPage(shown, [{ id: "sh_1", revision: 1, hasDraft: true }])).toBe(false);
    expect(supersededOnPage(shown, [{ id: "sh_1", revision: 2, hasDraft: true }])).toBe(false);
    expect(supersededOnPage(shown, [{ id: "sh_2", revision: 2, hasDraft: false }])).toBe(false);
    expect(supersededOnPage(shown, null)).toBe(false);
  });
  it("keeps an answered question, and leaves this page's own run alone", async () => {
    const { supersededOnPage } = await St();
    expect(supersededOnPage({ ...shown, question: true }, [{ id: "sh_1", revision: 2, hasDraft: false }])).toBe(false);
    expect(supersededOnPage("run", [{ id: "sh_1", revision: 2, hasDraft: false }])).toBe(false);
    expect(supersededOnPage(null, [{ id: "sh_1", revision: 2, hasDraft: false }])).toBe(false);
  });
  it("Proposal applies it while no review link names the share", async () => {
    const src = (await import("node:fs")).readFileSync("src/components/copilot/CopilotWorkspace.tsx", "utf8");
    expect(src).toMatch(/supersededOnPage\(resultFrom\.current, shares\)/);
  });
});

describe("PR 3 (Codex on d00d428): Ask Claude to revise while the review link names the share", () => {
  it("a failed or in-flight revision update is shown beside the returned proposal, with Retry when it failed", async () => {
    const { reviseProgress, shareStatus } = await S();
    const { token } = await connect(h, m, owner);
    expect((await propose(h, token)).isError).toBe(false);
    const returned = (await list(h, owner))[0];
    const at = { ...base, view: returned, inputRevision: returned.engagement.inputRevision };
    expect(reviseProgress(shareStatus(at))).toBeNull();
    const copy = { key: "k" } as never;
    const failed = reviseProgress(shareStatus({ ...at, pending: copy, failure: null }));
    expect(failed).toMatchObject({ state: "failed", retry: true });
    expect(failed!.text).toMatch(/wasn't confirmed\. Retrying is safe/);
    expect(reviseProgress(shareStatus({ ...at, sending: { baseRevision: 1 } as never }))).toMatchObject({ state: "sending", retry: false, text: "Sending update 2" });
  });

  it("re-reads the named share when its listed update or draft changes, and not otherwise", async () => {
    const { namedShareMoved } = await import("@/components/connector/shareState");
    const at = { id: "s", revision: 1, hasDraft: true };
    expect(namedShareMoved(null, at)).toBe(false);
    expect(namedShareMoved(at, at)).toBe(false);
    expect(namedShareMoved(at, { ...at, revision: 2, hasDraft: false })).toBe(true);
    expect(namedShareMoved({ ...at, revision: 2, hasDraft: false }, { ...at, revision: 2, hasDraft: true })).toBe(true);
    expect(namedShareMoved(at, undefined)).toBe(false);
  });
});

describe("PR 3 (Codex on 45fd3f6): a refused revision stays said", () => {
  it("the panel closes, and the prompt asks for the revision, only once the update was saved or is waiting for Retry", async () => {
    const { reviseAfterSend } = await S();
    expect(reviseAfterSend("saved")).toEqual({ close: true, markRevised: true });
    expect(reviseAfterSend("retry")).toEqual({ close: true, markRevised: true });
    // Refused (validation, a stale base answered in another tab), ended, or nothing sent because the copy changed after
    // the tick: the panel stays open with the reason, and nothing claims a revision was shared.
    for (const k of ["refused", "gone", "ended", "not_sent", "busy"] as const) expect(reviseAfterSend(k)).toEqual({ close: false, markRevised: false });
  });
});
