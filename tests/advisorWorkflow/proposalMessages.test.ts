import { describe, expect, it } from "vitest";
import { proposalFactsOf, proposalStatus, proposalStatusLine, type FactsInput } from "@/engines/proposalStatus";
import { nextAction } from "@/engines/nextAction";

// ADVISOR_WORKFLOW_QUALITY.md PR 1: the genuine walkthrough (24 Dec) kept 11 unapproved recommendations in the working
// proposal after a version. Status read only "11 recommendations wait for your approval", with no word of the other way
// forward. After a version the status line now names both: approve them, or prepare the next proposal from the recorded
// holdings (they're kept as earlier drafts). One next action stays. Whether waiting work is "old" can't be read from its
// dates (a Claude draft carries its evidence's date), so nothing here guesses. Fictional records only.

const rec = (id: string) => ({ id, status: "draft", approvedByAdvisor: false, includeInPdf: false, updatedAt: "2026-12-18T09:00:00Z" });
const empty = { byStage: { client: [], portfolio: [], proposal: [], deliver: [] } } as unknown as Parameters<typeof nextAction>[0]["view"];
const facts = (ids: string[], latest: FactsInput["latest"], memberIds = ids) =>
  proposalFactsOf({ share: null, inputRevision: "", waitingCopy: false, recommendations: ids.map(rec), memberIds, returnedIds: null, approvedNeedsReview: false, latest });
const issued = { id: "v1", version: 1, current: true, finalIssued: true, approvedAt: "2026-12-20T10:00:00Z", memberIds: ["v1-a"] };
const eleven = Array.from({ length: 11 }, (_, i) => `old-${i}`);

describe("PR 1: status and next action when the proposal holds work after a version", () => {
  it("names both ways forward in the status line, with one next action", () => {
    const f = facts(eleven, issued);
    expect(proposalStatus(f)).toBe("Awaiting advisor approval");
    expect(proposalStatusLine(proposalStatus(f), f)).toMatch(/^11 recommendations wait for your approval\. To start afresh from the recorded holdings instead, prepare the next proposal; they stay under Earlier drafts, unchanged\./);
    expect(nextAction({ holdings: 5, view: empty, latest: issued, proposal: f }).label).toBe("Approve 11 recommendations");
  });

  it("is unchanged before any version", () => {
    const f = facts(eleven, null);
    expect(proposalStatusLine(proposalStatus(f), f)).toBe("11 recommendations wait for your approval.");
  });

  it("a proposal holding none of the latest version's actions is a new proposal, not a change to the version", () => {
    const fresh = facts([], { ...issued, current: false });
    expect(proposalStatus(fresh)).toBe("Not started");
    expect(proposalStatusLine(proposalStatus(fresh), fresh)).toBe("Prepare it with Claude, or write the recommendations yourself. Version 1 stays exactly as approved and issued.");
    const changed = proposalFactsOf({ share: null, inputRevision: "", waitingCopy: false, recommendations: [rec("v1-a")], memberIds: ["v1-a"], returnedIds: null, approvedNeedsReview: false, latest: { ...issued, current: false } });
    expect(proposalStatus(changed)).toBe("Changed since approval");
    // A caller that doesn't read the version's members keeps today's reading.
    const legacy = facts([], { id: "v1", version: 1, current: false, finalIssued: true });
    expect(proposalStatus(legacy)).toBe("Changed since approval");
  });
});
