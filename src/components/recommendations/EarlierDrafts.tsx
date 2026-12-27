"use client";

import * as React from "react";
import { useAtlasStore } from "@/store/useStore";
import { Button } from "@/components/ui/Button";
import { earlierDrafts } from "@/engines/proposalScope";
import { exampleKind } from "@/engines/recommendationOrigin";

// ADVISOR_WORKFLOW_QUALITY.md PR 1: earlier drafts (in no proposal, unapproved, never in a version) are kept for the
// record and listed here, collapsed, under the current proposal. Adding one back takes its whole trade group and the
// strategy that explains it (reuseEarlierDrafts). Nothing here edits, approves or deletes a recommendation.

export function EarlierDrafts() {
  const recommendations = useAtlasStore((s) => s.recommendations);
  const workingDraft = useAtlasStore((s) => s.workingDraft);
  const alternatives = useAtlasStore((s) => s.alternatives);
  const snapshots = useAtlasStore((s) => s.snapshots);
  const reuse = useAtlasStore((s) => s.reuseEarlierDrafts);
  const [added, setAdded] = React.useState<number | null>(null);
  const list = React.useMemo(
    () => earlierDrafts(recommendations, [workingDraft, ...alternatives], snapshots).filter((r) => exampleKind(r) == null),
    [recommendations, workingDraft, alternatives, snapshots]
  );
  // Only once a version exists: before it, work outside the proposal is listed under All recommendations as before.
  if (snapshots.length === 0 || (list.length === 0 && added == null)) return null;
  return (
    <section className="mt-6" data-testid="earlier-drafts" aria-labelledby="earlier-drafts-heading">
      {added != null && (
        <p role="status" className="mb-2 text-[13px] text-ink-700" data-testid="earlier-drafts-added">
          Added {added} recommendation{added === 1 ? "" : "s"} back to this proposal, with {added === 1 ? "its" : "their"} trade group. Nothing is approved yet.
        </p>
      )}
      {list.length > 0 && (
        <details className="rounded-md ring-1 ring-inset ring-ink-100 bg-paper">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink-900" id="earlier-drafts-heading">
            Earlier drafts ({list.length})
            <span className="ml-2 font-normal text-[13px] text-ink-600">Not in this proposal and not counted in its figures. Kept unchanged.</span>
          </summary>
          <ul className="divide-y divide-ink-100 border-t border-ink-100">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]" data-testid="earlier-draft">
                <span className="text-ink-800">{r.title.trim() || "Untitled recommendation"}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const out = reuse([r.id]);
                    if (out.ok) setAdded(out.added);
                  }}
                >
                  Add back to this proposal
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
