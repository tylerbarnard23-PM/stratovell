import type { Account, ClientProfile, CurrencyCode, Holding, Recommendation, WorkingDraft } from "@/domain/types";
import type { SecurityClassification } from "@/domain/classification";
import { deskActions, evaluateDesk, EXPLICIT_SALE, scopeAccountIds, type DeskResult } from "./allocationDesk";
import { SWAPS } from "./actionTaxFacts";
import { TARGET_ALIGNMENT_TOLERANCE_PTS } from "./allocationProposal";
import { isStaleValue, staleRateLeg, MARKET_STALE_DAYS, PRIVATE_STALE_DAYS } from "./dataTasks";
import { CONCENTRATION_PCT, concentrationKind, isFundLike } from "./insightEngine";
import { LIQUIDITY_HREF, liquidityPlan, money } from "./liquidityPlan";
import type { NormalizedHolding } from "./normalizationEngine";
import type { FxContext } from "./proposalEngine";
import { recordForHolding } from "./securityClassification";
import { costBasisStatus, hasCostBasisQuestion, taxTreatmentStatus } from "./taxFacts";
import { resolveValuation } from "./valuationEngine";

// ACCEPTANCE_CORRECTIONS.md finding 4: the material uncertainties a version would carry, listed before the advisor
// approves it. Read from the one evaluator on exactly the actions the approval would hold (the "approved" view of the
// records as they would be after approval), never estimated: a missing fact is named as missing, not filled in. None of
// these is an approval gate, and no gate changes: the readiness checks still decide whether a version can be approved.

export type UncertaintyKind = "tax" | "concentration" | "targets" | "valuation" | "assumption" | "dependency" | "statement";

export interface ApprovalUncertainty {
  kind: UncertaintyKind;
  /** One or two plain sentences: what isn't known or settled, and where. */
  text: string;
  /** Where the advisor can resolve or review it. */
  href: string;
}

/** What passing the readiness checks means, said beside the uncertainties wherever a version is approved. */
export const READINESS_IS_NOT_SUITABILITY =
  "Passing the readiness checks means the proposal's records are complete enough to issue. It doesn't establish that the proposal is suitable for the client or complete: that judgment is yours, with the open points listed here.";

const HOLDINGS_HREF = "/engagement/portfolio/accounts?review=1#holdings-review";
const PROPOSAL_HREF = "/engagement/proposal?step=review";
const EPSILON = 0.005;
const pct1 = (n: number) => `${n.toFixed(1)}%`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * The holdings an evaluation sells and the tax facts their gain or loss turns on, as actionTaxFacts reads them. A
 * holding counts as sold when its value falls, and also when an action sells a lot without the value falling: a
 * same-exposure swap (as actionTaxFacts treats it), or an explicit sale offset by a purchase of the same holding (Codex
 * review of 88554c0). `applied` is the actions the evaluation applies, less any unit it left out. A sale in a
 * tax-deferred or tax-exempt account needs no cost basis. Used by the approval uncertainties and the scenario comparison.
 */
export function saleTaxFacts(input: { desk: Pick<DeskResult, "positions">; holdings: readonly Holding[]; accounts: readonly Account[]; applied: readonly Recommendation[] }): {
  sold: string[];
  basisMissing: string[];
  treatmentMissing: string[];
} {
  const { desk, accounts, applied } = input;
  const byId = new Map(input.holdings.map((h) => [h.id, h] as const));
  const soldByAction = new Set(applied.filter((r) => r.relatedHoldingId && (SWAPS.has(r.type) || (r.proposedValue == null && EXPLICIT_SALE.has(r.type)))).map((r) => r.relatedHoldingId!));
  const sold = desk.positions.filter((p) => !p.synthetic && p.current != null && p.proposed != null && (p.proposed < p.current - EPSILON || soldByAction.has(p.id)));
  const names: string[] = [];
  const basisMissing: string[] = [];
  const treatmentMissing = new Map<string, string>();
  for (const p of sold) {
    const h = byId.get(p.id);
    if (!h || !hasCostBasisQuestion(h)) continue;
    const account = accounts.find((a) => a.id === h.accountId);
    if (!account) continue;
    names.push(h.assetName);
    const treatment = taxTreatmentStatus(account);
    if (treatment.status !== "recorded") treatmentMissing.set(account.id, `${account.name}'s tax treatment ${treatment.status === "unknown" ? "is recorded as Unknown" : "isn't recorded"}`);
    const sheltered = treatment.status === "recorded" && (treatment.value === "tax_deferred" || treatment.value === "tax_exempt");
    const basis = costBasisStatus(h);
    if (!sheltered && basis.status !== "recorded") basisMissing.push(`${h.assetName}'s cost basis ${basis.status === "unknown" ? "is recorded as Unknown" : "isn't recorded"}`);
  }
  return { sold: names, basisMissing, treatmentMissing: [...treatmentMissing.values()] };
}

export function approvalUncertainties(input: {
  holdings: NormalizedHolding[];
  accounts: Account[];
  /** The records as they would be once the approval is confirmed (the version holds the approved ones in the draft). */
  recommendations: Recommendation[];
  draft: WorkingDraft;
  fx: FxContext;
  classifications?: readonly SecurityClassification[];
  /** With the client, the planned withdrawal's funding is read too (liquidityPlan on the same evaluation). */
  client?: ClientProfile;
  others?: Pick<WorkingDraft, "liquidity">[];
}): ApprovalUncertainty[] {
  const { holdings, accounts, recommendations, draft, fx } = input;
  const classifications = input.classifications ?? [];
  const desk = evaluateDesk({ holdings, accounts, recommendations, draft, fx, view: "approved" });
  const scope = new Set(scopeAccountIds(accounts, draft));
  const byId = new Map(holdings.map((h) => [h.id, h] as const));
  const out: ApprovalUncertainty[] = [];

  // The approved actions the version would hold, less any whose unit the evaluator blocks (those don't execute).
  const blockedIds = new Set(desk.blocked.flatMap((b) => b.recommendationIds));
  const applied = deskActions(recommendations, draft, "approved").filter((r) => !blockedIds.has(r.id));

  // 1. Tax: each holding the actions sell, with the facts its gain or loss and tax turn on (saleTaxFacts).
  const tax = saleTaxFacts({ desk, holdings, accounts, applied });
  if (tax.basisMissing.length || tax.treatmentMissing.length)
    out.push({ kind: "tax", text: `Tax: ${list([...tax.basisMissing, ...tax.treatmentMissing])}, so the gain or loss and its tax aren't known for the sales in this proposal.`, href: HOLDINGS_HREF });

  // 2. Remaining concentration: a single holding (not cash, not a fund) at or above the review level afterwards. A new
  // investment the proposal buys is a proposed-only position, read with the advisor's reviewed classification where
  // there is one (Claude's suggested class never counts as one). Codex review of 88554c0.
  const destinations = new Map(applied.flatMap((r) => (r.destination ? [[r.destination.id, r.destination] as const] : [])));
  const proposedHolding = (id: string) => {
    const d = destinations.get(id);
    if (!d) return undefined;
    const reviewed = d.candidate?.review?.classification;
    return { id: d.id, assetName: d.name, assetClass: reviewed?.assetClass ?? d.assetClass, assetType: reviewed?.securityType, subAssetClass: undefined, isLiability: false };
  };
  const total = desk.totals.proposed;
  if (total > 0 && desk.unvalued.length === 0) {
    for (const p of desk.positions) {
      const h = byId.get(p.id) ?? (p.proposedOnly ? proposedHolding(p.id) : undefined);
      if (!h || p.synthetic || h.isLiability || p.proposed == null || p.proposed <= EPSILON) continue;
      if (!concentrationKind({ ...h, fund: isFundLike(h, recordForHolding(classifications, h)) })) continue;
      const share = (p.proposed / total) * 100;
      if (share >= CONCENTRATION_PCT)
        out.push({
          kind: "concentration",
          text: `${p.proposedOnly ? "Concentration" : "Remaining concentration"}: ${h.assetName} ${p.proposedOnly ? "would be" : "is still"} ${pct1(share)} of the investment scope after the proposal, at or above the ${CONCENTRATION_PCT}% review level for a single holding.`,
          href: PROPOSAL_HREF,
        });
    }
  }

  // 3. Allocation targets: classes further from the advisor's target than the documented tolerance, after the proposal.
  const off = desk.rows.filter((r) => r.targetPct != null && r.proposedPct != null && Math.abs(r.proposedPct - r.targetPct) > TARGET_ALIGNMENT_TOLERANCE_PTS + 1e-9);
  if (off.length)
    out.push({
      kind: "targets",
      text: `Allocation targets: after the proposal, ${list(off.map((r) => `${r.label} ${pct1(r.proposedPct!)} against a ${pct1(r.targetPct!)} target`))} (more than ${TARGET_ALIGNMENT_TOLERANCE_PTS.toFixed(1)} point from target).`,
      href: PROPOSAL_HREF,
    });

  // 4. Stale valuations in the scope: a value or an exchange rate older than Stratovell's policy.
  const inScope = holdings.filter((h) => scope.has(h.accountId) && !h.isLiability);
  const now = fx.now ?? new Date();
  const stale = inScope.filter((h) => isStaleValue(h) || !!staleRateLeg(h, now));
  if (stale.length)
    out.push({
      kind: "valuation",
      text: `${stale.length} value${stale.length === 1 ? " in the scope is" : "s in the scope are"} older than Stratovell's valuation policy (${MARKET_STALE_DAYS} days for market-priced holdings, ${PRIVATE_STALE_DAYS} for privately valued ones, 7 days for an exchange rate): ${list(stale.map((h) => `${h.assetName} (valued ${h.valuationDate ?? "on no recorded date"})`))}. The proposal's figures rest on them.`,
      href: HOLDINGS_HREF,
    });

  // 5. Assumptions: manual valuations, and a withdrawal funded only once trades are placed or by the advisor's note.
  const manual = inScope.filter((h) => resolveValuation(h).source.kind === "manual_valuation");
  if (manual.length)
    out.push({ kind: "assumption", text: `${manual.length} value${manual.length === 1 ? " is a manual valuation" : "s are manual valuations"}, not statement or market prices: ${list(manual.map((h) => h.assetName))}.`, href: HOLDINGS_HREF });
  if (input.client) {
    const plan = liquidityPlan({ client: input.client, accounts, holdings, draft, others: input.others, fxRates: fx.rates, desk });
    const f = plan.status === "planned" ? plan.funding : null;
    const recordedText = (r: number | null, cur: CurrencyCode) => (r == null ? "not known" : money(r, cur));
    if (f && f.state === "funded" && f.basis !== "recorded" && f.reserve > 0)
      out.push({
        kind: "assumption",
        text: `The withdrawal is funded only once the approved trades are placed: recorded eligible cash today is ${recordedText(f.recorded, f.currency)}, below the ${money(f.reserve, f.currency)} reserve.`,
        href: LIQUIDITY_HREF,
      });
    // Independent review of bdb9512: a reserve covering only part of the withdrawal. The trades fund the reserve, not the
    // withdrawal, and the rest of the withdrawal is an open point of its own.
    if (f && f.state === "partial" && plan.status === "planned") {
      if (f.basis !== "recorded" && f.reserve > 0)
        out.push({
          kind: "assumption",
          text: `The ${money(f.reserve, f.reserveCurrency)} reserve is funded only once the approved trades are placed: recorded eligible cash today is ${recordedText(f.recorded, f.reserveCurrency)}, below that reserve.`,
          href: LIQUIDITY_HREF,
        });
      const w = plan.withdrawal;
      const of = `${f.reserve > 0 ? "The other " : "The "}${money(f.uncovered, f.currency)} of the ${money(f.currency === w.currency ? w.amount : w.reporting, f.currency)} withdrawal`;
      out.push({ kind: "assumption", text: f.noted ? `${of} relies on your funding note, not on recorded cash.` : `${of} has no recorded funding.`, href: LIQUIDITY_HREF });
    }
  }

  // 6. Implementation dependencies: purchases in an account that its current cash can't pay for without its own sales.
  for (const id of scope) {
    const lines = desk.positions.filter((p) => p.accountId === id && p.assetClass !== "cash" && p.current != null && p.proposed != null);
    const bought = lines.reduce((a, p) => a + Math.max(0, p.proposed! - p.current!), 0);
    const soldHere = lines.reduce((a, p) => a + Math.max(0, p.current! - p.proposed!), 0);
    const cash = desk.cash.find((c) => c.accountId === id);
    if (bought > EPSILON && soldHere > EPSILON && cash && bought > cash.current + EPSILON)
      out.push({ kind: "dependency", text: `Purchases in ${cash.accountName} are paid for with the proceeds of its sales, so the sales must be placed first.`, href: PROPOSAL_HREF });
  }
  // 7. PR214_CORRECTIONS.md finding 5: a rationale statement that the records contradict. Two narrow checks, on the
  // approved actions' own rationale (advisor- or Claude-written alike): a sale said to realize a gain or loss when no
  // cost basis is recorded, and a holding called the largest when another holding in the scope is larger. The
  // rationale is never changed: the advisor reads the point and decides whether to edit it.
  out.push(...rationaleChecks(applied, byId, desk));
  return out;
}

const GAIN_OR_LOSS = /\breali[sz](?:e|es|ed|ing)\b[^.]*\b(?:gain|loss)(?:es)?\b|\b(?:gain|loss)\b[^.]*\b(?:will be|is|are) reali[sz]ed\b/i;
// "Largest" said of the holding as a whole; a claim qualified to a kind of holding (single-company, single-stock,
// individual, direct) is a narrower statement this check can't read, so it is left alone.
const LARGEST = /\blargest\b(?![\s-]+(?:single[\s-]+(?:company|stock|security|issuer)|individual|direct|company|stock|equity))(?:\s+single)?\s+(?:exposure|holding|position|investment)\b/i;

function rationaleChecks(applied: readonly Recommendation[], byId: ReadonlyMap<string, NormalizedHolding>, desk: DeskResult): ApprovalUncertainty[] {
  const out: ApprovalUncertainty[] = [];
  const total = desk.totals.current;
  const lines = desk.positions.filter((p) => !p.synthetic && !p.proposedOnly && p.assetClass !== "cash" && p.current != null);
  for (const r of applied) {
    const text = r.rationale ?? "";
    const h = r.relatedHoldingId ? byId.get(r.relatedHoldingId) : undefined;
    if (!text || !h) continue;
    const title = `“${r.title}”`;
    if (GAIN_OR_LOSS.test(text) && costBasisStatus(h).status !== "recorded")
      out.push({ kind: "statement", text: `Rationale check: ${title} says the sale realizes a gain, but no cost basis is recorded for ${h.assetName}, so a gain or loss can't be stated.`, href: HOLDINGS_HREF });
    if (LARGEST.test(text) && total > 0 && desk.unvalued.length === 0) {
      const own = lines.find((p) => p.id === h.id);
      const largest = lines.reduce<(typeof lines)[number] | null>((a, p) => (a == null || p.current! > a.current! ? p : a), null);
      if (own && largest && largest.id !== own.id && largest.current! > own.current! + EPSILON)
        out.push({
          kind: "statement",
          text: `Rationale check: ${title} calls ${h.assetName} the largest holding, but ${largest.name} is larger in the investment scope (${pct1((largest.current! / total) * 100)} against ${pct1((own.current! / total) * 100)}).`,
          href: PROPOSAL_HREF,
        });
    }
  }
  return out;
}
