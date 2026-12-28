import type { MissingTaxFact } from "./actionTaxFacts";
import type { GroupPaper, PaperRestriction } from "./groupPaper";
import type { ClientProfile, Recommendation } from "@/domain/types";
import type { SecurityClassification } from "@/domain/classification";
import type { TradeGroup } from "./recommendationGroups";
import { candidateRestriction, legRestriction, type RestrictionHolding } from "./allocationProposal";
import { EXPLICIT_SALE, PURCHASE_TYPES } from "./allocationDesk";
import type { RecommendationPreview } from "./recommendationPreview";
import { classificationFor, classificationKey } from "./securityClassification";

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
  /** Codex on 16ed6ab: purchases outside any trade group (the advisor's own) that the client's restrictions block or can't check. */
  standaloneRestrictions: StandaloneRestriction[];
}

export interface StandaloneRestriction {
  id: string;
  title: string;
  kind: "blocked" | "unchecked";
  text: string;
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
    // Codex on 0f0152d: a card rejected here stays in view to be reopened, but is in no proposal.
    if (inGroup.has(r.id) || r.allocationStrategy || r.status === "excluded") return [];
    const facts = factsOf(r);
    return facts.length > 0 ? [{ id: r.id, title: r.title, facts }] : [];
  });
}

/** The all-clear, only when no sale in the proposal, in a group or on its own, lacks a tax fact; otherwise null. */
export function taxSummary(c: Pick<ReviewChecks, "tax" | "standaloneTax">): string | null {
  return c.tax.length === 0 && c.standaloneTax.length === 0 ? "none for the sales in this proposal." : null;
}

/**
 * The proposal's purchases that belong to no trade group and aren't a strategy, judged by the same restriction checks
 * as a group's legs: a holding already owned by legRestriction with its current classification, a candidate by
 * candidateRestriction. Only those blocked or that can't be checked. Shown before approval; approval rules are unchanged.
 * Codex on cf8c427: a purchase is judged by the card's evaluated preview, as groupPaper judges a leg (a signed rebalance
 * or a proposed value can buy whatever its type label says); without a preview, by the type label.
 */
export function standaloneRestrictions(
  shown: Recommendation[],
  groups: TradeGroup[],
  ws: { client: ClientProfile; holdings: readonly RestrictionHolding[]; classifications: readonly SecurityClassification[] },
  previewOf: (r: Recommendation) => Pick<RecommendationPreview, "standalone"> | null = () => null
): StandaloneRestriction[] {
  const inGroup = new Set(groups.flatMap((g) => g.legs.map((l) => l.id)));
  return shown.flatMap((r) => {
    // Codex on 0f0152d: a card rejected here stays in view to be reopened, but is in no proposal.
    if (inGroup.has(r.id) || r.allocationStrategy || r.status === "excluded") return [];
    const p = previewOf(r);
    const moved = p?.standalone?.applied ? p.standalone.position?.change ?? null : null;
    const buys = moved != null && Math.abs(moved) >= 0.005 ? moved > 0 : PURCHASE_TYPES.has(r.type) && !EXPLICIT_SALE.has(r.type);
    if (!buys) return [];
    const candidate = r.destination?.candidate;
    const h = r.relatedHoldingId ? ws.holdings.find((x) => x.id === r.relatedHoldingId) : undefined;
    const x = candidate ? candidateRestriction(ws.client, candidate) : h ? legRestriction(ws.client, h, classificationFor(ws.classifications, classificationKey(h))) : null;
    return x ? [{ id: r.id, title: r.title, kind: x.kind, text: x.text }] : [];
  });
}

/** The all-clear, only when no purchase in the proposal, in a group or on its own, is blocked or unchecked; otherwise null. */
export function restrictionSummary(c: Pick<ReviewChecks, "restrictions" | "standaloneRestrictions">): string | null {
  return c.restrictions.length === 0 && c.standaloneRestrictions.length === 0 ? "no purchase conflicts with the client's restrictions." : null;
}

export function reviewChecks(groups: TradeGroup[], papers: Map<string, GroupPaper | null>, standalone: StandaloneTax[] = [], standaloneBuys: StandaloneRestriction[] = []): ReviewChecks {
  const out: ReviewChecks = { restrictions: [], tax: [], concentration: [], problems: [], standaloneTax: standalone, standaloneRestrictions: standaloneBuys };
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
