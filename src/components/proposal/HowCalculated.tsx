import * as React from "react";
import type { ScopeExplanation } from "@/engines/calculationExplain";

// "How calculated" for one comparison table (docs/FINANCIAL_CALCULATION_STANDARD.md §5). Closed until asked for; it
// lays out engines/calculationExplain's text, which formats the comparison engine's own figures and adds none.

export function HowCalculated({ explanation }: { explanation: ScopeExplanation }) {
  if (explanation.explanations.length === 0) return null;
  const { columns } = explanation;
  return (
    <details className="group mt-2 text-[12px] text-ink-700" data-testid="sc-how-calculated">
      <summary className="inline-flex cursor-pointer items-center gap-1 text-navy-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600">
        How these figures are calculated
      </summary>
      <div className="mt-2 space-y-4 rounded-md border border-ink-100 bg-ink-50/40 px-4 py-3">
        {explanation.explanations.map((e) => (
          <section key={e.key} aria-labelledby={`hc-${explanation.scopeKey}-${e.key}`} data-explanation={e.key}>
            <h3 id={`hc-${explanation.scopeKey}-${e.key}`} className="text-[13px] font-semibold text-ink-900">
              {e.title}
            </h3>
            <p className="mt-0.5 max-w-[78ch] leading-relaxed text-ink-700">{e.formula}</p>
            {e.rows.length > 0 && (
              <div className="mt-1.5 overflow-x-auto" tabIndex={0} aria-label={`${e.title}: inputs and results`}>
                <table className="border-separate border-spacing-0 text-left tabular" style={{ minWidth: `${160 + columns.length * 200}px` }}>
                  <thead>
                    <tr>
                      <th scope="col" className="w-[160px] pb-1 pr-3 font-normal text-ink-500">
                        <span className="sr-only">Figure</span>
                      </th>
                      {columns.map((c) => (
                        <th key={c} scope="col" className="w-[200px] pb-1 pr-3 font-medium text-ink-600">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {e.rows.map((r) => (
                      <tr key={r.label} className="align-top">
                        <th scope="row" className="border-t border-ink-100 py-1 pr-3 font-normal text-ink-600">
                          {r.label}
                        </th>
                        {r.cells.map((cell, i) => (
                          <td key={columns[i] ?? i} className="border-t border-ink-100 py-1 pr-3 text-ink-900 [overflow-wrap:anywhere]">
                            {cell ?? <span className="text-ink-400">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {e.notes.length > 0 && (
              <ul className="mt-1.5 max-w-[78ch] list-disc space-y-0.5 pl-4 leading-relaxed text-ink-600">
                {e.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </details>
  );
}
