import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { Recommendation } from "@/domain/types";
import { BONDS, EQUITY, load, portfolio, store, type M } from "../support/allocationFixture";
import { proposalStatusLine, type ProposalFacts } from "@/engines/proposalStatus";
import { nextAction } from "@/engines/nextAction";

// ACCEPTANCE_CORRECTIONS.md finding 2: Before you approve reports the largest holding for the whole draft, including a
// draft of the advisor's own standalone recommendations with no trade group, and names a holding that becomes the
// largest. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

// ACCEPTANCE_CORRECTIONS.md finding 10: a draft the shared evaluator can't carry out as entered is not "waiting for
// your approval". The status line and the next action now tell the two apart, from the same desk evaluation. No gate
// changes. Fictional data only.
let m: M & { Stage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  m = { ...(await load()), Stage: (await import("@/components/proposal/ProposalStage")).default };
});
afterEach(() => vi.useRealTimers());

const T = "2026-12-22T12:00:00Z";
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ type: "reduce", rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, ...over }) as Recommendation;
const facts = (over: Partial<ProposalFacts>): ProposalFacts =>
  ({ shared: false, shareFailed: false, unsharedChanges: false, questionOpen: false, draftReturned: false, pending: 0, approved: 0, approvedHidden: 0, retrieved: false, approvedStale: false, latest: null, ...over }) as ProposalFacts;

describe("finding 10: infeasible apart from awaiting approval", () => {
  it("the status line counts what waits and what can't be carried out, with the evaluator's reason", () => {
    const some = proposalStatusLine("Awaiting advisor approval", facts({ pending: 3, infeasible: { count: 1, reasons: ["Trim the bond fund needs an explicit amount (100% for a full exit)."] } }));
    expect(some).toContain("2 recommendations wait for your approval.");
    expect(some).toContain("1 can't be carried out as entered: Trim the bond fund needs an explicit amount (100% for a full exit). Correct it before approving.");
    const all = proposalStatusLine("Awaiting advisor approval", facts({ pending: 1, infeasible: { count: 1, reasons: ["x."] } }));
    expect(all).not.toMatch(/wait(s)? for your approval/);
    expect(all).toContain("1 recommendation can't be carried out as entered: x. Correct it before approving.");
    expect(proposalStatusLine("Awaiting advisor approval", facts({ pending: 2 }))).toBe("2 recommendations wait for your approval.");
  });

  it("when nothing waiting can be carried out, the next action is to correct it, not to approve it", () => {
    const view = { byStage: { client: [], portfolio: [], proposal: [], deliver: [] } } as unknown as Parameters<typeof nextAction>[0]["view"];
    const a = nextAction({ holdings: 3, view, latest: null, proposal: facts({ pending: 1, pendingText: "1 trade", infeasible: { count: 1, reasons: ["x."] } }) });
    expect(a.label).toBe("Correct 1 recommendation that can't be carried out");
    expect(a.label).not.toMatch(/^Approve/);
    expect(nextAction({ holdings: 3, view, latest: null, proposal: facts({ pending: 2, pendingText: "2 trades", infeasible: { count: 1, reasons: ["x."] } }) }).label).toBe("Approve 2 trades");
  });

  it("on the Proposal screen, an unsized draft is named as not executable, beside one that only waits", () => {
    portfolio(m, "growth");
    const sized = rec({ id: "r_sized", title: "Trim the equity fund", relatedHoldingId: EQUITY, actionAmount: 100_000 });
    const unsized = rec({ id: "r_unsized", title: "Trim the bond fund", relatedHoldingId: BONDS });
    m.useAtlasStore.setState({ recommendations: [sized, unsized], workingDraft: { ...store(m).workingDraft, memberIds: [sized.id, unsized.id] }, hasHydrated: true });
    const html = m.renderToStaticMarkup(React.createElement(m.Stage)).replace(/&#x27;/g, "'");
    const line = html.split('data-testid="proposal-status-line"')[1]?.split("</p>")[0] ?? "";
    expect(line).toContain("1 recommendation waits for your approval.");
    expect(line).toContain("1 can't be carried out as entered:");
    expect(line).toContain("Trim the bond fund");
  });
});
