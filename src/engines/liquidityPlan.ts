import type { Account, AssetClass, ClientProfile, CurrencyCode, FxRate, Holding, LiquidityConfirmation, WorkingDraft } from "@/domain/types";
import { answerHash, answerValue, questionStatus, TIMING_LABEL } from "./clientDiscovery";
import { resolveFxRate } from "./currencyEngine";
import { scopeAccountIds, type DeskResult } from "./allocationDesk";
import { fundingProblem } from "./recommendationLinks";
import { reserveStatus } from "./proposalEngine";
import { normalizeHoldings } from "./normalizationEngine";

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 2: the reviewed planned withdrawal set against the working proposal's
// cash. Every figure comes from the shared desk evaluation (target, proposed cash, reserves after the proposal's
// actions) and the FX engine; this file only compares them. The reserve the advisor confirms is the account's existing
// funding rule, so the desk and the engine enforce it as any reserve. Nothing here proposes a trade, changes a target or
// scores anything.

type Timing = LiquidityConfirmation["timing"];

export interface LiquidityAfterRow {
  assetClass: AssetClass;
  label: string;
  beforePct: number;
  afterPct: number;
}

/**
 * Correction C2: a confirmed withdrawal reserve the reviewed answer no longer asks for (no withdrawal planned, or one
 * more than three years away). Its cash is still kept on the account's funding rule; only the advisor releases it or
 * keeps it as the account's own. `held`: the part of the account's reserve that is the withdrawal's.
 */
export interface LiquidityLeftOver {
  accountId: string;
  accountName: string;
  reserve: number;
  currency: CurrencyCode;
  held: number;
}

/**
 * ACCEPTANCE_CORRECTIONS.md finding 3: what the reserve's cash rests on. "recorded": the account's recorded eligible cash
 * already holds it; "approved": only the approved actions raise it (funded once their trades are placed); "simulated":
 * only the draft's unapproved actions raise it, so nothing is funded yet.
 */
export type FundingBasis = "recorded" | "approved" | "simulated";

/** Correction C2, item 6: how the confirmed reserve funds the withdrawal. Never "funded" because an amount was typed. */
export type LiquidityFunding =
  | { state: "funded"; accountName: string; reserve: number; currency: CurrencyCode; basis: FundingBasis; recorded: number | null; after: number }
  | { state: "partial"; accountName: string; reserve: number; reserveCurrency: CurrencyCode; uncovered: number; currency: CurrencyCode; noted: boolean; basis: FundingBasis; recorded: number | null; after: number }
  | { state: "short"; accountName: string; reserve: number; available: number; gap: number; currency: CurrencyCode }
  /** Codex on 886994f: the eligible cash line resolves but can't be valued, so whether it holds the reserve is unknown. */
  | { state: "unchecked"; accountName: string; reserve: number; currency: CurrencyCode; reason: string | null };

export type LiquidityPlan =
  | { status: "none"; leftOver?: LiquidityLeftOver }
  | { status: "unreviewed"; reason: string }
  /** Codex on c7d62ee: a reserve left over is still offered when the withdrawal can't be compared (no exchange rate). */
  | { status: "unusable"; reason: string; leftOver?: LiquidityLeftOver }
  | {
      status: "planned";
      withdrawal: { amount: number; currency: CurrencyCode; timing: Timing; timingLabel: string; reporting: number; near: boolean; rate: { pair: string; rate: number; asOf: string } | null };
      reportingCurrency: CurrencyCode;
      /** The advisor's cash target applied to the proposed scope, and how far it falls short of the withdrawal (0 when it covers it). */
      targetCash: { pct: number; amount: number; shortfall: number } | null;
      /** The proposal's cash after its actions (reporting currency). */
      proposedCash: { amount: number; shortfall: number };
      /** ACCEPTANCE_CORRECTIONS.md finding 3: the scope's recorded cash today (reporting currency), before any action. */
      recordedCash: number;
      /** The figures include draft actions the advisor hasn't approved: a simulation, nothing funded by them yet. */
      simulated: boolean;
      /** Reserves on the in-scope accounts' funding rules, in the reporting currency; null when one can't be converted. */
      reserved: { amount: number | null; shortfall: number | null };
      confirmation: LiquidityConfirmationStatus;
      /**
       * The confirmed reserve's own account when its eligible cash after the proposal's actions (the desk's reserve
       * figure, in the cash line's currency) is below the reserve, or null: the household's cash can cover the
       * withdrawal while that account can't hold it, and the desk then blocks approval.
       */
      reserveAccount: { accountName: string; currency: CurrencyCode; reserve: number; available: number; short: number } | null;
      /** Correction C2: how the confirmed reserve funds the withdrawal (null unless confirmed and due within three years). */
      funding: LiquidityFunding | null;
      /** Correction C2: the confirmed account's reserve split into the withdrawal's part and its own (null when it has none of its own). */
      split: { accountName: string; currency: CurrencyCode; withdrawal: number; own: number; total: number } | null;
      /** Correction C2: a confirmation kept from when the withdrawal was nearer (confirmation "left_over"). */
      leftOver?: LiquidityLeftOver;
      /**
       * In-scope holdings the desk can't value (Codex on cb0eaf4): while any remain, the totals are partial, so the cash
       * target and the before/after allocation are withheld (`targetCash` null, `after.cashShort` null).
       */
      unvalued: { id: string; name: string }[];
      /** The proposed allocation before and after the withdrawal is taken from cash, or how much cash it lacks (null: not compared). */
      after: { ok: true; total: number; rows: LiquidityAfterRow[] } | { ok: false; cashShort: number | null };
    };

export type LiquidityConfirmationStatus = "not_needed" | "unconfirmed" | "confirmed" | "stale" | "left_over";

const NEAR: Timing[] = ["within_1_year", "1_to_3_years"];

/** The reviewed withdrawal answer, or why it can't be used. */
export function reviewedNeed(client: ClientProfile): { ok: true; amount: number; currency: CurrencyCode; timing: Timing } | { ok: false; plan: LiquidityPlan } {
  const l = answerValue(client, "liquidity");
  if (!l || l.need !== "planned") return { ok: false, plan: { status: "none" } };
  const status = questionStatus(client, "liquidity");
  if (status !== "reviewed") return { ok: false, plan: { status: "unreviewed", reason: status === "review_stale" ? "The withdrawal answer changed after your review." : "The withdrawal answer isn't reviewed yet." } };
  if (l.amount == null || !Number.isFinite(l.amount) || l.amount <= 0) return { ok: false, plan: { status: "unusable", reason: "The withdrawal amount isn't recorded." } };
  if (!l.currency) return { ok: false, plan: { status: "unusable", reason: "The withdrawal currency isn't recorded." } };
  if (!l.timing) return { ok: false, plan: { status: "unusable", reason: "The withdrawal timing isn't recorded." } };
  return { ok: true, amount: l.amount, currency: l.currency, timing: l.timing };
}

/**
 * Whether the advisor's confirmed reserve still matches: the same reviewed answer, and the account's funding rule still
 * holds the reserve that was confirmed, in an account the proposal still includes (Codex on 030a2e1: an account taken
 * out of scope no longer funds the proposal), whose eligible cash line still resolves (Codex on d16caa8: a removed or
 * reclassified cash line funds nothing, as the desk's reserve check already says). A withdrawal more than three years
 * away asks for none.
 */
export function liquidityConfirmation(client: ClientProfile, accounts: Account[], draft: WorkingDraft, holdings: Holding[], others: Pick<WorkingDraft, "liquidity">[] = []): LiquidityConfirmationStatus {
  const need = reviewedNeed(client);
  const c = draft.liquidity;
  if (!need.ok || !NEAR.includes(need.timing)) {
    // Correction C2: the reviewed answer no longer plans a withdrawal within three years, but its confirmation (and
    // the reserve it put on the account) is still there. Never released silently; an unreviewed edit changes nothing.
    const l = answerValue(client, "liquidity");
    const noLonger = !l || l.need !== "planned" || (!!l.timing && !NEAR.includes(l.timing));
    return leftOverConfirmation(draft, others) && noLonger && questionStatus(client, "liquidity") === "reviewed" ? "left_over" : "not_needed";
  }
  if (!c) return "unconfirmed";
  const account = accounts.find((a) => a.id === c.accountId);
  const funding = account?.funding;
  const inScope = scopeAccountIds(accounts, draft).includes(c.accountId);
  const resolves = !!account && fundingProblem(account, holdings) == null;
  const same = inScope && resolves && c.answerHash === answerHash(client, "liquidity") && c.timing === need.timing && !!funding && funding.reserve + 0.005 >= c.reserve && funding.reserveCurrency === c.currency;
  return same ? "confirmed" : "stale";
}

/** The part of the account's reserve that is the confirmed withdrawal's (0 when the currencies differ or none is kept). */
export function withdrawalPart(account: Pick<Account, "funding"> | undefined, c: Pick<LiquidityConfirmation, "reserve" | "currency"> | undefined): number {
  const f = account?.funding;
  return f && c && f.reserveCurrency === c.currency ? Math.max(0, Math.min(c.reserve, f.reserve)) : 0;
}

/**
 * Codex on caccd3f: alternatives share each account's reserve, and confirming in one clears another's confirmation on
 * that account. Once the withdrawal is no longer planned, the reserve left over is the one any draft still records: the
 * active draft's own first, else another alternative's. Only for a left-over reserve; a planned one is confirmed per draft.
 */
export function leftOverConfirmation(draft: Pick<WorkingDraft, "liquidity">, others: Pick<WorkingDraft, "liquidity">[] = []): LiquidityConfirmation | undefined {
  return draft.liquidity ?? others.map((d) => d.liquidity).find((c): c is LiquidityConfirmation => !!c);
}

function leftOverOf(accounts: Account[], draft: WorkingDraft, others: Pick<WorkingDraft, "liquidity">[]): LiquidityLeftOver | undefined {
  const c = leftOverConfirmation(draft, others);
  if (!c) return undefined;
  const a = accounts.find((x) => x.id === c.accountId);
  return { accountId: c.accountId, accountName: a?.name ?? "the account", reserve: c.reserve, currency: c.currency, held: withdrawalPart(a, c) };
}

export function toReporting(amount: number, from: CurrencyCode, to: CurrencyCode, rates: FxRate[]) {
  if (from === to) return { value: amount, rate: null };
  const r = resolveFxRate(rates, from, to);
  return r ? { value: amount * r.rate, rate: { pair: `${from}→${to}`, rate: r.rate, asOf: r.asOf.slice(0, 10) } } : null;
}

export function liquidityPlan(input: {
  client: ClientProfile;
  accounts: Account[];
  holdings: Holding[];
  draft: WorkingDraft;
  /** The other alternatives: they share each account's reserve, so a left-over one may be recorded there (Codex on caccd3f). */
  others?: Pick<WorkingDraft, "liquidity">[];
  fxRates: FxRate[];
  desk: Pick<DeskResult, "reportingCurrency" | "rows" | "totals" | "reserves" | "unvalued"> & Partial<Pick<DeskResult, "view" | "unapprovedInDraft">>;
  /**
   * Codex review of 9cf2515: the same evaluation with only the approved actions. When a draft desk has unapproved
   * members, the reserve is "approved" if the approved actions alone fund it; without this, it stays "simulated".
   */
  approved?: Pick<DeskResult, "reserves">;
}): LiquidityPlan {
  const { client, accounts, holdings, draft, fxRates, desk } = input;
  const others = input.others ?? [];
  const need = reviewedNeed(client);
  const conf = liquidityConfirmation(client, accounts, draft, holdings, others);
  // Releasing a left-over reserve's recorded amount from its account needs no comparison, so it is offered whatever the
  // withdrawal's state (Codex on c7d62ee).
  const leftOver = conf === "left_over" ? leftOverOf(accounts, draft, others) : undefined;
  if (!need.ok) return (need.plan.status === "none" || need.plan.status === "unusable") && leftOver ? { ...need.plan, leftOver } : need.plan;
  const to = desk.reportingCurrency;
  const w = toReporting(need.amount, need.currency, to, fxRates);
  if (!w) return { status: "unusable", reason: `There is no ${need.currency}→${to} rate to compare the withdrawal with the proposal.`, ...(leftOver ? { leftOver } : {}) };
  const due = w.value;
  const total = desk.totals.proposed;
  const cashRow = desk.rows.find((r) => r.assetClass === "cash");
  const proposedCash = cashRow?.proposed ?? 0;
  const targetPct = typeof draft.targets.cash === "number" && Number.isFinite(draft.targets.cash) ? draft.targets.cash : null;
  const short = (have: number) => Math.max(0, due - have);

  const scope = new Set(scopeAccountIds(accounts, draft));
  let reserved: number | null = 0;
  for (const r of desk.reserves) {
    if (!scope.has(r.accountId) || r.reserve === 0) continue;
    const v = r.reserveCurrency ? toReporting(r.reserve, r.reserveCurrency, to, fxRates) : null;
    reserved = v && reserved != null ? reserved + v.value : null;
  }

  const unvalued = desk.unvalued.map((u) => ({ id: u.id, name: u.name }));
  let after: Extract<LiquidityPlan, { status: "planned" }>["after"];
  const left = total - due;
  if (unvalued.length) after = { ok: false, cashShort: null };
  else if (proposedCash + 0.005 < due || left <= 0) after = { ok: false, cashShort: Math.max(0, due - proposedCash) };
  else
    after = {
      ok: true,
      total: left,
      rows: desk.rows.map((r) => {
        const amount = r.assetClass === "cash" ? r.proposed - due : r.proposed;
        return { assetClass: r.assetClass, label: r.label, beforePct: r.proposedPct ?? 0, afterPct: (amount / left) * 100 };
      }),
    };

  const held = draft.liquidity && scope.has(draft.liquidity.accountId) ? desk.reserves.find((r) => r.accountId === draft.liquidity!.accountId) : undefined;
  const cur = held?.currency ?? held?.reserveCurrency ?? null;
  const reserveAccount =
    held && cur && held.reserve > 0 && held.available != null && held.available + 0.005 < held.reserve
      ? { accountName: held.accountName, currency: cur, reserve: held.reserve, available: held.available, short: held.reserve - held.available }
      : null;

  // Correction C2, item 6: funded only when the reserve covers the withdrawal and the account's eligible cash holds it.
  const c = draft.liquidity;
  let funding: LiquidityFunding | null = null;
  let split: Extract<LiquidityPlan, { status: "planned" }>["split"] = null;
  if (conf === "confirmed" && c && NEAR.includes(need.timing)) {
    const account = accounts.find((a) => a.id === c.accountId);
    const name = account?.name ?? "the account";
    const total = account?.funding?.reserve ?? c.reserve;
    if (total - c.reserve > 0.005) split = { accountName: name, currency: c.currency, withdrawal: c.reserve, own: total - c.reserve, total };
    if (reserveAccount) funding = { state: "short", accountName: name, reserve: reserveAccount.reserve, available: reserveAccount.available, gap: reserveAccount.short, currency: reserveAccount.currency };
    // Codex on 886994f: funded needs a known eligible-cash balance; a cash line that can't be valued stays unresolved.
    else if (!held || held.available == null) funding = { state: "unchecked", accountName: name, reserve: c.reserve, currency: c.currency, reason: held?.problem ?? null };
    else {
      // In the withdrawal's own currency when the reserve is in it; otherwise both in the reporting currency.
      const same = c.currency === need.currency;
      const covered = same ? c.reserve : toReporting(c.reserve, c.currency, to, fxRates)?.value;
      if (covered != null) {
        const uncovered = (same ? need.amount : due) - covered;
        // ACCEPTANCE_CORRECTIONS.md finding 3: the account's recorded eligible cash today, against the reserve it holds.
        // Codex review of 6b97924: valued as the desk values it (a locked approved value first, in its own currency).
        const recorded = reserveStatus(normalizeHoldings(holdings, fxRates, to), accounts).find((r) => r.accountId === c.accountId)?.available ?? null;
        // Codex review of 9cf2515: whether the approved actions alone hold the reserve, not whether any member is unapproved.
        const approvedAvailable = !simulatedDesk(desk) ? held.available : input.approved?.reserves.find((r) => r.accountId === c.accountId)?.available ?? null;
        const basis: FundingBasis =
          recorded != null && recorded + 0.005 >= held.reserve ? "recorded" : approvedAvailable != null && approvedAvailable + 0.005 >= held.reserve ? "approved" : "simulated";
        const facts = { basis, recorded, after: basis === "approved" && approvedAvailable != null ? approvedAvailable : held.available };
        funding =
          uncovered > 0.005
            ? { state: "partial", accountName: name, reserve: c.reserve, reserveCurrency: c.currency, uncovered, currency: same ? need.currency : to, noted: !!c.assumptions?.trim(), ...facts }
            : { state: "funded", accountName: name, reserve: c.reserve, currency: c.currency, ...facts };
      }
    }
  }

  return {
    status: "planned",
    withdrawal: { amount: need.amount, currency: need.currency, timing: need.timing, timingLabel: TIMING_LABEL[need.timing], reporting: due, near: NEAR.includes(need.timing), rate: w.rate },
    reportingCurrency: to,
    targetCash: targetPct == null || unvalued.length ? null : { pct: targetPct, amount: (targetPct / 100) * total, shortfall: short((targetPct / 100) * total) },
    proposedCash: { amount: proposedCash, shortfall: short(proposedCash) },
    recordedCash: cashRow?.current ?? 0,
    simulated: simulatedDesk(desk),
    reserved: { amount: reserved, shortfall: reserved == null ? null : short(reserved) },
    confirmation: conf,
    reserveAccount,
    funding,
    split,
    ...(leftOver ? { leftOver } : {}),
    unvalued,
    after,
  };
}

/** The desk is the working draft with actions the advisor hasn't approved: its figures are a simulation. */
const simulatedDesk = (desk: Partial<Pick<DeskResult, "view" | "unapprovedInDraft">>) => desk.view === "draft" && (desk.unapprovedInDraft?.length ?? 0) > 0;

/** "$250,000" in US dollars, "EUR 250,000" otherwise (whole units: these are comparisons, not ledger figures). */
export function money(n: number, currency: CurrencyCode): string {
  const v = Math.round(n).toLocaleString("en-US");
  return currency === "USD" ? `$${v}` : `${currency} ${v}`;
}

/** The plan in one or two sentences, for Prepare and the share check. */
/**
 * Correction C5 (ADVISOR_WORKFLOW_QUALITY.md): the advisor's cash target is short of a near withdrawal, but the
 * proposal holds enough cash for it by holding more than the target. That is a departure from the advisor's own target,
 * said plainly so it is approved knowingly or the target is changed; it never changes the target itself.
 */
export function targetDeparture(p: LiquidityPlan): { pct: number; held: number; above: number } | null {
  if (p.status !== "planned" || !p.withdrawal.near || p.unvalued.length || !p.targetCash || p.targetCash.shortfall <= 0) return null;
  const above = p.proposedCash.amount - p.targetCash.amount;
  return above > 0.005 && p.proposedCash.shortfall <= 0 ? { pct: p.targetCash.pct, held: p.proposedCash.amount, above } : null;
}
const departureText = (d: { pct: number; held: number; above: number }, cur: CurrencyCode) =>
  `The proposal holds ${money(d.held, cur)} in cash, ${money(d.above, cur)} above the ${d.pct}% target, to cover it: approving the proposal approves that departure from your target. Or change the target.`;

/** ACCEPTANCE_CORRECTIONS.md finding 3: a funded reserve, said by what its cash rests on. */
function fundedText(f: Extract<LiquidityFunding, { state: "funded" }>): string {
  const reserve = money(f.reserve, f.currency);
  if (f.basis === "recorded") return `The withdrawal is fully funded: ${f.accountName}'s eligible cash holds the ${reserve} reserve.`;
  if (f.basis === "approved")
    return `Funded in the approved proposal: ${f.accountName}'s eligible cash after the approved actions is ${money(f.after, f.currency)}, holding the ${reserve} reserve.${f.recorded == null ? "" : ` Its recorded cash today is ${money(f.recorded, f.currency)}, so the withdrawal is funded only once those trades are placed.`}`;
  return `Not funded yet: ${f.accountName}'s recorded eligible cash is ${f.recorded == null ? "not known" : money(f.recorded, f.currency)}, below the ${reserve} reserve. ${cashBasisText(f, f.currency)}`;
}
const partlyFunded = (f: { basis: FundingBasis }) => (f.basis === "simulated" ? "Not funded yet, and only partly covered if the draft is approved" : f.basis === "approved" ? "Partly funded in the approved proposal" : "Partly funded");
function cashBasisText(f: { basis: FundingBasis; recorded: number | null; after: number }, currency: CurrencyCode): string {
  const recorded = f.recorded == null ? "" : ` (recorded today: ${money(f.recorded, currency)})`;
  return f.basis === "simulated"
    ? `With the draft's unapproved actions simulated it would be ${money(f.after, currency)}${recorded}; the withdrawal is funded only once those actions are approved and their trades placed.`
    : `After the approved actions the reserve's cash is ${money(f.after, currency)}${recorded}, funded once those trades are placed.`;
}
/**
 * Independent review of bdb9512: a reserve that covers only part of the withdrawal. What the actions fund is the
 * reserve, never the withdrawal, and the rest of the withdrawal is stated again with it: outstanding, or resting on the
 * advisor's funding note.
 */
function partialBasisText(f: Extract<LiquidityFunding, { state: "partial" }>, total: string): string {
  const recorded = f.recorded == null ? "" : ` (recorded today: ${money(f.recorded, f.reserveCurrency)})`;
  const reserve = money(f.reserve, f.reserveCurrency);
  const rest = `the other ${money(f.uncovered, f.currency)} of the ${total} withdrawal ${f.noted ? "relies on your funding note" : "has no recorded funding"}`;
  return f.basis === "simulated"
    ? `With the draft's unapproved actions simulated, the reserve's cash would be ${money(f.after, f.reserveCurrency)}${recorded}; the ${reserve} reserve is funded only once those actions are approved and their trades placed, and ${rest}.`
    : `After the approved actions the reserve's cash is ${money(f.after, f.reserveCurrency)}${recorded}: the ${reserve} reserve is funded once those trades are placed, and ${rest}.`;
}
/** The recorded eligible cash beside a reserve the actions raise: its amount today, or that it isn't known (never $0). */
const recordedToday = (recorded: number | null, currency: CurrencyCode) => (recorded == null ? "recorded cash not known" : `${money(recorded, currency)} recorded today`);
/** Before you approve: what a reserve raised by actions rests on, the approved trades still to be placed or the simulated draft. */
function reserveBasisNote(f: Extract<LiquidityFunding, { state: "partial" }>): string {
  if (f.reserve <= 0 || f.basis === "recorded") return "";
  const reserve = money(f.reserve, f.reserveCurrency);
  const today = recordedToday(f.recorded, f.reserveCurrency);
  return f.basis === "approved"
    ? ` The ${reserve} reserve is funded only once the approved trades are placed (${today}).`
    : ` The ${reserve} reserve is held only in the simulated draft (${today}) and is funded once the draft's actions are approved and their trades placed.`;
}

export function liquidityMessage(p: LiquidityPlan): string {
  if (p.status === "none") {
    const o = p.leftOver;
    return o
      ? `No withdrawal is planned now, but ${money(o.held, o.currency)} is still kept in ${o.accountName} for the one you confirmed. Release it, or keep it as the account's own reserve.`
      : "No withdrawal is planned.";
  }
  if (p.status === "unusable" && p.leftOver) {
    const o = p.leftOver;
    return `${p.reason} The ${money(o.held, o.currency)} kept in ${o.accountName} for the withdrawal you confirmed when it was nearer is still there: release it, or keep it as the account's own reserve.`;
  }
  if (p.status !== "planned") return p.reason;
  const w = p.withdrawal;
  const cur = p.reportingCurrency;
  const parts = [`A ${money(w.amount, w.currency)} withdrawal is planned ${w.timingLabel}.`];
  const n = p.unvalued.length;
  if (n)
    parts.push(
      `${n} holding${n === 1 ? "" : "s"} in the proposal ${n === 1 ? "has" : "have"} no valuation yet (${p.unvalued.map((u) => u.name).join(", ")}), so the withdrawal isn't compared with the cash target or the allocation until ${n === 1 ? "it is" : "they are"} valued.`
    );
  else if (p.targetCash) {
    const t = p.targetCash;
    parts.push(t.shortfall > 0 ? `The ${t.pct}% cash target comes to ${money(t.amount, cur)}, ${money(t.shortfall, cur)} less.` : `The ${t.pct}% cash target comes to ${money(t.amount, cur)}, enough to cover it.`);
    const d = targetDeparture(p);
    if (d) parts.push(departureText(d, cur));
  } else
    parts.push(
      // ACCEPTANCE_CORRECTIONS.md finding 3: a draft with unapproved actions is a simulation, said as one.
      `${p.simulated ? `Recorded cash today is ${money(p.recordedCash, cur)}. With the draft's unapproved actions simulated, the proposal would hold` : "The proposal holds"} ${money(p.proposedCash.amount, cur)} in cash${p.proposedCash.shortfall > 0 ? `, ${money(p.proposedCash.shortfall, cur)} less` : ""}.`
    );
  if (!w.near) {
    parts.push("It is more than three years away, so no reserve is asked for.");
    const o = p.leftOver;
    if (o) parts.push(`The ${money(o.held, o.currency)} kept in ${o.accountName} for it when it was nearer is still there: release it, or keep it as the account's own reserve.`);
  } else if (p.confirmation === "confirmed") {
    const f = p.funding;
    if (!f) parts.push("You confirmed a reserve for it, but it can't be compared with the withdrawal without an exchange rate.");
    else if (f.state === "funded") parts.push(fundedText(f));
    else if (f.state === "unchecked")
      parts.push(`Not confirmed as funded: ${f.accountName}'s eligible cash can't be valued, so whether it holds the ${money(f.reserve, f.currency)} reserve can't be checked.${f.reason ? ` ${f.reason}` : ""}`);
    else if (f.state === "short")
      parts.push(
        `Not funded: ${f.accountName}'s eligible cash is ${money(f.available, f.currency)}, ${money(f.gap, f.currency)} below the ${money(f.reserve, f.currency)} reserve kept there, so the proposal can't be approved until it raises that cash in ${f.accountName} or the reserve changes.`
      );
    else {
      const rest = `the ${f.reserve > 0 ? "other " : ""}${money(f.uncovered, f.currency)} ${f.noted ? "relies on your funding note" : "has no recorded funding"}.`;
      parts.push(f.reserve > 0 ? `${partlyFunded(f)}: the ${money(f.reserve, f.reserveCurrency)} reserve in ${f.accountName} covers part of the withdrawal; ${rest}` : `No reserve is kept for it in the proposal's accounts; ${rest}`);
      if (f.reserve > 0 && f.basis !== "recorded") parts.push(partialBasisText(f, money(f.currency === w.currency ? w.amount : w.reporting, f.currency)));
    }
    const s = p.split;
    if (s) parts.push(`${s.accountName}'s ${money(s.total, s.currency)} reserve is ${money(s.withdrawal, s.currency)} for the withdrawal and ${money(s.own, s.currency)} of its own.`);
  }
  else if (p.confirmation === "stale") parts.push("The withdrawal or the reserve changed after you confirmed it; confirm it again.");
  else parts.push("Confirm the reserve, the account it comes from and the timing.");
  return parts.join(" ");
}

/**
 * Correction C1 (ADVISOR_WORKFLOW_QUALITY.md §12): what a known reserve or liquidity requirement asks of the advisor
 * before approval, from the plan above and the shared desk's reserves (draft view: every action in the working
 * proposal). `steps` are ordered: a reserve the account's eligible cash doesn't hold comes first (the existing
 * funding_reserves gate blocks approval on it), then a trade group left out for its reserve, then the withdrawal's own
 * confirmation. The next action takes the first; the Proposal status line names it; Before you approve lists `lines`.
 * Nothing here adds or relaxes a readiness gate.
 */
export const LIQUIDITY_HREF = "/engagement/proposal#liquidity";
export const FUNDING_HREF = "/engagement/proposal/allocation#funding";
const REVIEW_HREF = "/engagement/proposal?step=review";

/**
 * ACCEPTANCE_CORRECTIONS.md finding 8: one way to resolve a reserve shortfall. raise: add or size a sale in that
 * account (the Recommendations editor); move: keep the reserve in another account; change: change the reserve itself.
 * Each only leads to the advisor's own edit: nothing is sold, moved or changed by choosing it.
 */
export interface LiquidityChoice {
  kind: "raise" | "move" | "change";
  label: string;
  href: string;
}
export interface LiquidityStep {
  label: string;
  button: string;
  href: string;
  /** The issue and its resolution in one or two sentences. */
  detail: string;
  /** Finding 8: the resolutions the advisor chooses from, where the step has more than one. */
  choices?: LiquidityChoice[];
}
/** Finding 8: where the Proposal screen lists a step's choices. */
export const RESERVE_CHOICES_HREF = "/engagement/proposal#reserve-choices";
export interface LiquidityLine {
  tone: "ok" | "warn";
  text: string;
  href: string;
}
export interface LiquidityReview {
  /** "$250,000 withdrawal within 1 year", or null when none is planned or it can't be compared yet. */
  withdrawal: string | null;
  /**
   * Codex on 2ddb0c3: "none" only when no withdrawal is planned; "unchecked" when one is planned but can't be compared
   * yet (answer not reviewed, amount or rate missing), so Before you approve never calls it absent.
   */
  planned: "none" | "unchecked" | "planned";
  steps: LiquidityStep[];
  lines: LiquidityLine[];
}

export function liquidityReview(plan: LiquidityPlan, desk: Pick<DeskResult, "reserves" | "blocked" | "scope"> & Partial<Pick<DeskResult, "view" | "unapprovedInDraft">>, draft: Pick<WorkingDraft, "liquidity">): LiquidityReview {
  const scope = new Set(desk.scope.accountIds);
  const confirmedIn = draft.liquidity?.accountId ?? null;
  const steps: LiquidityStep[] = [];
  const lines: LiquidityLine[] = [];
  const hrefFor = (accountId: string) => (accountId === confirmedIn ? LIQUIDITY_HREF : FUNDING_HREF);

  for (const r of desk.reserves) {
    if (!scope.has(r.accountId) || (r.reserve === 0 && !r.problem)) continue;
    const cur = r.currency ?? r.reserveCurrency;
    const reserve = cur ? money(r.reserve, cur) : `${Math.round(r.reserve).toLocaleString("en-US")} (currency unknown)`;
    const href = hrefFor(r.accountId);
    if (r.problem || !cur) {
      const detail = `${r.accountName}'s ${reserve} reserve has no usable eligible cash line, so it can't be checked. Choose the account's eligible cash again.`;
      steps.push({ label: `Choose ${r.accountName}'s eligible cash for its reserve`, button: "Review funding", href: FUNDING_HREF, detail });
      lines.push({ tone: "warn", text: detail, href: FUNDING_HREF });
    } else if (r.available == null) {
      const detail = `${r.accountName}'s eligible cash can't be valued, so its ${reserve} reserve can't be shown as held. Value the cash line, or choose another.`;
      steps.push({ label: `Value ${r.accountName}'s eligible cash for its ${reserve} reserve`, button: "Review funding", href: FUNDING_HREF, detail });
      lines.push({ tone: "warn", text: detail, href: FUNDING_HREF });
    } else if (r.available + 0.005 < r.reserve) {
      const gap = r.reserve - r.available;
      const fact = `${r.accountName} has ${money(r.available, cur)} of eligible cash, ${money(gap, cur)} below the ${reserve} reserve kept there.`;
      const remedy = `Raise ${money(gap, cur)} there (sales in the same trade group as its purchases), keep the reserve in an account whose cash holds it, or change the reserve.`;
      const choices: LiquidityChoice[] = [
        { kind: "raise", label: `Add a sale in ${r.accountName}`, href: "/engagement/proposal#review" },
        { kind: "move", label: "Keep the reserve in another account", href },
        { kind: "change", label: `Change the ${reserve} reserve`, href },
      ];
      steps.push({ label: `Raise ${money(gap, cur)} in ${r.accountName} for its ${reserve} reserve`, button: "Choose how to resolve it", href: RESERVE_CHOICES_HREF, detail: `${fact} ${remedy}`, choices });
      lines.push({ tone: "warn", text: `${fact} ${remedy}`, href });
    } else
      lines.push({
        tone: "ok",
        // ACCEPTANCE_CORRECTIONS.md finding 3: the draft's cash is a simulation until its actions are approved.
        text: `${r.accountName} keeps the ${reserve} reserve in its eligible cash (${money(r.available, cur)} after the ${simulatedDesk(desk) ? "draft's actions, simulated and not yet approved" : "proposal"}).`,
        href,
      });
  }

  // A trade group left out whole because it would take a held reserve below its level.
  const breached = new Set(desk.reserves.filter((r) => r.available == null || r.available + 0.005 < r.reserve || r.problem).map((r) => r.accountId));
  for (const b of desk.blocked) {
    if (!b.accountId || breached.has(b.accountId) || !/reserve/i.test(b.reason)) continue;
    const name = desk.reserves.find((r) => r.accountId === b.accountId)?.accountName ?? "its account";
    const detail = `A trade group would leave ${name}'s eligible cash below its reserve, so it is left out whole. Include enough sales in that group, or change the reserve.`;
    steps.push({ label: `Fix the trade group that would take ${name} below its reserve`, button: "Review the group", href: REVIEW_HREF, detail });
    lines.push({ tone: "warn", text: detail, href: REVIEW_HREF });
  }

  let withdrawal: string | null = null;
  // Correction C2: a reserve kept for a withdrawal no longer asked for comes first; the advisor releases or keeps it.
  const o = plan.status === "none" || plan.status === "planned" || plan.status === "unusable" ? plan.leftOver : undefined;
  if (o) {
    const r = money(o.held, o.currency);
    const why = plan.status === "none" ? "no longer planned" : plan.status === "planned" ? "now more than three years away" : "no longer needed within three years";
    const detail = `${r} is still kept in ${o.accountName} for a withdrawal ${why}. Release it, or keep it as the account's own reserve.`;
    steps.unshift({ label: `Release or keep the ${r} reserve kept for a withdrawal ${why}`, button: "Release or keep", href: LIQUIDITY_HREF, detail });
    lines.unshift({ tone: "warn", text: detail, href: LIQUIDITY_HREF });
  }
  if (plan.status === "unreviewed" || plan.status === "unusable") lines.unshift({ tone: "warn", text: plan.reason, href: LIQUIDITY_HREF });
  if (plan.status === "planned") {
    const w = plan.withdrawal;
    const amount = money(w.amount, w.currency);
    withdrawal = `${amount} withdrawal ${w.timingLabel}`;
    const d = targetDeparture(plan);
    if (d) lines.push({ tone: "warn", text: departureText(d, plan.reportingCurrency), href: "/engagement/proposal/allocation" });
    if (!w.near) lines.push({ tone: "ok", text: "It is more than three years away, so no reserve is asked for.", href: LIQUIDITY_HREF });
    else if (plan.confirmation === "unconfirmed") {
      const detail = `A ${amount} withdrawal is planned ${w.timingLabel} and no reserve is confirmed for it. Confirm the reserve, the account it comes from and the timing.`;
      steps.push({ label: `Confirm the reserve for the ${amount} withdrawal`, button: "Confirm the reserve", href: LIQUIDITY_HREF, detail });
      lines.unshift({ tone: "warn", text: detail, href: LIQUIDITY_HREF });
    } else if (plan.confirmation === "stale") {
      const detail = `The withdrawal or its reserve changed after you confirmed it. Confirm the reserve for the ${amount} withdrawal again.`;
      // A confirmation that no longer matches comes first: the reserve it wrote may be what now looks short.
      steps.unshift({ label: `Confirm the reserve for the ${amount} withdrawal again`, button: "Confirm the reserve", href: LIQUIDITY_HREF, detail });
      lines.unshift({ tone: "warn", text: detail, href: LIQUIDITY_HREF });
    } else if (plan.confirmation === "confirmed" && plan.funding) {
      const f = plan.funding;
      if (f.state === "funded")
        lines.push({
          tone: "ok",
          // ACCEPTANCE_CORRECTIONS.md finding 3: funded by recorded cash, by the approved proposal, or not yet (simulated).
          text:
            f.basis === "recorded"
              ? "The withdrawal is fully funded by that reserve."
              : f.basis === "approved"
                ? `The withdrawal is funded in the approved proposal once its trades are placed (${recordedToday(f.recorded, f.currency)}).`
                : `Not funded yet: the reserve is held only in the simulated draft (${recordedToday(f.recorded, f.currency)}). It is funded once the draft's actions are approved and their trades placed.`,
          href: LIQUIDITY_HREF,
        });
      else if (f.state === "unchecked") {
        // The account's reserve check above already names this cash line and its step; it is added here only when that
        // check didn't list the account. Either way nothing reads as funded.
        const listed = desk.reserves.some((r) => r.accountId === confirmedIn && scope.has(r.accountId) && (r.problem != null || r.available == null || !(r.currency ?? r.reserveCurrency)));
        if (!listed) {
          const detail = `${f.accountName}'s eligible cash can't be checked, so whether it holds the ${money(f.reserve, f.currency)} reserve for the ${amount} withdrawal is unknown. Choose or value the cash line under Funding.`;
          steps.push({ label: `Check ${f.accountName}'s eligible cash for the ${amount} withdrawal`, button: "Review funding", href: FUNDING_HREF, detail });
          lines.push({ tone: "warn", text: detail, href: FUNDING_HREF });
        }
      } else if (f.state === "partial") {
        const u = money(f.uncovered, f.currency);
        const of = f.reserve > 0 ? `the other ${u} of the ${amount} withdrawal` : `the ${amount} withdrawal`;
        if (f.noted) lines.push({ tone: "ok", text: `${f.reserve > 0 ? `${partlyFunded(f)}: ` : ""}${f.reserve > 0 ? `the other ${u}` : `The ${amount}`} relies on your funding note.${reserveBasisNote(f)}`, href: LIQUIDITY_HREF });
        else {
          const detail = `${f.reserve > 0 ? `${partlyFunded(f)}: the ${money(f.reserve, f.reserveCurrency)} reserve in ${f.accountName} covers part of it, and the other ${u}` : `No reserve is kept for it, and the ${u}`} has no recorded funding.${reserveBasisNote(f)} Raise the reserve, or record how the rest is funded.`;
          steps.push({ label: `Fund ${of}`, button: "Record the funding", href: LIQUIDITY_HREF, detail });
          lines.push({ tone: "warn", text: detail, href: LIQUIDITY_HREF });
        }
      }
    }
  }
  const planned = plan.status === "none" ? "none" : plan.status === "planned" ? "planned" : "unchecked";
  return { withdrawal, planned, steps, lines };
}
