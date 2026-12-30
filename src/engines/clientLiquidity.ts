import type { Account, ClientProfile, CurrencyCode, FxRate, Holding, WorkingDraft } from "@/domain/types";
import type { DeskResult } from "./allocationDesk";
import { liquidityConfirmation, reviewedNeed, toReporting } from "./liquidityPlan";

// Correction C4 (ADVISOR_WORKFLOW_QUALITY.md §13): the client proposal's Liquidity section, from a version's own desk
// (its reserves after the approved actions) and the reviewed withdrawal answer, read through the liquidity plan's own
// `reviewedNeed`. Nothing is estimated: a reserve counts as set aside only up to the eligible cash the account holds
// after the proposal, and the advisor's funding note never reaches a document, so the rest is named as not set aside.

/**
 * Codex on 881aa49: the reserve the advisor confirmed for the planned withdrawal (`workingDraft.liquidity`), only while
 * it is current. An executive-v2 version freezes it (`SnapshotInputs.withdrawalReserve`); the account's own reserve,
 * and the advisor's funding note, are never part of it.
 */
export interface WithdrawalReserve {
  accountId: string;
  reserve: number;
  currency: CurrencyCode;
}

/** The draft's confirmed withdrawal reserve, or null when none is confirmed or the confirmation is no longer current. */
export function currentWithdrawalReserve(input: { client: ClientProfile; accounts: Account[]; holdings: Holding[]; draft: WorkingDraft; others?: Pick<WorkingDraft, "liquidity">[] }): WithdrawalReserve | null {
  const c = input.draft.liquidity;
  if (!c || liquidityConfirmation(input.client, input.accounts, input.draft, input.holdings, input.others ?? []) !== "confirmed") return null;
  return { accountId: c.accountId, reserve: c.reserve, currency: c.currency };
}

export interface ClientReserve {
  accountId: string;
  accountName: string;
  reserve: number;
  /** Codex on 881aa49: the part of `reserve` confirmed for the withdrawal (0 when none), and the account's own rest. */
  withdrawal: number;
  own: number;
  currency: CurrencyCode;
  /** The account's eligible cash after the proposal, or null when it can't be valued. */
  available: number | null;
  state: "held" | "short" | "unchecked";
  /** How far the cash is below the reserve (0 when held). */
  gap: number;
  problem: string | null;
}

export type ClientLiquidity =
  | { kind: "none"; reserves: ClientReserve[] }
  | { kind: "unchecked"; reason: string; reserves: ClientReserve[] }
  | {
      kind: "planned";
      amount: number;
      currency: CurrencyCode;
      timing: string;
      reserves: ClientReserve[];
      /** full: the cash set aside covers the withdrawal; partial: some of it; none: no cash set aside; unknown: a reserve can't be checked. */
      coverage: "full" | "partial" | "none" | "unknown";
      /** In the withdrawal's currency; null when a reserve can't be converted or checked. */
      setAside: number | null;
      uncovered: number | null;
    };

export function clientLiquidity(input: {
  client: ClientProfile;
  desk: Pick<DeskResult, "reportingCurrency" | "reserves" | "scope">;
  fxRates: FxRate[];
  /** Codex on 881aa49: the confirmed withdrawal reserve (a version's frozen one); absent or null: none is confirmed. */
  withdrawalReserve?: WithdrawalReserve | null;
}): ClientLiquidity {
  const { client, desk, fxRates } = input;
  const wr = input.withdrawalReserve ?? null;
  const scope = new Set(desk.scope.accountIds);
  const reserves: ClientReserve[] = desk.reserves
    .filter((r) => scope.has(r.accountId) && r.reserve > 0)
    .map((r) => {
      const currency = (r.currency ?? r.reserveCurrency ?? desk.reportingCurrency) as CurrencyCode;
      const ok = r.available != null && !r.problem && !!(r.currency ?? r.reserveCurrency);
      const gap = ok ? Math.max(0, r.reserve - r.available!) : 0;
      // The withdrawal's part is the confirmed reserve on this account, in the reserve's own currency, up to the reserve.
      const withdrawal = wr && wr.accountId === r.accountId && (r.reserveCurrency ?? r.currency) === wr.currency ? Math.max(0, Math.min(wr.reserve, r.reserve)) : 0;
      return { accountId: r.accountId, accountName: r.accountName, reserve: r.reserve, withdrawal, own: r.reserve - withdrawal, currency, available: ok ? r.available : null, state: !ok ? "unchecked" : gap > 0.005 ? "short" : "held", gap, problem: r.problem ?? null };
    });

  const need = reviewedNeed(client);
  if (!need.ok) {
    const p = need.plan;
    return p.status === "none" ? { kind: "none", reserves } : { kind: "unchecked", reason: "reason" in p ? p.reason : "The withdrawal can't be checked.", reserves };
  }
  const { amount, currency } = need;
  const timing = need.timing;
  // Codex on 881aa49: only the withdrawal's confirmed part is set aside for it, from the cash left once the account's
  // own reserve is held. Another account's reserve, or an account's own, sets none of it aside.
  let setAside: number | null = 0;
  for (const r of reserves) {
    if (r.withdrawal <= 0.005 || setAside == null) continue;
    if (r.state === "unchecked") {
      setAside = null;
      continue;
    }
    const cash = Math.max(0, Math.min(r.withdrawal, r.available! - r.own));
    const v = r.currency === currency ? cash : (() => {
      const toBase = toReporting(cash, r.currency, desk.reportingCurrency, fxRates);
      const back = toBase && toReporting(1, currency, desk.reportingCurrency, fxRates);
      return toBase && back ? toBase.value / back.value : null;
    })();
    setAside = v == null ? null : setAside + v;
  }
  const coverage = setAside == null ? "unknown" : setAside + 0.005 >= amount ? "full" : setAside > 0.005 ? "partial" : "none";
  const uncovered = setAside == null ? null : Math.max(0, amount - setAside);
  return { kind: "planned", amount, currency, timing, reserves, coverage, setAside, uncovered };
}
