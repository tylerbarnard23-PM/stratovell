"use client";

import * as React from "react";
import type { MeetingContent } from "@/domain/meetingContent";

// CLIENT_PRESENTATION.md §3.3: the allocation now and recommended by asset class, the same rows the meeting proposal's
// chart draws. Every number shown is a string the meeting proposal prints (nowText, recommendedText, the values, the
// change in points, the target); the unrounded weights are used only for bar lengths, on the same scale as the PDF.
// Each row can be chosen (pointer, keyboard or touch) to read its figures in words; a table gives them all at once.

type Row = MeetingContent["allocation"]["rows"][number];

/** Bar series colours, from the app palette: navy-500 and gold-500 pass the palette validator (contrast included). */
const CURRENT = "#2a538e";
const RECOMMENDED = "#947629";

function describe(r: Row, showTarget: boolean): string {
  const now = r.nowValue ? `${r.nowValue} (${r.nowText})` : `nothing held (${r.nowText})`;
  const rec = r.recommendedValue ? `${r.recommendedValue} (${r.recommendedText})` : `nothing held (${r.recommendedText})`;
  const target = showTarget && r.targetText ? `; target ${r.targetText}` : "";
  return `${r.label}: ${now} now, ${rec} recommended; change ${r.change}${target}.`;
}

export function AllocationComparison({ allocation }: { allocation: MeetingContent["allocation"] }) {
  const shown = allocation.rows.filter((r) => r.now > 0.0001 || r.recommended > 0.0001 || (r.target ?? 0) > 0);
  const [active, setActive] = React.useState<string | null>(null);
  const detailId = React.useId();
  if (allocation.empty) {
    return (
      <p className="rounded-md bg-warning-50 px-4 py-3 text-[15px] text-ink-800 ring-1 ring-inset ring-warning-500/30" data-testid="presentation-allocation-empty">
        {allocation.empty}
      </p>
    );
  }
  if (shown.length === 0) return null;
  // The PDF chart's scale: the largest weight or target, rounded up to the next 10 points (at least 10).
  const top = Math.max(10, Math.ceil(Math.max(...shown.flatMap((r) => [r.now, r.recommended, r.target ?? 0])) / 10) * 10);
  const at = (v: number) => `${(Math.max(0, v) / top) * 100}%`;
  const targetShown = allocation.targetShown && shown.some((r) => r.target != null);
  const current = shown.find((r) => r.label === active) ?? null;

  return (
    <figure className="m-0" data-testid="presentation-allocation">
      <figcaption className="sr-only">Allocation now and recommended, by asset class{targetShown ? ", with the recorded target" : ""}.</figcaption>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-700" aria-hidden>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-5 rounded-sm" style={{ background: CURRENT }} /> Current
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-5 rounded-sm" style={{ background: RECOMMENDED }} /> Recommended
        </span>
        {targetShown && (
          <span className="inline-flex items-center gap-2">
            <span className="h-4 w-0.5 bg-ink-900" /> Target
          </span>
        )}
      </div>
      <ul className="m-0 list-none space-y-1.5 p-0">
        {shown.map((r) => {
          const on = r.label === active;
          return (
            <li key={r.label}>
              <button
                type="button"
                aria-pressed={on}
                aria-controls={detailId}
                aria-label={describe(r, targetShown)}
                onClick={() => setActive(r.label)}
                onMouseEnter={() => setActive(r.label)}
                onFocus={() => setActive(r.label)}
                className={`group grid w-full grid-cols-1 gap-x-6 gap-y-2 rounded-md px-3 py-3 text-left transition-colors sm:grid-cols-[minmax(9rem,12rem)_1fr_7.5rem] sm:items-center ${on ? "bg-navy-50 ring-1 ring-inset ring-navy-200" : "hover:bg-slatey-50"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600`}
                data-testid={`presentation-allocation-row-${r.label}`}
              >
                <span className="text-[15px] font-medium text-ink-900">{r.label}</span>
                <span className="relative block py-0.5" aria-hidden>
                  <span className="flex items-center gap-3">
                    <span className="relative h-2.5 flex-1">
                      <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: at(r.now), background: CURRENT }} />
                    </span>
                    <span className="w-14 shrink-0 text-right text-[13px] tabular text-ink-600">{r.nowText}</span>
                  </span>
                  <span className="mt-[2px] flex items-center gap-3">
                    <span className="relative h-2.5 flex-1">
                      <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: at(r.recommended), background: RECOMMENDED }} />
                    </span>
                    <span className="w-14 shrink-0 text-right text-[13px] font-semibold tabular text-ink-900">{r.recommendedText}</span>
                  </span>
                  {targetShown && r.target != null && (
                    <span className="pointer-events-none absolute inset-y-[-4px] left-0 right-[4.25rem]">
                      <span className="absolute inset-y-0 w-0.5 bg-ink-900" style={{ left: at(r.target) }} />
                    </span>
                  )}
                </span>
                <span className="text-[15px] tabular text-ink-900 sm:text-right">
                  <span className="sr-only">Change </span>
                  {r.change}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p id={detailId} aria-live="polite" className="mt-3 min-h-[3rem] rounded-md border border-ink-100 bg-white px-4 py-3 text-[14px] leading-relaxed text-ink-700" data-testid="presentation-allocation-detail">
        {current ? describe(current, targetShown) : "Choose an asset class to read its figures."}
      </p>
      <details className="mt-3 text-[14px]">
        <summary className="cursor-pointer text-navy-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600">Show these figures as a table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[36rem] border-separate border-spacing-0 text-left tabular" data-testid="presentation-allocation-table">
            <caption className="sr-only">Allocation by asset class, current and recommended</caption>
            <thead>
              <tr className="text-[13px] text-ink-600">
                <th scope="col" className="py-2 pr-4 font-medium">Asset class</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Current</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Recommended</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Change</th>
                {targetShown && <th scope="col" className="py-2 text-right font-medium">Target</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="border-t border-ink-100 py-2 pr-4 font-normal text-ink-900">{r.label}</th>
                  <td className="border-t border-ink-100 py-2 pr-4 text-right">{r.nowValue ?? "Not held"} <span className="text-ink-500">({r.nowText})</span></td>
                  <td className="border-t border-ink-100 py-2 pr-4 text-right">{r.recommendedValue ?? "Not held"} <span className="text-ink-500">({r.recommendedText})</span></td>
                  <td className="border-t border-ink-100 py-2 pr-4 text-right">{r.change}</td>
                  {targetShown && <td className="border-t border-ink-100 py-2 text-right">{r.targetText ?? "None"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
