import type { Account, Recommendation } from "@/domain/types";
import { SWAPS } from "./actionTaxFacts";
import type { DeskResult } from "./allocationDesk";
import type { NormalizedHolding } from "./normalizationEngine";
import { applyWithActionRecord, type EvaluatorOptions, type FxContext } from "./proposalEngine";
import { amountsInReporting } from "./recommendationAmounts";

// PR214_CORRECTIONS.md §2: gross purchases and sales and the change in cash of one evaluation, in the reporting
// currency. One function for every surface: the scenario comparison, its "How calculated" panel and the client meeting
// proposal (moved here unchanged from compareScenarios).

export interface GrossTrades {
  /** Value bought across in-scope investments (cash lines excluded), one applied action at a time, before netting. */
  purchases: number;
  sales: number;
  /** Holdings swapped with no size that can be stated: bought and sold leave them out, so they are incomplete. */
  turnoverUnknown: string[];
  /** Proposed minus current cash across the scope's accounts. */
  netCash: number;
  /** Applied, unblocked actions on a line in the scope (cash lines included), so a document can tell an in-scope action
   * that leaves values unchanged (a swap) from actions that are all outside the scope (Codex review of b4f38dd). */
  inScopeActions: number;
}

/**
 * The size of a same-exposure swap the evaluator applied, in the reporting currency: its entered amount (converted by
 * the evaluator's own rule) or percentage of the holding's value at that point. Null when none can be stated: no
 * amount, an explicit target, or more than the holding held.
 */
function swapSize(rec: Recommendation, before: number, fx: FxContext): number | null {
  if (rec.proposedValue != null || rec.actionAmount == null || !(before > 0)) return null;
  let size: number;
  if (rec.actionAmountUnit === "percent") size = before * (Math.abs(rec.actionAmount) / 100);
  else {
    const a = amountsInReporting(rec, fx);
    if (!a.ok || a.amounts.actionAmount == null) return null;
    size = Math.abs(a.amounts.actionAmount);
  }
  return size > before + 0.005 ? null : size;
}

/**
 * Bought and sold: each applied action's own movement, from the evaluator's action record, so a reduction and an
 * increase of one holding both count rather than netting to nothing. Blocked or left-out units, cash lines, liabilities
 * and holdings outside the desk's scope are not trades. A same-exposure swap counts its entered size on both sides (the
 * lot sold, its replacement bought); without one the totals are incomplete (`turnoverUnknown`).
 */
export function grossTrades(input: { holdings: NormalizedHolding[]; accounts: Account[]; desk: DeskResult; fx: FxContext; evaluator?: EvaluatorOptions }): GrossTrades {
  const { holdings, accounts, desk, fx } = input;
  const scope = new Set(desk.scope.accountIds);
  const inScope = (h: NormalizedHolding) => scope.has(h.accountId) && !h.isLiability;
  const actions = desk.actions;
  const blocked = new Set(desk.blocked.flatMap((b) => b.recommendationIds));
  const run = applyWithActionRecord(holdings, actions, accounts, fx, input.evaluator);
  const lineById = new Map([...holdings, ...(run.holdings as NormalizedHolding[])].map((x) => [x.id, x] as const));
  const actionById = new Map(actions.map((r) => [r.id, r] as const));
  let purchases = 0;
  let sales = 0;
  const turnoverUnknown: string[] = [];
  const inScopeIds = new Set<string>();
  for (const a of run.applied) {
    const line = lineById.get(a.holdingId);
    if (!line || blocked.has(a.recommendationId) || !inScope(line)) continue;
    inScopeIds.add(a.recommendationId);
    if (line.assetClass === "cash") continue;
    // Review of e9fa8e9 (Codex): a same-exposure swap leaves the value where it is, but sells the lot and buys its
    // replacement (actionTaxFacts.SWAPS). Its entered size counts on both sides; without one the totals are incomplete.
    const r = actionById.get(a.recommendationId);
    if (r && SWAPS.has(r.type)) {
      const size = swapSize(r, a.before, fx);
      if (size == null) {
        if (!turnoverUnknown.includes(line.assetName)) turnoverUnknown.push(line.assetName);
      } else {
        purchases += size;
        sales += size;
      }
      continue;
    }
    const move = a.after - a.before;
    if (move > 0) purchases += move;
    else sales -= move;
  }
  const netCash = desk.cash.reduce((t, c) => t + c.proposed - c.current, 0);
  return { purchases, sales, turnoverUnknown, netCash, inScopeActions: inScopeIds.size };
}
