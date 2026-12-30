"use client";

import * as React from "react";
import { Download } from "lucide-react";
import type { HoldingDirection, MeetingChange, MeetingContent, MeetingReserve } from "@/domain/meetingContent";
import type { ScopeExplanation } from "@/engines/calculationExplain";
import { HowCalculated } from "@/components/proposal/HowCalculated";
import { AllocationComparison } from "./AllocationComparison";

// CLIENT_PRESENTATION.md §3.3: the five sections of the screen presentation. They lay out the version's meeting
// content (src/domain/meetingContent.ts), whose sentences and figures are the meeting proposal's own; nothing here
// calculates. Words added for the screen are labels and headings only, and never state a figure.

export type PresentationDocument = "meeting_proposal" | "client_proposal";

export interface PresentationDocuments {
  download: (doc: PresentationDocument) => void;
  busy: PresentationDocument | null;
  message: { tone: "positive" | "negative"; text: string } | null;
}

const H3 = "font-serif text-[1.35rem] leading-snug text-ink-900";
const PROSE = "max-w-[68ch] text-[16px] leading-relaxed text-ink-800";

function Block({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="border-t border-ink-100 pt-6" data-testid={testId}>
      <h3 className={H3}>{title}</h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Lines({ items, testId }: { items: string[]; testId?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className={`${PROSE} list-disc space-y-1.5 pl-5`} data-testid={testId}>
      {items.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

function Details({ summary, children, testId }: { summary: string; children: React.ReactNode; testId?: string }) {
  return (
    <details className="group rounded-md border border-ink-100 bg-white" data-testid={testId}>
      <summary className="cursor-pointer list-none px-4 py-3 text-[15px] font-medium text-navy-700 hover:bg-slatey-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="border-t border-ink-100 px-4 py-3">{children}</div>
    </details>
  );
}

// ---- 1. Overview ----

export function OverviewSection({ content }: { content: MeetingContent }) {
  const { summary, objectives } = content;
  return (
    <div className="space-y-8">
      <div>
        <p className="text-[15px] text-ink-600">{content.title}</p>
        <p className="mt-1 text-[14px] text-ink-500">{content.prepared}</p>
      </div>
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-ink-100 sm:grid-cols-3" data-testid="presentation-figures">
        {[summary.scope, summary.changes, summary.withdrawal].map((f) => (
          <div key={f.label} className="bg-white px-5 py-4">
            <dt className="text-[13px] text-ink-600">{f.label}</dt>
            <dd className="mt-1 font-serif text-[1.6rem] leading-tight tabular text-ink-900">{f.value}</dd>
          </div>
        ))}
      </dl>
      <Block title={objectives.heading} testId="presentation-objectives">
        <Lines items={objectives.items} />
      </Block>
      {content.engagementNote && (
        <Block title={`A note from ${content.advisor.name}`}>
          <p className={`${PROSE} whitespace-pre-line`}>{content.engagementNote}</p>
        </Block>
      )}
      <Block title="Our recommendation" testId="presentation-recommendation">
        <p className={PROSE}>{content.recommendation}</p>
        {content.strategy.length > 0 && (
          <ul className="space-y-3">
            {content.strategy.map((g, i) => (
              <li key={i} className={PROSE}>
                <span className="font-semibold text-ink-900">{g.heading}</span>
                {g.why && <span>{` ${g.why}`}</span>}
                {g.reach && <span className="block text-ink-600">{g.reach}</span>}
              </li>
            ))}
          </ul>
        )}
      </Block>
      {content.valuation && (
        <Block title="Valuation basis">
          <p className={PROSE}>{content.valuation}</p>
          <p className="text-[14px] text-ink-600">{`Reported in ${content.reportingCurrency}.`}</p>
        </Block>
      )}
    </div>
  );
}

// ---- 2. Portfolio comparison ----

export function PortfolioSection({ content, explanation }: { content: MeetingContent; explanation: ScopeExplanation | null }) {
  const a = content.allocation;
  return (
    <div className="space-y-8">
      {a.partial && a.basis && (
        <p className="max-w-[68ch] rounded-md bg-warning-50 px-4 py-3 text-[15px] leading-relaxed text-ink-800 ring-1 ring-inset ring-warning-500/30" data-testid="presentation-partial">
          {a.basis}
        </p>
      )}
      <AllocationComparison allocation={a} />
      {a.offTarget && <p className={PROSE}>{a.offTarget}</p>}
      {(a.moves.length > 0 || a.held) && (
        <Block title="What changes in the mix">
          <Lines items={a.moves} testId="presentation-moves" />
          {a.held && <p className={PROSE}>{a.held}</p>}
        </Block>
      )}
      {content.trades && (
        <Block title="Proposed purchases, sales and cash" testId="presentation-trades">
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-ink-100 sm:grid-cols-3">
            {[
              ["Proposed purchases", content.trades.purchases],
              ["Proposed sales", content.trades.sales],
              ["Net change in cash (proposed)", content.trades.netCash],
            ].map(([label, value]) => (
              <div key={label} className="bg-white px-5 py-4">
                <dt className="text-[13px] text-ink-600">{label}</dt>
                <dd className="mt-1 text-[1.25rem] tabular text-ink-900">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="max-w-[68ch] text-[14px] leading-relaxed text-ink-600">
            Proposed purchases and sales are gross: every proposed purchase and sale of an investment in the scope, before netting; cash isn&apos;t counted as either.
            {content.trades.leftOut ? ` They leave out ${content.trades.leftOut}, swapped with no size that can be stated.` : ""}
          </p>
          <p className="text-[14px] text-ink-700" data-testid="presentation-not-executed">
            Proposed, not executed: no trade has been placed.
          </p>
        </Block>
      )}
      {a.basis && !a.partial && <p className="max-w-[68ch] text-[14px] leading-relaxed text-ink-600">{a.basis}</p>}
      {explanation && (
        <div className="text-[14px]" data-testid="presentation-how-calculated">
          <HowCalculated explanation={explanation} />
        </div>
      )}
    </div>
  );
}

// ---- 3. Recommended changes ----

const DIRECTION: Record<HoldingDirection, string> = {
  new: "Proposed new position",
  increase: "Proposed increase",
  reduction: "Proposed reduction",
  exit: "Proposed exit",
  unchanged: "Unchanged",
  unknown: "Value not available",
};

const GROUPS: { title: string; test: (c: MeetingChange) => boolean }[] = [
  { title: "New positions", test: (c) => !c.cash && c.direction === "new" },
  { title: "Increases", test: (c) => !c.cash && c.direction === "increase" },
  { title: "Reductions", test: (c) => !c.cash && c.direction === "reduction" },
  { title: "Exits", test: (c) => !c.cash && c.direction === "exit" },
  { title: "Value not available", test: (c) => !c.cash && c.direction === "unknown" },
  { title: "Unchanged in value", test: (c) => !c.cash && c.direction === "unchanged" },
  { title: "Cash", test: (c) => c.cash },
];

function ChangeRow({ c }: { c: MeetingChange }) {
  const label = c.cash ? "Proposed change in cash" : c.owed ? `${DIRECTION[c.direction]} (amount owed)` : DIRECTION[c.direction];
  return (
    <li className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-ink-100 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_9rem] sm:items-baseline" data-testid={`presentation-change-${c.id}`} data-direction={c.direction}>
      <div className="col-span-2 sm:col-span-1">
        <p className="text-[15px] font-medium text-ink-900 [overflow-wrap:anywhere]">{c.name}</p>
        <p className="text-[13px] text-ink-600">
          {c.account}
          {c.inScope === false && <span className="ml-2 rounded bg-slatey-100 px-1.5 py-0.5 text-[12px] text-ink-700">Outside the investment scope</span>}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-700">{label}</p>
      </div>
      <p className="text-[15px] tabular text-ink-700 sm:text-right">
        <span className="text-[12px] text-ink-500 sm:sr-only">Current </span>
        {c.before}
      </p>
      <p className="text-[15px] tabular text-ink-900 sm:text-right">
        <span className="text-[12px] text-ink-500 sm:sr-only">Recommended </span>
        {c.after}
      </p>
      <p className="col-span-2 text-[15px] font-semibold tabular text-ink-900 sm:col-span-1 sm:text-right">
        <span className="text-[12px] font-normal text-ink-500 sm:sr-only">Proposed change </span>
        {c.change ?? "Not available"}
      </p>
    </li>
  );
}

const rationale = (text: string) => text.replace(/^[:.]\s*/, "");

export function ChangesSection({ content }: { content: MeetingContent }) {
  const ch = content.changes;
  const outside = ch.items.some((c) => c.inScope === false);
  return (
    <div className="space-y-8">
      {ch.statement && <p className={PROSE}>{ch.statement}</p>}
      {ch.items.length > 0 && (
        <div data-testid="presentation-changes">
          <div className="hidden grid-cols-[minmax(0,1fr)_8rem_8rem_9rem] gap-x-4 pb-2 text-[13px] text-ink-600 sm:grid" aria-hidden>
            <span>Holding</span>
            <span className="text-right">Current</span>
            <span className="text-right">Recommended</span>
            <span className="text-right">Proposed change</span>
          </div>
          {GROUPS.map((g) => {
            const items = ch.items.filter(g.test);
            if (items.length === 0) return null;
            return (
              <section key={g.title} aria-label={g.title} className="mt-4 first:mt-0">
                <h3 className="pb-1 text-[14px] font-semibold text-ink-700">{g.title}</h3>
                <ul className="m-0 list-none p-0">
                  {items.map((c) => (
                    <ChangeRow key={c.id} c={c} />
                  ))}
                </ul>
              </section>
            );
          })}
          {ch.unchanged && <p className={`${PROSE} mt-4`}>{ch.unchanged}</p>}
          {outside && (
            <p className="mt-3 max-w-[68ch] text-[14px] text-ink-600">
              A line marked outside the investment scope is listed in the meeting proposal too, but isn&apos;t counted in the scope&apos;s figures.
            </p>
          )}
          <p className="mt-3 text-[14px] text-ink-700">Proposed, not executed: no trade has been placed.</p>
        </div>
      )}
      {ch.reasons.length > 0 && (
        <Block title="Why each change is recommended" testId="presentation-reasons">
          <ul className="space-y-3">
            {ch.reasons.map((r, i) => (
              <li key={i} className={PROSE}>
                <span className="font-semibold text-ink-900">{r.title}</span>
                {rationale(r.text) && <span className="block text-ink-700">{rationale(r.text)}</span>}
              </li>
            ))}
          </ul>
        </Block>
      )}
      {ch.keepReasons.length > 0 && (
        <Block title="Why the current holdings are kept">
          <Lines items={ch.keepReasons} />
        </Block>
      )}
      {ch.leftOut && <p className={PROSE}>{ch.leftOut}</p>}
      {content.implementation.length > 0 && (
        <Details summary="How the changes would be carried out" testId="presentation-implementation-details">
          <ul className="space-y-1.5 text-[15px] leading-relaxed text-ink-800">
            {content.implementation.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Details>
      )}
    </div>
  );
}

// ---- 4. Trade-offs and considerations ----

function ReserveCard({ r }: { r: MeetingReserve }) {
  const state = r.state === "held" ? "Reserve held" : r.state === "short" ? `Short by ${r.shortBy}` : "Can't be checked";
  return (
    <div className="rounded-lg border border-ink-100 bg-white px-5 py-4" data-testid="presentation-reserve">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[15px] font-medium text-ink-900">{r.account}</p>
        <p className={`text-[13px] font-medium ${r.state === "held" ? "text-positive-600" : "text-warning-600"}`}>{state}</p>
      </div>
      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1.5 text-[15px] tabular">
        <dt className="text-ink-700">Kept in cash</dt>
        <dd className="text-right text-ink-900">{r.total}</dd>
        {r.forWithdrawal && (
          <>
            <dt className="pl-4 text-ink-600">Earmarked for the planned withdrawal</dt>
            <dd className="text-right text-ink-700">{r.forWithdrawal}</dd>
          </>
        )}
        {r.own && (
          <>
            <dt className="pl-4 text-ink-600">{r.forWithdrawal ? "The account's own reserve" : "Kept as the account's reserve"}</dt>
            <dd className="text-right text-ink-700">{r.own}</dd>
          </>
        )}
        <dt className="text-ink-700">Eligible cash after the proposed changes</dt>
        <dd className="text-right text-ink-900">{r.available ?? "Not available"}</dd>
      </dl>
      {r.problem && <p className="mt-2 text-[14px] text-ink-700">{`Why it can't be checked: ${r.problem}.`}</p>}
    </div>
  );
}

export function ConsiderationsSection({ content }: { content: MeetingContent }) {
  const liq = content.liquidity;
  const risks = content.risks.filter((r) => r !== content.valuation);
  return (
    <div className="space-y-8">
      {risks.length > 0 && (
        <Block title="Risk and concentration" testId="presentation-risks">
          <Lines items={risks} />
        </Block>
      )}
      <Block title="Cash, reserves and the planned withdrawal" testId="presentation-liquidity">
        <p className={PROSE}>{liq.head}</p>
        {liq.reserves.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            {liq.reserves.map((r) => (
              <ReserveCard key={r.accountId} r={r} />
            ))}
          </div>
        )}
        {liq.coverageText && <p className={PROSE}>{liq.coverageText}</p>}
      </Block>
      <Block title="Fees" testId="presentation-fees">
        <Lines items={content.fees.lines} />
        <p className="max-w-[68ch] text-[14px] leading-relaxed text-ink-600">{content.fees.explanation}</p>
      </Block>
      <Block title="Tax" testId="presentation-tax">
        <p className={PROSE}>{content.tax}</p>
      </Block>
      {content.valuation && (
        <Block title="Valuation and currency" testId="presentation-valuation">
          <p className={PROSE}>{content.valuation}</p>
        </Block>
      )}
    </div>
  );
}

// ---- 5. Next steps and disclosures ----

export function NextStepsSection({ content, documents, backHref }: { content: MeetingContent; documents: PresentationDocuments; backHref: string }) {
  const steps = content.implementation;
  return (
    <div className="space-y-8">
      {steps.length > 0 && (
        <Block title="Proposed implementation steps" testId="presentation-steps">
          <ul className={`${PROSE} list-none space-y-2 p-0`}>
            {steps.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Block>
      )}
      {content.limitations.length > 0 && (
        <Block title="What this proposal doesn't cover or couldn't confirm" testId="presentation-limitations">
          <Lines items={content.limitations} />
        </Block>
      )}
      <Block title="Your advisor" testId="presentation-advisor">
        <p className={PROSE}>
          <span className="font-semibold text-ink-900">{content.advisor.name}</span>
          <span className="block text-ink-700">{content.advisor.firm}</span>
        </p>
        {content.advisor.contact.length > 0 && <Lines items={content.advisor.contact} />}
      </Block>
      <Block title="The approved documents" testId="presentation-documents">
        {content.blocked ? (
          // Review of 9a4b8ee, finding 2: a blocker known now is said here, with the way back to Deliver, rather than
          // found by a download the final-PDF route would refuse (it still checks every request).
          <>
            <p className="max-w-[68ch] text-[15px] leading-relaxed text-ink-700">
              {`Final documents can't be issued from ${content.version ? `approved version ${content.version.number}` : "this version"} as of ${content.blocked.checkedText}. The reason is shown at the top of the presentation. Resolve it in the workspace and approve a new version; Deliver shows what is outstanding.`}
            </p>
            <a
              href={backHref}
              className="inline-flex h-10 w-fit items-center rounded-md bg-navy-700 px-4 text-[14px] font-medium text-white hover:bg-navy-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600"
              data-testid="presentation-documents-deliver"
            >
              Go to Deliver
            </a>
          </>
        ) : (
          <>
            <p className="max-w-[68ch] text-[15px] leading-relaxed text-ink-700">
              {`Download the documents of ${content.version ? `approved version ${content.version.number}` : "this version"}, exactly as approved. Each is checked before it is produced, as in Deliver, and recorded in the version's history.`}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["meeting_proposal", "Download the meeting proposal"],
                  ["client_proposal", "Download the full client proposal"],
                ] as const
              ).map(([doc, label]) => (
                <button
                  key={doc}
                  type="button"
                  onClick={() => documents.download(doc)}
                  disabled={documents.busy !== null}
                  aria-busy={documents.busy === doc}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-ink-200 bg-white px-4 text-[14px] font-medium text-ink-900 hover:bg-slatey-50 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600"
                  data-testid={`presentation-download-${doc}`}
                >
                  <Download className="h-4 w-4" aria-hidden />
                  {documents.busy === doc ? "Preparing…" : label}
                </button>
              ))}
            </div>
            {documents.message && (
              <p
                role="status"
                className={`max-w-[68ch] rounded-md px-4 py-3 text-[14px] ring-1 ring-inset [overflow-wrap:anywhere] ${documents.message.tone === "positive" ? "bg-positive-50 text-positive-600 ring-positive-500/30" : "bg-negative-50 text-negative-600 ring-negative-500/30"}`}
                data-testid="presentation-download-message"
              >
                {documents.message.text}
              </p>
            )}
          </>
        )}
      </Block>
      <Block title="Important information" testId="presentation-disclosures">
        <p className="max-w-[68ch] text-[14px] leading-relaxed text-ink-700">{content.sampleNotice}</p>
        <div className="space-y-2">
          {content.disclosures.map((d) => (
            <Details key={d.id} summary={d.title}>
              <p className="max-w-[68ch] text-[14px] leading-relaxed text-ink-700">{d.body}</p>
            </Details>
          ))}
        </div>
      </Block>
    </div>
  );
}
