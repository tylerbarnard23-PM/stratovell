import type { HoldingDirection } from "@/domain/meetingContent";
import type { StoryChangeRow } from "./proposalStory";

// CLIENT_PRESENTATION.md §5.1: the figures the screen presentation shows that the meeting proposal doesn't print.
// Formula, units and missing data are documented there, with independently calculated expected values.

/**
 * The proposed change of one holding in the approved version: recommended value − current value, in the reporting
 * currency, from the story's own before and after (the version's desk). A holding with no value before is a new
 * position, one with no value after an exit. Either side unvalued: no amount, never a change of zero.
 */
export function holdingChange(row: Pick<StoryChangeRow, "before" | "after">): { amount: number | null; direction: HoldingDirection } {
  const { before, after } = row;
  if (before == null || after == null) return { amount: null, direction: "unknown" };
  const amount = after - before;
  if (Math.abs(amount) < 0.005) return { amount: 0, direction: "unchanged" };
  if (Math.abs(before) < 0.005) return { amount, direction: "new" };
  if (Math.abs(after) < 0.005) return { amount, direction: "exit" };
  return { amount, direction: amount > 0 ? "increase" : "reduction" };
}
