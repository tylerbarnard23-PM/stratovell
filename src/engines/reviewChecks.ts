import type { MissingTaxFact } from "./actionTaxFacts";
import type { GroupPaper, PaperRestriction } from "./groupPaper";
import type { TradeGroup } from "./recommendationGroups";

// ADVISOR_WORKFLOW_QUALITY.md PR 4: what the advisor checks before approving, in one place: each group's restriction
// checks, the tax facts its sales turn on that aren't recorded, and the largest-holding changes, by group number.
// Read from the group papers the cards already show (groupPaper); nothing is calculated or estimated here.

export interface ReviewChecks {
  restrictions: { groupId: string; index: number; kind: PaperRestriction["kind"]; texts: string[] }[];
  tax: { groupId: string; index: number; facts: MissingTaxFact[] }[];
  concentration: { groupId: string; index: number; before: GroupPaper["largest"]["before"]; after: GroupPaper["largest"]["after"] }[];
  /** A group Stratovell couldn't calculate, or one that can't be applied as it stands. */
  problems: { groupId: string; index: number; text: string }[];
}

export function reviewChecks(groups: TradeGroup[], papers: Map<string, GroupPaper | null>): ReviewChecks {
  const out: ReviewChecks = { restrictions: [], tax: [], concentration: [], problems: [] };
  groups.forEach((g, i) => {
    const index = i + 1;
    const p = papers.get(g.groupId) ?? null;
    if (!p) {
      out.problems.push({ groupId: g.groupId, index, text: "Stratovell couldn't calculate this group's effect." });
      return;
    }
    for (const text of p.problems) out.problems.push({ groupId: g.groupId, index, text });
    if (p.restriction) out.restrictions.push({ groupId: g.groupId, index, kind: p.restriction, texts: p.legs.flatMap((l) => (l.restriction ? [l.restriction.text] : [])) });
    const facts = p.legs.flatMap((l) => l.tax);
    if (facts.length > 0) out.tax.push({ groupId: g.groupId, index, facts });
    const { before, after } = p.largest;
    if ((before || after) && (before?.name !== after?.name || before?.pct !== after?.pct)) out.concentration.push({ groupId: g.groupId, index, before, after });
  });
  return out;
}
