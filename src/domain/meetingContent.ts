// CLIENT_PRESENTATION.md §3.1: the content of a version's meeting proposal, handed to the screen presentation instead of
// printed pages. The template's meeting-v1 branch builds it from the values its own pages print (the shared desk, the
// story, the liquidity result, the risk lines), already formatted, so the presentation shows the same figures and
// sentences and calculates nothing. Client-document content only: no approval note, advisor record, action origin,
// AI reasoning, internal alternative name or connector data.

/** A labelled headline figure, as the meeting proposal's summary prints it. */
export interface MeetingFigure {
  label: string;
  value: string;
}

/** One asset class now and recommended: the desk's own weights and values. */
export interface MeetingAllocationRow {
  label: string;
  /** Share of the (valued) investment scope, in percent, unrounded: for drawing only, never for arithmetic. */
  now: number;
  recommended: number;
  /** The two weights as the meeting proposal's chart prints them (one decimal, from the unrounded weight). */
  nowText: string;
  recommendedText: string;
  /** Formatted class values; null for a class held on neither side (a target-only row). */
  nowValue: string | null;
  recommendedValue: string | null;
  /** The change in points, from the unrounded weights and rounded once ("−16.6 points", "change not available"). */
  change: string;
  /** The recorded target, in percent, when a target comparison may be shown; otherwise null. */
  target: number | null;
  /** The target as the meeting proposal prints it ("Target 70.0%" without the word); null when none is shown. */
  targetText: string | null;
}

export type HoldingDirection = "new" | "increase" | "reduction" | "exit" | "unchanged" | "unknown";

export interface MeetingChange {
  id: string;
  name: string;
  /** The account's stable id; the display name below can repeat across accounts. */
  accountId: string;
  account: string;
  /** An amount owed (a liability), rather than a holding. */
  owed: boolean;
  before: string;
  after: string;
  /** The proposed change, signed ("−$300,000"); null when either side isn't valued. */
  change: string | null;
  direction: HoldingDirection;
  /**
   * Whether the line's account is in the investment scope, by account id (never by name); null when the proposal has no scope (no desk). A line
   * outside it is listed by the meeting proposal too, but isn't in the scope's figures.
   */
  inScope: boolean | null;
  /** A cash line (including the one the evaluator adds for proceeds), so its change is cash, not a position. */
  cash: boolean;
}

export interface MeetingReason {
  title: string;
  /** The rest of the meeting proposal's line after the title (": the advisor's approved rationale." or "."). */
  text: string;
}

export interface MeetingReserve {
  accountId: string;
  account: string;
  /** The reserve the account keeps in cash, and its two parts. */
  total: string;
  forWithdrawal: string | null;
  own: string | null;
  /** Eligible cash after the proposed changes; null when it can't be checked. */
  available: string | null;
  shortBy: string | null;
  state: "held" | "short" | "unchecked";
  problem: string | null;
}

export interface MeetingContent {
  layout: string;
  firm: { name: string; logo: string | null; accent: string | null };
  household: string;
  title: string;
  prepared: string;
  reportingCurrency: string;
  version: { number: number; approvedAt: string; approvedBy: string; fingerprint: string } | null;
  /** When final issuance would refuse the version now (for example a stale exchange rate); its figures stay as approved. */
  blocked: { checkedText: string; reasons: { label: string; detail?: string }[] } | null;
  sampleNotice: string;
  summary: { scope: MeetingFigure; changes: MeetingFigure; withdrawal: MeetingFigure };
  objectives: { heading: string; items: string[] };
  /** The advisor's engagement note, which the meeting proposal prints. */
  engagementNote: string | null;
  recommendation: string;
  strategy: { heading: string; why: string | null; reach: string | null }[];
  allocation: {
    /** Why no allocation can be shown (an empty or zero denominator); null when it can. */
    empty: string | null;
    partial: boolean;
    rows: MeetingAllocationRow[];
    targetShown: boolean;
    offTarget: string | null;
    moves: string[];
    held: string | null;
    basis: string | null;
  };
  /** `leftOut`: the swaps with no size that can be stated, which the purchase and sale totals leave out. */
  trades: { purchases: string; sales: string; netCash: string; incomplete: boolean; leftOut: string | null } | null;
  changes: {
    outcome: "change" | "keep_current" | "no_modeled_change" | "none";
    statement: string | null;
    items: MeetingChange[];
    unchanged: string | null;
    reasons: MeetingReason[];
    keepReasons: string[];
    leftOut: string | null;
  };
  implementation: string[];
  risks: string[];
  liquidity: {
    kind: "none" | "unchecked" | "planned";
    lines: string[];
    /** The first of those lines (the withdrawal, or that none is planned), and the coverage line when there is one. */
    head: string;
    coverageText: string | null;
    coverage: "full" | "partial" | "none" | "unknown" | null;
    withdrawal: string | null;
    reserves: MeetingReserve[];
  };
  /** When the values were recorded and that they aren't live prices; null when no value has a date or a value. */
  valuation: string | null;
  tax: string;
  fees: { lines: string[]; explanation: string };
  limitations: string[];
  advisor: { name: string; firm: string; contact: string[] };
  disclosures: { id: string; title: string; body: string }[];
}
