// ADVISOR_WORKFLOW_QUALITY.md PR 5: the client proposal's executive layout. A version approved from this change on
// freezes this marker and its required discovery count in its inputs: its documents resolve [Firm] to the recorded firm
// name, Your Proposal shows the allocation before and after, data completeness is stated in words instead of a score,
// and the discovery count is the required set's. A version without it reprints exactly as approved, as the other
// layout markers do.
export const CLIENT_PROPOSAL = "executive-v1" as const;
export type ClientProposal = typeof CLIENT_PROPOSAL;

/** The required discovery questions at approval (requiredDiscovery): how many, and how many were answered and reviewed. */
export interface RequiredDiscoveryCount {
  total: number;
  complete: number;
}
