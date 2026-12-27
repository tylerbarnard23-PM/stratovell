import type { Holding } from "@/domain/types";
import type { RequiredDiscoveryCount } from "@/domain/clientProposal";
import { costBasisStatus } from "./taxFacts";
import { reportingValue } from "./valuationTotals";

/**
 * ADVISOR_WORKFLOW_QUALITY.md PR 5 (finding 5c): what a client proposal can say about its data in place of the
 * unexplained data-quality score. Counts only: the holdings (not amounts owed), how many have a value in the reporting
 * currency, and how many have a recorded cost basis. Nothing is estimated.
 */
export interface DataCompleteness {
  holdings: number;
  valued: number;
  costBasis: number;
}

export function dataCompleteness(holdings: Holding[]): DataCompleteness {
  const assets = holdings.filter((h) => !h.isLiability);
  return {
    holdings: assets.length,
    valued: assets.filter((h) => reportingValue(h) != null).length,
    costBasis: assets.filter((h) => costBasisStatus(h).status === "recorded").length,
  };
}

export const valuedText = (c: DataCompleteness) => `${c.valued} of ${c.holdings} holding${c.holdings === 1 ? "" : "s"} valued`;
export const costBasisText = (c: DataCompleteness) => `cost basis recorded for ${c.costBasis} of ${c.holdings}`;

/** The required discovery count as both documents print it. */
export const requiredDiscoveryText = (r: RequiredDiscoveryCount) =>
  `${r.complete} of ${r.total} required discovery question${r.total === 1 ? "" : "s"} answered and reviewed`;
