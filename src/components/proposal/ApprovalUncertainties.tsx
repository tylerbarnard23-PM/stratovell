import * as React from "react";
import Link from "next/link";
import { READINESS_IS_NOT_SUITABILITY, type ApprovalUncertainty } from "@/engines/approvalUncertainties";

// ACCEPTANCE_CORRECTIONS.md finding 4: the open points an approval would carry, shown wherever a version is approved
// (the Approve version dialog in Proposal and the approval card on Deliver), with what readiness does and doesn't mean.
// Informational: it never enables or blocks approval.

const LABEL: Record<ApprovalUncertainty["kind"], string> = {
  tax: "Tax",
  concentration: "Concentration",
  targets: "Targets",
  valuation: "Valuations",
  assumption: "Assumption",
  dependency: "Implementation",
  statement: "Rationale check",
};

export function ApprovalUncertaintiesList({ items, className }: { items: ApprovalUncertainty[]; className?: string }) {
  return (
    <section aria-label="Open points this approval doesn't settle" className={className} data-testid="approval-uncertainties">
      <p className="text-[13px] font-medium text-ink-900">
        {items.length ? `Open points this approval doesn't settle (${items.length})` : "No open points found in the records"}
      </p>
      {items.length > 0 && (
        <ul className="mt-1.5 space-y-1.5 text-[13px] text-ink-800">
          {items.map((x, i) => (
            <li key={i} className="rounded-md bg-warning-50 px-3 py-2 ring-1 ring-inset ring-warning-500/30" data-testid="approval-uncertainty" data-kind={x.kind}>
              <span className="font-medium">{LABEL[x.kind]}:</span> {x.text.replace(/^(?:Tax|Rationale check): /, "")}{" "}
              <Link href={x.href} className="whitespace-nowrap font-medium text-navy-700 hover:underline">
                Review
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[12px] text-ink-600" data-testid="readiness-not-suitability">
        {READINESS_IS_NOT_SUITABILITY}
      </p>
    </section>
  );
}
