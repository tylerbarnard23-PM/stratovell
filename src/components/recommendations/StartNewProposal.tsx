"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { useAtlasStore } from "@/store/useStore";
import { Button } from "@/components/ui/Button";
import { newProposalPlan } from "@/engines/proposalScope";
import { Dialog } from "@/components/recommendations/ApproveVersion";

// REPEAT_PROPOSALS.md: Prepare the next proposal from the current recorded holdings, keeping every approved version as it
// is (FINAL_UI_UX_POLISH_PLAN.md 8j: the action's one name, also on Deliver and as the next step after issue).
// Offered after a version whenever the working proposal holds anything (newProposalPlan); confirming calls the store,
// which re-reads the workspace and applies the same plan. ADVISOR_WORKFLOW_QUALITY.md PR 1: the default starts from the
// recorded holdings; keeping the earlier drafts in the new proposal is an explicit choice in the confirmation. Holdings are never changed and no earlier trade is taken
// as executed: if the client carried one out, the advisor records it as a holding change from the next statement.

export interface NewProposalStarted {
  setAside: number;
  version: number;
  /** Earlier drafts left out of the new proposal (kept as records). */
  leftOut: number;
  /** Earlier drafts kept in it, by the advisor's choice. */
  kept: number;
}

export interface NewProposalOffer {
  /** A version's recommendations set aside. */
  count: number;
  version: number;
  /** Other members, which leave the proposal unless the advisor keeps them. */
  drafts: number;
}

/** What starting a new proposal would do now, or null when there's nothing to start from. */
export function useNewProposalOffer(): NewProposalOffer | null {
  const state = useAtlasStore();
  return React.useMemo(() => {
    const plan = newProposalPlan(state, "");
    return plan.ok ? { count: plan.setAside, version: plan.version, drafts: plan.leftOut } : null;
  }, [state]);
}

const recs = (n: number) => `${n} recommendation${n === 1 ? "" : "s"}`;

export function newProposalConsequence(o: NewProposalOffer, keepDrafts = false): string {
  const aside = o.count > 0 ? `Takes the ${recs(o.count)} from version ${o.version} off the working proposal and unapproves ${o.count === 1 ? "it" : "them"}. ` : "";
  const drafts =
    o.drafts > 0
      ? keepDrafts
        ? `Keeps the ${recs(o.drafts)} from earlier work in the new proposal, as you chose. `
        : `Moves the ${recs(o.drafts)} from earlier work out of the proposal; ${o.drafts === 1 ? "it stays" : "they stay"} under Earlier drafts, unchanged. `
      : "";
  const from = keepDrafts && o.drafts > 0 ? "" : "The next proposal starts from the current recorded holdings. ";
  return `${aside}${drafts}${from}Version ${o.version} and its PDFs stay exactly as approved. Holdings, targets, scope and funding rules don't change, and no earlier trade is treated as carried out.`;
}

/**
 * Codex on 0dad69d: keeping the earlier drafts is offered only when the confirmation still does something else (sets a
 * version's actions aside). With only earlier drafts in the proposal, keeping them would change nothing, so the
 * explicit way to keep them is the dismiss button, named for it.
 */
export function keepDraftsChoice(o: NewProposalOffer): { checkbox: boolean; cancelLabel: string } {
  const checkbox = o.drafts > 0 && o.count > 0;
  return { checkbox, cancelLabel: o.drafts > 0 && o.count === 0 ? "Keep working on them" : "Cancel" };
}

/**
 * Codex on 78b5b6e: the tick counts only while the checkbox is offered. After a successful preparation only earlier
 * drafts remain and the checkbox is hidden, so a tick from before is never sent (the plan would refuse it, and the
 * advisor couldn't clear it).
 */
export function keepDraftsFor(o: NewProposalOffer, chosen: boolean): boolean {
  return chosen && keepDraftsChoice(o).checkbox;
}

/** The store call, as a button with its consequence stated; used on its own (toolbar) and inside Approve version. */
export function StartNewProposalButton({
  onStarted,
  variant = "secondary",
  testId = "start-new-proposal",
  reuseDrafts = false,
}: {
  onStarted: (r: NewProposalStarted) => void;
  variant?: "primary" | "secondary";
  testId?: string;
  reuseDrafts?: boolean;
}) {
  const start = useAtlasStore((s) => s.startNewProposal);
  const [refused, setRefused] = React.useState<string | null>(null);
  return (
    <>
    {refused && (
      <p role="alert" className="basis-full text-[13px] text-negative-600" data-testid={`${testId}-refused`}>
        {refused}
      </p>
    )}
    <Button
      variant={variant}
      onClick={() => {
        const r = start({ reuseDrafts });
        if (r.ok) onStarted({ setAside: r.setAside, version: r.version, leftOut: r.leftOut, kept: r.kept });
        else setRefused(r.reason);
      }}
      iconLeft={<FilePlus2 className="h-4 w-4" />}
      className="min-h-11 sm:min-h-0"
      data-testid={testId}
    >
      Prepare the next proposal
    </Button>
    </>
  );
}

/** The toolbar action: opens a confirmation that states exactly what changes and what doesn't. */
export function StartNewProposal({ onStarted, variant = "secondary" }: { onStarted: (r: NewProposalStarted) => void; variant?: "primary" | "secondary" }) {
  const offer = useNewProposalOffer();
  const [open, setOpen] = React.useState(false);
  const [keepDrafts, setKeepDrafts] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  // 8j: Deliver's and the next step's "Prepare the next proposal" arrive with ?next=1 and open this confirmation once.
  // The address drops the flag, so a reload or Back never reopens it; nothing changes until Prepare is confirmed.
  // The next-step bar updates the address in place on this screen, so the flag is read as the address changes.
  const offered = !!offer;
  const asked = useSearchParams()?.get("next") === "1";
  React.useEffect(() => {
    if (!asked) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("next");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    if (offered) {
      setKeepDrafts(false);
      setOpen(true);
    }
  }, [asked, offered]);
  if (!offer) return null;
  const choice = keepDraftsChoice(offer);
  const keep = keepDraftsFor(offer, keepDrafts);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <Button ref={trigger} variant={variant} onClick={() => {
          setKeepDrafts(false);
          setOpen(true);
        }} iconLeft={<FilePlus2 className="h-4 w-4" />} data-testid="start-new-proposal-open">
        Prepare the next proposal
      </Button>
      {open && (
        <Dialog onClose={close} labelledBy="start-new-proposal-h">
          <h2 id="start-new-proposal-h" className="font-serif text-xl text-ink-900">
            Prepare the next proposal?
          </h2>
          <p className="mt-2 text-[14px] text-ink-700" data-testid="start-new-proposal-consequence">
            {newProposalConsequence(offer, keep)}
          </p>
          {choice.checkbox && (
            <label className="mt-3 flex items-start gap-2 text-[13px] text-ink-800">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-navy-800" checked={keepDrafts} onChange={(e) => setKeepDrafts(e.target.checked)} data-testid="start-new-proposal-keep-drafts" />
              <span>Keep the {recs(offer.drafts)} from earlier work in the new proposal</span>
            </label>
          )}
          {offer.count > 0 && <p className="mt-2 text-[12px] text-ink-500">To build on version {offer.version} instead, keep its recommendations and add to them.</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close} className="min-h-11 sm:min-h-0" data-autofocus data-testid="start-new-proposal-cancel">
              {choice.cancelLabel}
            </Button>
            <StartNewProposalButton
              variant="primary"
              reuseDrafts={keep}
              testId="start-new-proposal-confirm"
              onStarted={(r) => {
                setOpen(false);
                onStarted(r);
              }}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}

/** The notice after starting: what happened, in the same words as the action. */
export function NewProposalStartedNotice({ started, onDismiss }: { started: NewProposalStarted; onDismiss: () => void }) {
  const n = started.setAside;
  const parts = [
    n > 0 ? `${n} recommendation${n === 1 ? "" : "s"} from version ${started.version} ${n === 1 ? "was" : "were"} set aside` : "",
    started.leftOut > 0 ? `${started.leftOut} from earlier work ${started.leftOut === 1 ? "is" : "are"} kept under Earlier drafts` : "",
    started.kept > 0 ? `${started.kept} from earlier work stayed in the proposal, as you chose` : "",
  ].filter(Boolean);
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-navy-50 ring-1 ring-inset ring-navy-200 px-4 py-2.5 text-[13px] text-ink-800" data-testid="new-proposal-started">
      <span>
        <span className="font-semibold text-navy-800">{started.kept > 0 ? "New proposal started." : "New proposal started from the current recorded holdings."}</span> {parts.join("; ")}
        {parts.length ? "; " : ""}version {started.version} is unchanged. Prepare the proposal with Claude or build it yourself.
      </span>
      <button className="ml-auto text-ink-500 hover:text-ink-800" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
