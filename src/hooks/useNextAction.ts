"use client";

import * as React from "react";
import { useAtlasStore } from "@/store/useStore";
import { useWorkspaceReadiness } from "@/hooks/useWorkspaceReadiness";
import { hasPortfolioEvidence, nextAction } from "@/engines/nextAction";
import { useLatestVersion } from "@/hooks/useLatestVersion";
import { proposalFactsOf, proposalStatus } from "@/engines/proposalStatus";
import { copilotRequest } from "@/copilot/request";
import { takenUpOnly } from "@/copilot/context";
import { useProposalShare } from "@/components/proposal/ProposalShare";
import { useFirmReturn } from "@/hooks/useFirmReturn";
import { useNormalizedHoldings } from "@/hooks/useNormalizedHoldings";
import { useFxNow } from "@/hooks/useFxNow";
import { evaluateDesk } from "@/engines/allocationDesk";
import { liquidityPlan, liquidityReview } from "@/engines/liquidityPlan";

// Task 3: the one next action, from the shared readiness view and the latest approved version (the same status
// Review shows for it, at the shared FX clock). Task 7: with the proposal's facts (the share's confirmed state, this
// tab's waiting update and the recommendations), and the one proposal status every surface shows.
const RE_REVIEW = new Set(["allocation_current", "allocation_eligible"]);

export function useNextAction() {
  const state = useAtlasStore();
  const { view } = useWorkspaceReadiness();
  const share = useProposalShare();
  const firmReturn = useFirmReturn();
  // Task 7b: the latest version from the typed PDF history; the advisor record never issues it.
  const latest = useLatestVersion();
  const normalized = useNormalizedHoldings();
  const now = useFxNow();
  // Correction C1: the shared desk (draft view) and liquidity plan, the same evaluation Prepare and Before you approve read.
  const liquidity = React.useMemo(() => {
    const args = { holdings: normalized.holdings, accounts: state.accounts, recommendations: state.recommendations, draft: state.workingDraft, fx: { reportingCurrency: normalized.reportingCurrency, rates: state.fxRates, now } };
    const desk = evaluateDesk({ ...args, view: "draft" });
    const plan = liquidityPlan({ client: state.client, accounts: state.accounts, holdings: state.holdings, draft: state.workingDraft, others: state.alternatives, fxRates: state.fxRates, desk, approved: evaluateDesk({ ...args, view: "approved" }) });
    // ACCEPTANCE_CORRECTIONS.md finding 10: the same desk's blocked units tell infeasible drafts from waiting ones.
    return { ...liquidityReview(plan, desk, state.workingDraft), blocked: desk.blocked };
  }, [normalized, now, state.accounts, state.recommendations, state.workingDraft, state.alternatives, state.fxRates, state.client, state.holdings]);
  return React.useMemo(() => {
    const s = share?.current ?? null;
    const req = s ? copilotRequest(state, "") : null;
    const proposal = proposalFactsOf({
      share: s,
      // Only needed against a share: the same fingerprint the share control compares (it hashes the workspace).
      inputRevision: req?.context.inputRevision ?? "",
      // Codex review of #188: whether the change since the share is only the taking-up of Claude's returned proposal.
      takenUpOnly: req && share?.returnedDraft ? takenUpOnly(req.snapshot, share.returnedDraft, s!.engagement.inputRevision) : null,
      waitingCopy: !!share?.waitingCopy,
      recommendations: state.recommendations,
      memberIds: state.workingDraft.memberIds,
      returnedIds: share?.returnedIds ?? null,
      approvedNeedsReview: view.byStage.proposal.some((i) => RE_REVIEW.has(i.code)),
      latest,
      liquidity: liquidity.steps[0] ?? null,
      blocked: liquidity.blocked,
    });
    const action = nextAction({ holdings: state.holdings.length, view, latest, proposal });
    return {
      // Task 6: the firm-details step opens the Firm page with a way back here.
      action: { ...action, href: firmReturn(action.href) },
      view,
      latest,
      holdings: state.holdings.length,
      // Final usability task 7: any account or holding, however entered (the pill's "Start by adding a statement").
      evidence: hasPortfolioEvidence({ accounts: state.accounts.length, holdings: state.holdings.length }),
      proposal,
      status: proposalStatus(proposal),
    };
  }, [state, view, latest, share, firmReturn, liquidity]);
}
