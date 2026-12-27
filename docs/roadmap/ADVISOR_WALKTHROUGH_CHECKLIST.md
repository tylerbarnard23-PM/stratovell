# Genuine advisor walkthrough checklist (advisor workflow quality, 27 December 2026)

For ChatGPT's next genuine claude.ai walkthrough of the integrated release candidate
(`feat/advisor-workflow-quality`). This checklist is for a real Claude.ai session with the Stratovell plugin; the
scripted connector runs recorded in [ADVISOR_WORKFLOW_QUALITY.md section 9](ADVISOR_WORKFLOW_QUALITY.md#9-integrated-acceptance-27-december-2026)
are not a substitute for it.

**Before starting**

- The owner chooses the environment and approves any deployment. The release candidate needs no database migration.
- Use plugin **0.1.2** (unchanged). Plugin 0.1.3 is prepared but not built or published
  ([compatibility note](../advisor-workflow-pr3-2026-12-27/plugin-0.1.3-compatibility.txt)).
- Fictional households only: the Okafor statement set from the genuine-acceptance package and the restored Okafor
  backup with version 1 issued. Never use a real client's name, account number, address, date of birth, statement or
  private notes.
- Don't change client facts to make a step pass. Where a step fails, record what you saw and continue where you can.
- Record for every step: clicks, repeat visits to a page, recovery steps, and whether the next action was clear without
  knowing how Stratovell works. Use desktop for one household and a phone-sized window for the other, or both for both.

## A. New household from statement upload

| # | Step | Expected |
|---|---|---|
| A1 | Start a new client and upload the fictional statements | Holdings are reviewed from the statements; nothing is invented for missing values |
| A2 | Complete the discovery questionnaire, including a **$250,000 withdrawal within one year** | 12 of 12 required questions answered and reviewed; one clear next action throughout |
| A3 | Set the 60/35/5 target and open Prepare | Prepare names the withdrawal and how far the proposal's cash (or the 5% target) falls short of it |
| A4 | Confirm the reserve: funding account, amount, timing, any assumptions | The confirmation states all four. If the chosen account's own eligible cash is below the reserve, Prepare says so before any approval |
| A5 | Compare allocations before and after the withdrawal | The two are shown apart; nothing is sold and no investment is suggested by Stratovell |
| A6 | Record **Keep Microsoft** in the questionnaire | It completes in the guided flow; Claude sees Microsoft as a security to retain |
| A7 | Share with Claude and ask for a proposal | Claude reads the share, can run `check_allocation` (saves nothing) and reports reserve problems before submitting |
| A8 | Let a submission fail (for example, a group that leaves the reserve short) and have Claude correct it | The corrected decision is accepted at the same share revision: no client fact is changed to get a revision |
| A9 | Return to Stratovell without reloading | The returned draft appears on its own within about 10 seconds |
| A10 | Review: comparison table, groups by account and strategy, "This group alone (from the recorded holdings)" versus "In this proposal" | Counts say strategies and trades; funding, reserves, concentration, restrictions and tax unknowns are in "Before you approve"; one next action |
| A11 | Approve the version | The dialog lists what is approved; the version is frozen |
| A12 | Download both documents | No `[Firm]` or other bracketed placeholder; the before-and-after allocation is in the first pages; data completeness in words; "N of N required discovery questions" |
| A13 | Stop sharing | Claude's token stops working; approved versions are unchanged |

## B. Existing household with issued versions and abandoned drafts

| # | Step | Expected |
|---|---|---|
| B1 | Restore the fictional Okafor backup (version 1 issued, earlier unapproved drafts) | Version 1 and every earlier recommendation are present |
| B2 | Open Review | It opens on the current proposal; status and next action are correct with older proposals present |
| B3 | Start a new proposal | It starts from the recorded holdings, moves earlier drafts out of the proposal unchanged (still listed), and offers to reuse a draft explicitly |
| B4 | Revise the liquidity answer deliberately (for example to $150,000 within one year) and confirm the reserve | Prepare compares the revised withdrawal; if the reserve account's own cash is below the reserve it says so, with the gap |
| B5 | Have Claude submit a proposal that Stratovell saves with problems, then try a second decision on the same update | The second decision is refused and names the advisor's next step |
| B6 | Use **Ask Claude to revise** | Same facts are shared again as a new update; nothing recorded changes; Claude's corrected proposal returns without a reload |
| B7 | Approve version 2 and download both documents | As A11–A12; version 1 and its documents are byte-for-byte unchanged |
| B8 | Stop sharing | As A13 |

## C. The shortfall: $4,019,135 household, 5% cash target, $250,000 withdrawal

Use either household. The figures are in [ADVISOR_WORKFLOW_QUALITY.md section 14](ADVISOR_WORKFLOW_QUALITY.md#14-c5-the-okafor-shortfall-and-the-connectors-call-budget-part-2).

| # | Step | Expected |
|---|---|---|
| C1 | With the 60/35/5 target and the $250,000 withdrawal reviewed, open Prepare | "The 5% cash target comes to $200,957, $49,043 less." The first step is to confirm the reserve; the target and the withdrawal are unchanged |
| C2 | Confirm a $250,000 reserve in the joint account | "Not funded": the joint account's eligible cash is $96,400, $153,600 short. The next action raises the cash there; it never says Approve |
| C3 | Choose one resolution and record it: (a) change the target to 58/35/7; (b) let Claude's decision hold more cash than the target; or (c) keep $96,400 in the joint account and record a funding note for the other $153,600 | (a) "The 7% cash target comes to $281,339, enough to cover it." (b) "The proposal holds $X in cash, $Y above the 5% target … approving the proposal approves that departure from your target." (c) "Partly funded … relies on your funding note", never "fully funded" |
| C4 | Ask Claude to submit weights that don't total 100 | Refused; nothing saved; Claude can still submit on the same update |
| C5 | Ask Claude to submit a decision with one group it can't fund | Saved with that group marked not feasible; a second decision on the same update is refused; **Ask Claude to revise** shares the same facts as a new update |
| C6 | Count Claude's tool calls for the share (Claude can report them) | About 6 to 14 per update for this household; the limit is 30 per update and resets on each update |

## What to report

- Pass or fail per step, with what was on screen when it failed.
- Clicks, repeat visits and recovery steps per household and device.
- Any place where the next action was unclear, where readiness in Claude and in Stratovell disagreed, or where a figure
  looked inconsistent (for example a group's standalone effect against the proposal's total).
- Competitive gaps (features other advisor platforms offer) separately from defects in what Stratovell already does.

## Known limitations going in

- Each trade group is checked on its own against reserves. When an account is already below its reserve, Claude must
  raise the difference within the group that buys there (Stratovell's reason now says this).
- Through the connector, the advisor profile and disclosures checks are judged in Stratovell, not by Claude (Claude is
  told why, without the private details), so Stratovell can show more items to resolve than Claude reports.
- Plugin 0.1.2's skill doesn't mention `check_allocation`; Claude still sees the tool in the connector's tool list.
