import type { Account, AssetClass, ClientProfile, CurrencyCode, FxRate, Holding, LiquidityConfirmation, WorkingDraft } from "@/domain/types";
import { answerHash, answerValue, questionStatus, TIMING_LABEL } from "./clientDiscovery";
import { resolveFxRate } from "./currencyEngine";
import { scopeAccountIds, type DeskResult } from "./allocationDesk";
import { fundingProblem } from "./recommendationLinks";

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

export type LiquidityPlan =
  | { status: "none" }
  | { status: "unreviewed"; reason: string }
  | { status: "unusable"; reason: string }
  | {
      status: "planned";
      withdrawal: { amount: number; currency: CurrencyCode; timing: Timing; timingLabel: string; reporting: number; near: boolean; rate: { pair: string; rate: number; asOf: string } | null };
      reportingCurrency: CurrencyCode;
      /** The advisor's cash target applied to the proposed scope, and how far it falls short of the withdrawal (0 when it covers it). */
      targetCash: { pct: number; amount: number; shortfall: number } | null;
      /** The proposal's cash after its actions (reporting currency). */
      proposedCash: { amount: number; shortfall: number };
      /** Reserves on the in-scope accounts' funding rules, in the reporting currency; null when one can't be converted. */
      reserved: { amount: number | null; shortfall: number | null };
      confirmation: LiquidityConfirmationStatus;
      /**
       * The confirmed reserve's own account when its eligible cash after the proposal's actions (the desk's reserve
       * figure, in the cash line's currency) is below the reserve, or null: the household's cash can cover the
       * withdrawal while that account can't hold it, and the desk then blocks approval.
       */
      reserveAccount: { accountName: string; currency: CurrencyCode; reserve: number; available: number; short: number } | null;
      /**
       * In-scope holdings the desk can't value (Codex on cb0eaf4): while any remain, the totals are partial, so the cash
       * target and the before/after allocation are withheld (`targetCash` null, `after.cashShort` null).
       */
      unvalued: { id: string; name: string }[];
      /** The proposed allocation before and after the withdrawal is taken from cash, or how much cash it lacks (null: not compared). */
      after: { ok: true; total: number; rows: LiquidityAfterRow[] } | { ok: false; cashShort: number | null };
    };

export type LiquidityConfirmationStatus = "not_needed" | "unconfirmed" | "confirmed" | "stale";

const NEAR: Timing[] = ["within_1_year", "1_to_3_years"];

/** The reviewed withdrawal answer, or why it can't be used. */
function reviewedNeed(client: ClientProfile): { ok: true; amount: number; currency: CurrencyCode; timing: Timing } | { ok: false; plan: LiquidityPlan } {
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
export function liquidityConfirmation(client: ClientProfile, accounts: Account[], draft: WorkingDraft, holdings: Holding[]): LiquidityConfirmationStatus {
  const need = reviewedNeed(client);
  if (!need.ok || !NEAR.includes(need.timing)) return "not_needed";
  const c = draft.liquidity;
  if (!c) return "unconfirmed";
  const account = accounts.find((a) => a.id === c.accountId);
  const funding = account?.funding;
  const inScope = scopeAccountIds(accounts, draft).includes(c.accountId);
  const resolves = !!account && fundingProblem(account, holdings) == null;
  const same = inScope && resolves && c.answerHash === answerHash(client, "liquidity") && c.timing === need.timing && !!funding && funding.reserve === c.reserve && funding.reserveCurrency === c.currency;
  return same ? "confirmed" : "stale";
}

function toReporting(amount: number, from: CurrencyCode, to: CurrencyCode, rates: FxRate[]) {
  if (from === to) return { value: amount, rate: null };
  const r = resolveFxRate(rates, from, to);
  return r ? { value: amount * r.rate, rate: { pair: `${from}→${to}`, rate: r.rate, asOf: r.asOf.slice(0, 10) } } : null;
}

export function liquidityPlan(input: {
  client: ClientProfile;
  accounts: Account[];
  holdings: Holding[];
  draft: WorkingDraft;
  fxRates: FxRate[];
  desk: Pick<DeskResult, "reportingCurrency" | "rows" | "totals" | "reserves" | "unvalued">;
}): LiquidityPlan {
  const { client, accounts, holdings, draft, fxRates, desk } = input;
  const need = reviewedNeed(client);
  if (!need.ok) return need.plan;
  const to = desk.reportingCurrency;
  const w = toReporting(need.amount, need.currency, to, fxRates);
  if (!w) return { status: "unusable", reason: `There is no ${need.currency}→${to} rate to compare the withdrawal with the proposal.` };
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

  return {
    status: "planned",
    withdrawal: { amount: need.amount, currency: need.currency, timing: need.timing, timingLabel: TIMING_LABEL[need.timing], reporting: due, near: NEAR.includes(need.timing), rate: w.rate },
    reportingCurrency: to,
    targetCash: targetPct == null || unvalued.length ? null : { pct: targetPct, amount: (targetPct / 100) * total, shortfall: short((targetPct / 100) * total) },
    proposedCash: { amount: proposedCash, shortfall: short(proposedCash) },
    reserved: { amount: reserved, shortfall: reserved == null ? null : short(reserved) },
    confirmation: liquidityConfirmation(client, accounts, draft, holdings),
    reserveAccount,
    unvalued,
    after,
  };
}

/** "$250,000" in US dollars, "EUR 250,000" otherwise (whole units: these are comparisons, not ledger figures). */
export function money(n: number, currency: CurrencyCode): string {
  const v = Math.round(n).toLocaleString("en-US");
  return currency === "USD" ? `$${v}` : `${currency} ${v}`;
}

/** The plan in one or two sentences, for Prepare and the share check. */
export function liquidityMessage(p: LiquidityPlan): string {
  if (p.status === "none") return "No withdrawal is planned.";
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
  } else parts.push(`The proposal holds ${money(p.proposedCash.amount, cur)} in cash${p.proposedCash.shortfall > 0 ? `, ${money(p.proposedCash.shortfall, cur)} less` : ""}.`);
  if (!w.near) parts.push("It is more than three years away, so no reserve is asked for.");
  else if (p.confirmation === "confirmed") {
    parts.push("You confirmed the reserve for it.");
    const a = p.reserveAccount;
    if (a)
      parts.push(
        `The eligible cash in ${a.accountName} is ${money(a.available, a.currency)}, ${money(a.short, a.currency)} below the ${money(a.reserve, a.currency)} reserve kept there, so the proposal can't be approved until it raises that cash in ${a.accountName} or the reserve changes.`
      );
  }
  else if (p.confirmation === "stale") parts.push("The withdrawal or the reserve changed after you confirmed it; confirm it again.");
  else parts.push("Confirm the reserve, the account it comes from and the timing.");
  return parts.join(" ");
}
