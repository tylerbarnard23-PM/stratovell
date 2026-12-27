import type { ClientProfile, CurrencyCode, FxRate } from "@/domain/types";
import type { DeskResult } from "./allocationDesk";
import { reviewedNeed, toReporting } from "./liquidityPlan";

// Correction C4 (ADVISOR_WORKFLOW_QUALITY.md §13): the client proposal's Liquidity section, from a version's own desk
// (its reserves after the approved actions) and the reviewed withdrawal answer, read through the liquidity plan's own
// `reviewedNeed`. Nothing is estimated: a reserve counts as set aside only up to the eligible cash the account holds
// after the proposal, and the advisor's funding note never reaches a document, so the rest is named as not set aside.

export interface ClientReserve {
  accountName: string;
  reserve: number;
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
}): ClientLiquidity {
  const { client, desk, fxRates } = input;
  const scope = new Set(desk.scope.accountIds);
  const reserves: ClientReserve[] = desk.reserves
    .filter((r) => scope.has(r.accountId) && r.reserve > 0)
    .map((r) => {
      const currency = (r.currency ?? r.reserveCurrency ?? desk.reportingCurrency) as CurrencyCode;
      const ok = r.available != null && !r.problem && !!(r.currency ?? r.reserveCurrency);
      const gap = ok ? Math.max(0, r.reserve - r.available!) : 0;
      return { accountName: r.accountName, reserve: r.reserve, currency, available: ok ? r.available : null, state: !ok ? "unchecked" : gap > 0.005 ? "short" : "held", gap, problem: r.problem ?? null };
    });

  const need = reviewedNeed(client);
  if (!need.ok) {
    const p = need.plan;
    return p.status === "none" ? { kind: "none", reserves } : { kind: "unchecked", reason: "reason" in p ? p.reason : "The withdrawal can't be checked.", reserves };
  }
  const { amount, currency } = need;
  const timing = need.timing;
  let setAside: number | null = 0;
  for (const r of reserves) {
    if (r.state === "unchecked" || setAside == null) {
      setAside = null;
      continue;
    }
    const cash = Math.min(r.reserve, r.available!);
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
