import type { MissingTaxFact } from "./actionTaxFacts";
import type { GroupPaper, PaperRestriction } from "./groupPaper";
import type { Recommendation } from "@/domain/types";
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
  /** Codex on 759a260: sales in the proposal outside any trade group (the advisor's own) whose tax facts aren't recorded. */
  standaloneTax: StandaloneTax[];
}

export interface StandaloneTax {
  id: string;
  title: string;
  facts: MissingTaxFact[];
}

/**
 * The proposal's recommendations that belong to no trade group and aren't a strategy, with the tax facts their sales
 * turn on that aren't recorded (`factsOf`: actionTaxFacts with the card's own preview). Only those with facts missing.
 */
export function standaloneSales(shown: Recommendation[], groups: TradeGroup[], factsOf: (r: Recommendation) => MissingTaxFact[]): StandaloneTax[] {
  const inGroup = new Set(groups.flatMap((g) => g.legs.map((l) => l.id)));
  return shown.flatMap((r) => {
    if (inGroup.has(r.id) || r.allocationStrategy) return [];
    const facts = factsOf(r);
    return facts.length > 0 ? [{ id: r.id, title: r.title, facts }] : [];
  });
}

/** The all-clear, only when no sale in the proposal, in a group or on its own, lacks a tax fact; otherwise null. */
export function taxSummary(c: Pick<ReviewChecks, "tax" | "standaloneTax">): string | null {
  return c.tax.length === 0 && c.standaloneTax.length === 0 ? "none for the sales in this proposal." : null;
}

export function reviewChecks(groups: TradeGroup[], papers: Map<string, GroupPaper | null>, standalone: StandaloneTax[] = []): ReviewChecks {
  const out: ReviewChecks = { restrictions: [], tax: [], concentration: [], problems: [], standaloneTax: standalone };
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
