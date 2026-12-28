// Which list the review screen opens on. ADVISOR_WORKFLOW_QUALITY.md PR 1: the current proposal whenever it holds
// something or a version exists, even while it is empty (the empty list says so, and earlier drafts are listed under
// it). A new workspace with nothing in its proposal and no version yet opens on everything it holds. A focused record
// outside the proposal opens All so it can be shown, and an explicit ?view= decides otherwise.

export type ReviewView = "draft" | "all";

export function initialReviewView(p: { asked: string | null; focusOutside: boolean; inProposal: number; hasVersion: boolean }): ReviewView {
  if (p.focusOutside) return "all";
  if (p.asked === "draft" || p.asked === "all") return p.asked;
  return p.inProposal > 0 || p.hasVersion ? "draft" : "all";
}
