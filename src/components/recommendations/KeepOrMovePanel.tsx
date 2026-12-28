import Link from "next/link";
import { Scale } from "lucide-react";
import type { KeepOrMove, KeepOrMoveSide, ModelKind } from "@/engines/keepOrMove";
import { fundingText, money, offModelText, pct, targetText } from "@/components/recommendations/keepOrMoveText";
import { Button } from "@/components/ui/Button";

// Keep current or Move toward my model, side by side, from the Allocation desk's one evaluator with the same scope,
// targets and account funding rules (docs/roadmap/RECOMMENDATION_KEEP_OR_MOVE.md). Nothing is saved or approved here.

/**
 * ADVISOR_WORKFLOW_QUALITY.md PR 4: one compact table, current weights against the advisor's target and the weights
 * Stratovell calculates for the working draft's actions. Both columns come from the same evaluator as the two sides.
 */
function Compare({ keep, move }: { keep: KeepOrMoveSide; move: KeepOrMoveSide }) {
  const classes = [...keep.rows.map((r) => r.assetClass), ...move.rows.map((r) => r.assetClass).filter((c) => !keep.rows.some((r) => r.assetClass === c))];
  return (
    <table className="w-full max-w-xl text-[13px] tabular" data-testid="kom-compare">
      <thead>
        <tr className="text-[12px] text-ink-600">
          <th className="py-1 text-left font-medium">Asset class</th>
          <th className="py-1 text-right font-medium">Current</th>
          <th className="py-1 text-right font-medium">Target</th>
          <th className="py-1 text-right font-medium">Proposed (calculated)</th>
        </tr>
      </thead>
      <tbody>
        {classes.map((c) => {
          const k = keep.rows.find((r) => r.assetClass === c);
          const m = move.rows.find((r) => r.assetClass === c);
          const row = (k ?? m)!;
          return (
            <tr key={c} className="border-t border-ink-100" data-testid="kom-compare-row">
              <td className="py-1">{row.label}</td>
              <td className="py-1 text-right">{k ? pct(k.pct) : pct(0)}</td>
              <td className="py-1 text-right text-ink-600">{targetText(m ?? row)}</td>
              <td className="py-1 text-right font-medium text-ink-900">{m ? pct(m.pct) : pct(0)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Side({ id, title, side, cur, kind }: { id: "keep" | "move"; title: string; side: KeepOrMoveSide; cur: string; kind: ModelKind }) {
  return (
    <div className="rounded-md ring-1 ring-inset ring-ink-200 bg-white p-3 space-y-2" data-testid={`kom-${id}`} data-funded={side.funded ? "yes" : "no"} data-funding-status={side.fundingStatus}>
      <div className="text-[13px] font-semibold text-ink-900">{title}</div>
      <div className="text-[12px] text-ink-600" data-testid={`kom-${id}-actions`}>
        {side.actions.length === 0 ? "No actions." : `${side.actions.length} action${side.actions.length === 1 ? "" : "s"}: ${side.actions.map((a) => a.title).join("; ")}`}
      </div>
      <div className="text-[12px] font-medium text-ink-900" data-testid={`kom-${id}-off-model`}>
        Off your model: {offModelText(side, kind)}
      </div>
      <div className="text-[12px] text-ink-700" data-testid={`kom-${id}-cash`}>
        Cash: {side.cash.map((c) => (id === "keep" ? `${c.accountName} ${money(c.before, cur)}` : `${c.accountName} ${money(c.before, cur)} → ${money(c.after, cur)}`)).join("; ") || "none in scope"}
      </div>
      <div className={side.funded ? "text-[12px] text-ink-700" : "text-[12px] font-medium text-warning-600"} data-testid={`kom-${id}-funding`}>
        {fundingText(id, side, cur)}
      </div>
    </div>
  );
}

export function KeepOrMovePanel({ data, approvedNow, onKeepCurrent }: { data: KeepOrMove; approvedNow: string; onKeepCurrent: () => void }) {
  if (!data.hasModel) return null;
  const cur = data.reportingCurrency;
  return (
    <section aria-label="Keep current or move toward your model" className="mb-5 rounded-lg ring-1 ring-inset ring-navy-200 bg-navy-50/40 p-4 space-y-3" data-testid="keep-or-move">
      <div className="flex items-center gap-1.5 text-[14px] font-semibold text-ink-900">
        <Scale className="h-4 w-4 text-navy-600" /> Keep current or move toward your model
      </div>
      <p className="text-[12px] text-ink-600" data-testid="kom-scope">
        Same scope and funding rules on both sides: {data.scope.accounts.map((a) => a.name).join(", ") || "no accounts"}
        {data.scope.chosen ? "" : " (every account; no scope chosen yet)"}. Model and actions from the working draft “{data.draftName}”. Simulated; nothing is saved or approved here.
      </p>
      {data.model.kind !== "complete" && (
        <p className="text-[12px] font-medium text-warning-600" data-testid="kom-model">
          {data.model.kind === "partial"
            ? `Partial model: targets cover ${data.model.targetSum.toFixed(1)}% of the scope. Classes without a target aren't compared, so the overall distance isn't shown.`
            : `Targets total ${data.model.targetSum.toFixed(1)}%, more than the whole scope, so the overall distance isn't shown.`}
        </p>
      )}
      <Compare keep={data.keep} move={data.move} />
      <div className="grid gap-3 md:grid-cols-2">
        <Side id="keep" title="Keep current" side={data.keep} cur={cur} kind={data.model.kind} />
        <Side id="move" title="Move toward my model" side={data.move} cur={cur} kind={data.model.kind} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={onKeepCurrent} data-testid="kom-keep-current">
          Keep current holdings
        </Button>
        <Link href="/engagement/proposal/allocation" className="text-[13px] font-medium text-navy-700 underline underline-offset-2" data-testid="kom-open-desk">
          Open the Allocation desk
        </Link>
        <span className="text-[12px] text-ink-600" data-testid="kom-approved-now">{approvedNow}</span>
      </div>
    </section>
  );
}
