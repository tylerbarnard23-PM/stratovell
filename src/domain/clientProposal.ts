// ADVISOR_WORKFLOW_QUALITY.md PR 5: the client proposal's executive layout. A version approved from this change on
// freezes this marker and its required discovery count in its inputs: its documents resolve [Firm] to the recorded firm
// name, Your Proposal shows the allocation before and after, data completeness is stated in words instead of a score,
// and the discovery count is the required set's. A version without it reprints exactly as approved, as the other
// layout markers do.
// Correction C4 (ADVISOR_WORKFLOW_QUALITY.md §13): "executive-v2" adds the executive sections (objectives, liquidity,
// risks and implementation) to Your Proposal, leaves out the repeated pages and states no firm fact the advisor didn't
// record. A version approved with "executive-v1" keeps that layout.
// ACCEPTANCE_CORRECTIONS.md findings 2, 3 and 5: "executive-v3" keeps executive-v2's sections and adds the corrected
// concentration and liquidity wording and the advisor record's page layout. A version approved with "executive-v2"
// keeps its own wording and layout, byte for byte.
// COMPACT_CLIENT_PROPOSAL.md: "executive-v4" keeps everything executive-v3 prints and adds the client meeting proposal
// (layout "meeting-v1") and the corrected concentration wording. A version approved with an earlier marker offers no
// meeting proposal and reprints its documents byte for byte. A later change to the meeting layout is a new marker.
export const CLIENT_PROPOSAL = "executive-v4" as const;
export const CLIENT_PROPOSALS = ["executive-v1", "executive-v2", "executive-v3", "executive-v4"] as const;
export type ClientProposal = (typeof CLIENT_PROPOSALS)[number];

/** The layouts with executive-v2's executive sections (C4), and every later one. */
export const hasExecutiveSections = (layout: ClientProposal | undefined): boolean => layout === "executive-v2" || layout === "executive-v3" || layout === "executive-v4";
/** The layouts with the acceptance corrections (findings 2, 3 and 5), and every later one. */
export const hasAcceptanceCorrections = (layout: ClientProposal | undefined): boolean => layout === "executive-v3" || layout === "executive-v4";

/** The meeting proposal's layout version for a client proposal marker; null where the marker offers none. */
export type MeetingLayout = "meeting-v1";
export const meetingLayoutOf = (layout: ClientProposal | undefined): MeetingLayout | null => (layout === "executive-v4" ? "meeting-v1" : null);
/** The concentration wording a marker prints (engines/exposureEngine concentrationSentences). */
export const concentrationGrammarOf = (layout: ClientProposal | undefined): "v1" | "v2" => (layout === "executive-v4" ? "v2" : "v1");

/**
 * PR214_CORRECTIONS.md §5: executive-v4's figures are of the investment scope only (holding counts, a partially valued
 * scope's labels and withheld target comparisons, changes in points from unrounded weights) and its disclosures describe
 * the document printed. executive-v4 has never been released, so these corrections are part of it; earlier markers
 * reprint as approved.
 */
export const scopedFiguresOf = (layout: ClientProposal | undefined): boolean => layout === "executive-v4";

/** Which client document to render: the comprehensive proposal or the meeting proposal. */
export type ClientLayout = "full" | "meeting";

/** The required discovery questions at approval (requiredDiscovery): how many, and how many were answered and reviewed. */
export interface RequiredDiscoveryCount {
  total: number;
  complete: number;
}
