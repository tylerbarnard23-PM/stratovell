// CLIENT_PRESENTATION.md §3.3: "How this was calculated" for the meeting presentation. The comparison engine's own
// explanation (engines/calculationExplain), run over the approved version's frozen inputs with its recommendation as the
// one scenario. Display only: nothing here adds, converts or rounds; every figure is compareScenarios' (the shared
// evaluator's), so it agrees with the version's desk, its meeting proposal and its advisor record.
import type { ApprovedSnapshot, WorkingDraft } from "@/domain/types";
import { explainScopeGroup, type ScopeExplanation } from "./calculationExplain";
import { normalizeHoldings } from "./normalizationEngine";
import { compareScenarios } from "./scenarioComparison";
import { approvedUnderRule, snapshotDraft, snapshotIntegrity } from "./snapshotRecord";

/**
 * The explanation, or null where it can't be the version's own: a version whose contents don't match its fingerprint,
 * or one approved under an earlier evaluator rule (the comparison engine applies today's rule only).
 */
export function meetingExplanation(s: ApprovedSnapshot): ScopeExplanation | null {
  if (snapshotIntegrity(s) != null || approvedUnderRule(s) != null) return null;
  const i = s.inputs;
  const reportingCurrency = i.client.proposalOutputCurrency;
  const approved = i.recommendations.filter((r) => r.approvedByAdvisor);
  // The version's own draft (as snapshotDesk evaluates it), named for the client and with no recorded basis to compare
  // against: the inputs are the frozen ones, so there is nothing "changed since recorded" to report.
  const draft: WorkingDraft = { ...snapshotDraft(s), name: "The recommendation", memberIds: approved.map((r) => r.id), inputBasis: null };
  const c = compareScenarios({
    holdings: normalizeHoldings(i.holdings, i.fxRates, reportingCurrency),
    accounts: i.accounts,
    recommendations: i.recommendations,
    drafts: [draft],
    fx: { reportingCurrency, rates: i.fxRates, now: new Date(s.approvedAt) },
    fxRates: i.fxRates,
    client: i.client,
    frozenWithdrawalReserve: i.withdrawalReserve ?? null,
    classifications: i.classifications ?? [],
  });
  const group = c.groups[0];
  return group ? explainScopeGroup(c, group.key, { wording: "client" }) : null;
}
