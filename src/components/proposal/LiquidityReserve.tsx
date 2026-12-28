"use client";

import * as React from "react";
import { useAtlasStore } from "@/store/useStore";
import { useNormalizedHoldings } from "@/hooks/useNormalizedHoldings";
import { useFxNow } from "@/hooks/useFxNow";
import { evaluateDesk, scopeAccountIds } from "@/engines/allocationDesk";
import { liquidityMessage, liquidityPlan, money, type LiquidityLeftOver, type LiquidityPlan } from "@/engines/liquidityPlan";
import { cashBasisCurrency } from "@/engines/recommendationLinks";
import { Button } from "@/components/ui/Button";
import { cn } from "@/utils/cn";

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 2: on Prepare, the reviewed withdrawal against the proposal's cash, the
// allocation before and after it, and the advisor's confirmation of the reserve (written to the account's existing
// funding rule). Every figure is the shared desk's; nothing is changed without Confirm, and nothing proposes a trade.

const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;

type Planned = Extract<LiquidityPlan, { status: "planned" }>;

export function LiquidityReserve() {
  const normalized = useNormalizedHoldings();
  const now = useFxNow();
  const client = useAtlasStore((s) => s.client);
  const accounts = useAtlasStore((s) => s.accounts);
  const holdings = useAtlasStore((s) => s.holdings);
  const recommendations = useAtlasStore((s) => s.recommendations);
  const draft = useAtlasStore((s) => s.workingDraft);
  const others = useAtlasStore((s) => s.alternatives);
  const fxRates = useAtlasStore((s) => s.fxRates);
  const plan = React.useMemo(() => {
    const args = { holdings: normalized.holdings, accounts, recommendations, draft, fx: { reportingCurrency: normalized.reportingCurrency, rates: fxRates, now } };
    const desk = evaluateDesk({ ...args, view: "draft" });
    return liquidityPlan({ client, accounts, holdings, draft, others, fxRates, desk, approved: evaluateDesk({ ...args, view: "approved" }) });
  }, [normalized, accounts, holdings, recommendations, draft, others, fxRates, now, client]);
  const leftOver = plan.status === "none" || plan.status === "planned" || plan.status === "unusable" ? plan.leftOver : undefined;
  if (plan.status === "none" && !leftOver) return null;
  const funding = plan.status === "planned" ? plan.funding : null;
  const warn = !!leftOver || plan.status !== "planned" || (plan.withdrawal.near && (plan.confirmation !== "confirmed" || funding?.state === "short" || funding?.state === "unchecked" || (funding?.state === "partial" && !funding.noted)));
  return (
    <>
      <dt id="liquidity" className={cn("scroll-mt-24 font-medium", warn ? "text-warning-700" : "text-ink-800")}>
        Planned withdrawal
      </dt>
      <dd className="min-w-0 space-y-2 text-ink-700" data-testid="prepare-liquidity" data-status={plan.status === "planned" ? plan.confirmation : leftOver ? "left_over" : plan.status}>
        <p data-testid="liquidity-message">{liquidityMessage(plan)}</p>
        {leftOver && <LeftOver o={leftOver} />}
        {plan.status === "planned" && (
          <>
            {plan.unvalued.length === 0 && (
              <>
                <Figures p={plan} />
                <BeforeAfter p={plan} />
              </>
            )}
            {plan.withdrawal.near && <Confirm p={plan} accounts={accounts.filter((a) => !a.isLiabilityAccount && scopeAccountIds(accounts, draft).includes(a.id))} holdings={holdings} />}
          </>
        )}
      </dd>
    </>
  );
}

/** Correction C2: a reserve kept for a withdrawal no longer asked for. Nothing changes until the advisor chooses. */
function LeftOver({ o }: { o: LiquidityLeftOver }) {
  const release = useAtlasStore((s) => s.releaseLiquidityReserve);
  const [error, setError] = React.useState<string | null>(null);
  const choose = (keep: boolean) => {
    const r = release({ keep });
    setError(r.ok ? null : r.reason);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="liquidity-left-over">
      <Button type="button" size="sm" variant="secondary" className="h-11 sm:h-8" data-testid="liquidity-release" onClick={() => choose(false)}>
        Release the {money(o.held, o.currency)} reserve
      </Button>
      <Button type="button" size="sm" variant="ghost" className="h-11 sm:h-8" data-testid="liquidity-keep" onClick={() => choose(true)}>
        Keep it as {o.accountName}&apos;s own reserve
      </Button>
      {error && (
        <p className="w-full text-[12px] text-negative-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Figures({ p }: { p: Planned }) {
  const c = p.reportingCurrency;
  const rows: [string, string, string | null][] = [[`Withdrawal, ${p.withdrawal.timingLabel}`, money(p.withdrawal.reporting, c), null]];
  if (p.targetCash) rows.push([`Cash target (${p.targetCash.pct}%)`, money(p.targetCash.amount, c), p.targetCash.shortfall > 0 ? `${money(p.targetCash.shortfall, c)} short` : null]);
  // ACCEPTANCE_CORRECTIONS.md finding 3: recorded cash today, then the draft's cash, labelled as a simulation while any
  // of its actions isn't approved.
  rows.push(["Recorded cash today", money(p.recordedCash, c), null]);
  rows.push([p.simulated ? "Draft cash (simulated, not approved)" : "Proposed cash (approved actions)", money(p.proposedCash.amount, c), p.proposedCash.shortfall > 0 ? `${money(p.proposedCash.shortfall, c)} short` : null]);
  rows.push(["Reserved on funding rules", p.reserved.amount == null ? "Can't convert" : money(p.reserved.amount, c), p.reserved.shortfall ? `${money(p.reserved.shortfall, c)} short` : null]);
  return (
    <table className="w-full max-w-md text-[12px] tabular" data-testid="liquidity-figures">
      <tbody>
        {rows.map(([label, value, gap]) => (
          <tr key={label} className="border-t border-ink-100 first:border-t-0">
            <th scope="row" className="py-1 pr-3 text-left font-normal text-ink-600">{label}</th>
            <td className="py-1 pr-3 text-right text-ink-900">{value}</td>
            <td className={cn("py-1 text-right", gap ? "text-warning-700" : "text-ink-400")}>{gap ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BeforeAfter({ p }: { p: Planned }) {
  if (!p.after.ok) {
    const short = p.after.cashShort;
    if (short == null) return null;
    return (
      <p className="text-[12px] text-ink-600" data-testid="liquidity-after">
        The proposed cash is {money(short, p.reportingCurrency)} short of the withdrawal, so the allocation after it can&apos;t be shown. Raising that cash is a
        decision for the proposal; nothing is sold here.
      </p>
    );
  }
  return (
    <table className="w-full max-w-md text-[12px] tabular" data-testid="liquidity-after">
      <caption className="pb-1 text-left text-ink-600">Proposed allocation, before and after the withdrawal is paid from cash</caption>
      <thead>
        <tr className="text-ink-500">
          <th scope="col" className="py-1 pr-3 text-left font-normal">Asset class</th>
          <th scope="col" className="py-1 pr-3 text-right font-normal">Before</th>
          <th scope="col" className="py-1 text-right font-normal">After</th>
        </tr>
      </thead>
      <tbody>
        {p.after.rows.map((r) => (
          <tr key={r.assetClass} className="border-t border-ink-100">
            <th scope="row" className="py-1 pr-3 text-left font-normal text-ink-700">{r.label}</th>
            <td className="py-1 pr-3 text-right text-ink-900">{pct(r.beforePct)}</td>
            <td className="py-1 text-right text-ink-900">{pct(r.afterPct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The account the reserve form works on: the one chosen (or saved) while the proposal still includes it, else the first
 * in-scope account with eligible cash, else the first in-scope account (Codex on d16caa8: a saved account taken out of
 * scope left the form on an account it couldn't confirm).
 */
export function reserveAccountFor(accounts: Pick<import("@/domain/types").Account, "id" | "funding">[], chosen: string): string {
  if (accounts.some((a) => a.id === chosen)) return chosen;
  return accounts.find((a) => a.funding)?.id ?? accounts[0]?.id ?? "";
}

function Confirm({ p, accounts, holdings }: { p: Planned; accounts: import("@/domain/types").Account[]; holdings: import("@/domain/types").Holding[] }) {
  const confirm = useAtlasStore((s) => s.confirmLiquidityReserve);
  const saved = useAtlasStore((s) => s.workingDraft.liquidity);
  const [editing, setEditing] = React.useState(p.confirmation !== "confirmed");
  const [chosen, setAccountId] = React.useState(saved?.accountId ?? "");
  const accountId = reserveAccountFor(accounts, chosen);
  const account = accounts.find((a) => a.id === accountId);
  const line = account?.funding ? holdings.find((h) => h.id === account.funding!.cashHoldingId) : undefined;
  const lineCurrency = line ? cashBasisCurrency(line) : null;
  // The reserve is stated in the cash line's own currency: prefilled only when the withdrawal is in that currency.
  const prefill = saved && saved.accountId === accountId ? String(saved.reserve) : lineCurrency === p.withdrawal.currency ? String(p.withdrawal.amount) : "";
  const [reserve, setReserve] = React.useState(prefill);
  const [assumptions, setAssumptions] = React.useState(saved?.assumptions ?? "");
  const [error, setError] = React.useState<string | null>(null);
  // Recomputed when the account changes and when its cash line becomes known (eligible cash confirmed just above).
  React.useEffect(() => setReserve(prefill), [accountId, lineCurrency]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editing && saved && p.confirmation === "confirmed") {
    const name = accounts.find((a) => a.id === saved.accountId)?.name ?? "the account";
    return (
      <p className="text-[12px] text-ink-700" data-testid="liquidity-confirmed">
        Confirmed: {money(saved.reserve, saved.currency)} kept as a reserve in {name}&apos;s eligible cash, for a withdrawal {p.withdrawal.timingLabel}.
        {saved.assumptions ? ` Assumptions: ${saved.assumptions}` : ""}{" "}
        <button type="button" className="font-medium text-navy-700 hover:underline" onClick={() => setEditing(true)}>
          Change
        </button>
      </p>
    );
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(reserve.replace(/,/g, ""));
    if (reserve.trim() === "" || !Number.isFinite(n)) return setError("Enter the reserve amount.");
    const r = confirm({ accountId, reserve: n, assumptions });
    if (!r.ok) return setError(r.reason);
    setError(null);
    setEditing(false);
  }
  return (
    <form onSubmit={submit} className="space-y-2 rounded-md bg-white px-3 py-2.5 ring-1 ring-inset ring-ink-100" data-testid="liquidity-confirm">
      <p className="text-[12px] text-ink-600">
        {p.confirmation === "stale" ? "The withdrawal or the reserve changed after you confirmed it. " : ""}
        Confirm the cash this proposal keeps for the withdrawal. It is saved as the account&apos;s reserve, so Claude and the desk keep that cash. Timing comes from the client&apos;s
        answer: {p.withdrawal.timingLabel}.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[12px] text-ink-700">
          <span className="block">Paid from</span>
          <select className="mt-0.5 h-11 rounded-md border border-ink-200 bg-white px-2 text-[13px] sm:h-8" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="liquidity-account">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] text-ink-700">
          <span className="block">Reserve{lineCurrency ? ` (${lineCurrency})` : ""}</span>
          <input inputMode="decimal" className="mt-0.5 h-11 w-36 rounded-md border border-ink-200 px-2 text-[13px] tabular sm:h-8" value={reserve} onChange={(e) => setReserve(e.target.value)} data-testid="liquidity-reserve" />
        </label>
      </div>
      {account && !account.funding && <p className="text-[12px] text-warning-700">Confirm {account.name}&apos;s eligible cash under Funding first; the reserve is kept in that cash line.</p>}
      <label className="block text-[12px] text-ink-700">
        <span className="block">Assumptions, or how the rest of the withdrawal is funded (optional, kept in Stratovell)</span>
        <textarea rows={2} maxLength={500} className="mt-0.5 w-full rounded-md border border-ink-200 px-2 py-1 text-[13px]" value={assumptions} onChange={(e) => setAssumptions(e.target.value)} data-testid="liquidity-assumptions" />
      </label>
      {error && (
        <p className="text-[12px] text-negative-600" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" size="sm" variant="secondary" className="h-11 sm:h-8" data-testid="liquidity-confirm-button" disabled={!account?.funding}>
        Confirm the reserve
      </Button>
    </form>
  );
}
