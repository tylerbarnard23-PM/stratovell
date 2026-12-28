import type { Account, Holding, Recommendation } from "@/domain/types";
import { allocationLegGroups } from "./allocationProposal";
import { isKeepCurrent } from "./keepCurrent";

// Final polish P1 (docs/roadmap/FINAL_POLISH.md): Claude's implementation groups as the advisor reviews them on
// Recommendations, one decision each. Membership comes from allocationLegGroups (the one rule the approval and
// restriction checks use); nothing here calculates. The trade records stay the records the store approves and edits.

export interface TradeGroup {
  groupId: string;
  /** The group's trades in the order they were saved. */
  legs: Recommendation[];
  /** The allocation decision that keeps this group, or null when it was removed. */
  strategy: Recommendation | null;
  /** "Reduce A, B; buy more C", from the holdings the trades move. */
  title: string;
  /** The accounts the trades are in, by name. */
  accounts: string[];
}

const isSale = (r: Recommendation) => r.type === "reduce" || r.type === "sell" || r.type === "raise_cash" || r.type === "reduce_concentration";

/** The trade groups among `recs`, in the order their first trade appears. Records in no group are not returned. */
export function tradeGroups(recs: Recommendation[], ctx: { holdings: Pick<Holding, "id" | "assetName" | "accountId">[]; accounts: Pick<Account, "id" | "name">[] }): TradeGroup[] {
  const of = allocationLegGroups(recs);
  const byGroup = new Map<string, Recommendation[]>();
  for (const r of recs) {
    const g = of.get(r.id);
    if (!g) continue;
    byGroup.set(g, [...(byGroup.get(g) ?? []), r]);
  }
  const holding = new Map(ctx.holdings.map((h) => [h.id, h]));
  const account = new Map(ctx.accounts.map((a) => [a.id, a.name]));
  const nameOf = (r: Recommendation) => (r.relatedHoldingId && holding.get(r.relatedHoldingId)?.assetName) || r.destination?.name || r.title || "Untitled";
  const accountOf = (r: Recommendation) => {
    const id = r.relatedAccountId ?? (r.relatedHoldingId ? holding.get(r.relatedHoldingId)?.accountId : undefined) ?? r.destination?.accountId;
    return id ? account.get(id) ?? null : null;
  };
  return [...byGroup].map(([groupId, legs]) => {
    const sells = legs.filter(isSale).map(nameOf);
    const buys = legs.filter((l) => !isSale(l)).map(nameOf);
    const title = [sells.length ? `Reduce ${sells.join(", ")}` : null, buys.length ? `buy more ${buys.join(", ")}` : null].filter(Boolean).join("; ");
    return {
      groupId,
      legs,
      strategy: recs.find((r) => r.allocationStrategy?.groupIds.includes(groupId)) ?? null,
      title: title.charAt(0).toUpperCase() + title.slice(1),
      accounts: [...new Set(legs.map(accountOf).filter((x): x is string => !!x))],
    };
  });
}

/**
 * ADVISOR_WORKFLOW_QUALITY.md PR 4: what a set of records holds, counted as the advisor reads it. An allocation
 * strategy is a decision, not a trade; trades in Claude's groups are counted with their groups; anything else is a
 * standalone recommendation; Keep current is its own kind.
 */
export interface ProposalCounts {
  strategies: number;
  groups: number;
  trades: number;
  other: number;
  keeps: number;
}

export function proposalCounts(recs: Recommendation[]): ProposalCounts {
  const of = allocationLegGroups(recs);
  const groups = new Set<string>();
  const c: ProposalCounts = { strategies: 0, groups: 0, trades: 0, other: 0, keeps: 0 };
  for (const r of recs) {
    if (r.allocationStrategy) c.strategies++;
    else if (isKeepCurrent(r)) c.keeps++;
    else if (of.has(r.id)) {
      c.trades++;
      groups.add(of.get(r.id)!);
    } else c.other++;
  }
  c.groups = groups.size;
  return c;
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** "1 allocation strategy and 9 trades in 4 groups", "2 recommendations and Keep current", or "nothing". */
export function countsText(c: ProposalCounts): string {
  const parts = [
    c.strategies ? n(c.strategies, "allocation strategy", "allocation strategies") : null,
    c.trades ? `${n(c.trades, "trade")} in ${n(c.groups, "group")}` : null,
    c.other ? n(c.other, "recommendation") : null,
    c.keeps ? "Keep current" : null,
  ].filter((x): x is string => !!x);
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** The review screen's "Approved now" line, counted as the advisor reads it (PR 4). */
export function approvedNowText(recs: Recommendation[]): string {
  const c = proposalCounts(recs.filter((r) => r.approvedByAdvisor));
  if (c.strategies + c.trades + c.other + c.keeps === 0) return "Approved now: nothing yet.";
  return `Approved now: ${countsText(c)}.`;
}

/**
 * ADVISOR_WORKFLOW_QUALITY.md PR 4: the proposal by strategy, then by account: each strategy's trade groups under the
 * accounts they trade in, numbered as their cards are (1-based, in `groups` order). A group in two accounts is listed
 * under both. Groups whose strategy was removed are listed under a null strategy. Nothing is calculated here.
 */
export interface OutlineEntry {
  strategyId: string | null;
  accounts: { account: string; groups: { groupId: string; index: number; title: string; trades: number }[] }[];
}

export function proposalOutline(groups: TradeGroup[]): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  groups.forEach((g, i) => {
    const sid = g.strategy?.id ?? null;
    let e = out.find((x) => x.strategyId === sid);
    if (!e) out.push((e = { strategyId: sid, accounts: [] }));
    for (const name of g.accounts.length ? g.accounts : ["Account not recorded"]) {
      let a = e.accounts.find((x) => x.account === name);
      if (!a) e.accounts.push((a = { account: name, groups: [] }));
      a.groups.push({ groupId: g.groupId, index: i + 1, title: g.title, trades: g.legs.length });
    }
  });
  return out;
}
