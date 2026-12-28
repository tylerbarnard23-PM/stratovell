# Genuine advisor walkthrough checklist (production release of #193, 28 December 2026)

For ChatGPT to run independently, as a genuine walkthrough in **claude.ai** of the production release of
[PR #193](https://github.com/tylerbarnard23-PM/stratovell/pull/193). Claude Code, a scripted connector client or any
other stand-in must not replace claude.ai. The scripted runs recorded in
[ADVISOR_WORKFLOW_QUALITY.md](ADVISOR_WORKFLOW_QUALITY.md) (sections 9, 14, 15 and 16) check the same workflow but are
not a substitute for this one.

**Where:** production, at `https://stratovell.vercel.app` (the legacy address `https://atlas-proposal-engine.vercel.app`
serves the same deployment). The release commit and deployment are recorded on #193. Fictional households only.

**What you need** (all in the owner's acceptance package):

- Plugin **0.1.3** (sha256 `359082f17a349c7e3d2107bb4fd20d3db4c2f12772d361984efebc8885939f05`) and the fallback
  **0.1.2** (sha256 `d8aeeecf591b07fb0e66a1eb29cb58446b0c4005971104344910018bd00d731d`). Check both checksums first.
- The two fictional Okafor statements (`okafor-brokerage.pdf`, `okafor-ira.pdf`).
- A fresh fictional household (Okafor, discovery reviewed, nothing approved) and a fictional existing household
  with version 1 issued and earlier unapproved drafts.
- The expected results and reconciliation checks (`EXPECTED_RESULTS`).

**Rules**

- Never use a real client's name, account number, address, date of birth, statement or private notes.
- Don't change client facts to make a step pass. Where a step fails, record what you saw and carry on where you can.
- Use a fresh browser profile (or a private window) for Stratovell, so the walkthrough's workspace is its own.
- For every step record: pass or fail, clicks, repeat visits to a page, recovery steps, and whether the next action
  was clear without knowing how Stratovell works.
- The connector allows **30 tool calls per share update**; leave it unchanged. Count Claude's calls per update (item 13).
- Record anything a working financial advisor would find confusing or unnecessarily difficult, even when the step
  passes.

## The 13 areas and where they are tested

| # | Area | Steps |
|---|---|---|
| 1 | First-time onboarding from statements | A1–A2 |
| 2 | Guided discovery | A3–A4 |
| 3 | Liquidity shortfall and an explicitly advisor-approved resolution | C1–C4 |
| 4 | Claude authorization and sharing | E1–E5 |
| 5 | Preflight with `check_allocation` | A8, C6 |
| 6 | Recommendations across more than one account | A9–A10 |
| 7 | Keep Microsoft, and evidence-backed revisions | A5, A11, B5 |
| 8 | Recovery from refused and partly accepted submissions | C5–C7, B4 |
| 9 | Advisor review, approval and both PDFs | A12–A15 |
| 10 | A repeat proposal that keeps historical records | B1–B7 |
| 11 | Stop sharing and access revocation | E6–E8 |
| 12 | Plugin installation, upgrade and fallback | P1–P5 |
| 13 | Connector calls per update | the call log, below |

## P. Plugin installation, upgrade and fallback (area 12)

| # | Step | Expected |
|---|---|---|
| P1 | In claude.ai, install **0.1.2** (upload the zip) and choose **Connect** | Connects at `https://stratovell.vercel.app/api/mcp`; sign-in and consent are on Stratovell's page |
| P2 | Ask Claude which Stratovell tools it has | 12 tools, including `check_allocation` (the release added it; 0.1.2's skill doesn't mention it, but the tool is listed) |
| P3 | Upgrade: remove 0.1.2, upload **0.1.3**, **Connect**, then share again from Stratovell | 0.1.3's skill names the preflight; its README links to `tylerbarnard23-PM/stratovell` |
| P4 | Run sections A to C with 0.1.3 (or one with each version, and say which) | As below |
| P5 | Fallback: remove 0.1.3, upload 0.1.2, connect and share again | 0.1.2 works as before |

## E. Claude authorization, sharing and revocation (areas 4 and 11)

| # | Step | Expected |
|---|---|---|
| E1 | Connect the plugin for the first time | Stratovell's consent page names what Claude may read; nothing is shared until the advisor shares an engagement |
| E2 | In Stratovell, share one household with Claude | The share screen lists what is shared; names, account numbers and private notes are masked |
| E3 | Ask Claude to read the household | It reads only that household, and reports the share's revision number |
| E4 | Ask Claude about a second household that wasn't shared | Claude can't see it |
| E5 | Change a client fact, then share the update | Claude reads the new revision; a decision made at the old revision is refused with a reason |
| E6 | **Stop sharing** in Stratovell | Approved versions and their PDFs are unchanged |
| E7 | Ask Claude to read the household again | Refused: the token no longer works |
| E8 | Share again | Claude works again from a new revision; nothing earlier was changed |

## A. New household from the statements (areas 1, 2, 5, 6, 7, 9)

| # | Step | Expected |
|---|---|---|
| A1 | Start a new client and upload both fictional statements | Holdings are read from the statements and reviewed; nothing is invented for missing values: the statements carry no cost basis, so it stays unknown |
| A2 | Review and save the import | Two accounts, joint brokerage and rollover IRA; currency and statement dates kept |
| A3 | Complete discovery in the guided flow, including a **$250,000 withdrawal within one year** | 12 of 12 required questions answered and reviewed; one clear next action throughout |
| A4 | Leave one required answer out, then go back to it | The outstanding list names it and takes you to that field |
| A5 | Record **Keep Microsoft** | Recorded as a security to retain; Claude sees it as binding |
| A6 | Set the advisor's 60 / 35 / 5 target and open Prepare | Prepare names the withdrawal and how far the 5% target's cash falls short (area 3, section C) |
| A7 | Share with Claude and ask for a proposal | Claude reads the share and the evidence before deciding |
| A8 | Watch for the preflight | With 0.1.3, Claude calls `check_allocation` (saves nothing) before `propose_allocation` and reports reserve or funding problems first |
| A9 | Ask for changes in **both** accounts | The draft has trade groups in the joint brokerage and in the IRA, each funded from that account |
| A10 | Return to Stratovell without reloading | The returned draft appears on its own within about 10 seconds, grouped by account and strategy |
| A11 | Check the evidence | Claude's basis cites the reviewed answers by reference; Microsoft is not sold |
| A12 | Review: "This group alone (from the recorded holdings)" against "In this proposal" | Funding, reserves, concentration, restrictions and tax unknowns are under "Before you approve"; one next action |
| A13 | Approve the version | The dialog lists what is approved, with the figures; the version is frozen with a fingerprint |
| A14 | Download the client proposal | Executive pages first; before and after allocation on the investment scope; no `[Firm]` or other placeholder; data completeness in words |
| A15 | Download the advisor record | Citations, uncertainties and the scope table; marked internal |

## B. Existing household: a repeat proposal (areas 7, 8, 10)

| # | Step | Expected |
|---|---|---|
| B1 | Restore the existing-household backup (version 1 issued, earlier unapproved drafts) | Version 1 and every earlier recommendation are present; version 1's fingerprint is `bfbbea9e1edd8558` |
| B2 | Open Review | It opens on the current proposal; status and next action are right with the older drafts present |
| B3 | **Start a new proposal** | It starts from the recorded holdings; earlier drafts move out of the proposal unchanged and stay listed |
| B4 | Revise the liquidity answer to **$150,000 within one year**, confirm the reserve, share the update | Prepare compares the revised withdrawal; a decision at the earlier revision is refused (area 8) |
| B5 | Ask Claude for a revision that relies on the new answer | Its basis cites the revised, reviewed answer |
| B6 | Approve version 2 and download both PDFs | As A13–A15 |
| B7 | Reprint version 1's PDFs | Unchanged: same fingerprint and figures as before version 2 |

## C. The shortfall: $4,019,135 household, 5% cash target, $250,000 withdrawal (areas 3, 5, 8)

Use the fresh household. Every figure is in `EXPECTED_RESULTS` and in
[ADVISOR_WORKFLOW_QUALITY.md section 14](ADVISOR_WORKFLOW_QUALITY.md#14-c5-the-okafor-shortfall-and-the-connectors-call-budget-part-2).

| # | Step | Expected |
|---|---|---|
| C1 | With the 60 / 35 / 5 target and the $250,000 withdrawal reviewed, open Prepare | "The 5% cash target comes to $200,957, $49,043 less." The first step is to confirm the reserve |
| C2 | Confirm a $250,000 reserve in the joint account | "Not funded": the joint account's eligible cash is $96,400, $153,600 short. The next action raises the cash there; it never says Approve |
| C3 | Choose **one** resolution and record why: (a) change the target to 58 / 35 / 7; (b) let Claude's decision hold more cash than the target; (c) keep $96,400 in the joint account and record a funding note for the other $153,600 | (a) "The 7% cash target comes to $281,339, enough to cover it." (b) "approving the proposal approves that departure from your target." (c) "Partly funded … relies on your funding note", never "fully funded" |
| C4 | Approve with that resolution | Stratovell shows the resolution in "Before you approve" and in the version; it is the advisor's decision, not Claude's |
| C5 | Ask Claude to submit weights that don't total 100 | Refused; nothing saved; Claude can still submit on the same update |
| C6 | Ask Claude to check a decision with a group it can't fund, using `check_allocation` | `passed_with_problems`, nothing saved |
| C7 | Then submit it | Saved with that group marked not feasible; a second decision on the same update is refused; **Ask Claude to revise** shares the same facts as a new update and Claude's corrected decision returns |

## The call log (area 13)

For each share update, record the number of Stratovell tool calls Claude made, by tool, and why the update was shared.

| Update | Reason (first share, answer changed, Ask Claude to revise …) | Reads | Simulations | `check_allocation` | `propose_allocation` | Total |
|---|---|---|---|---|---|---|

Measured in the cloud with a scripted client: 6 to 14 calls per update for the Okafor household, against the limit of
30 per update, which restarts at each update. Report any update that came within five calls of the limit.

## If something goes wrong

- A blocking defect: stop the walkthrough and report it. The owner decides any rollback
  ([section 16](ADVISOR_WORKFLOW_QUALITY.md#16-rollback-rehearsal-on-a-persisted-browser-workspace-28-december-2026)
  has the rehearsed procedure and what a rollback costs).
- If production is rolled back during the walkthrough, stop approving and issuing until the release is restored, and
  don't edit any workspace or backup to get past a refusal.
- Backups exported during the walkthrough hold versions approved on this release; older code refuses them without
  changing anything.

## What to report

- Pass or fail per step, with what was on screen when it failed.
- Clicks, repeat visits and recovery steps per household, and the call log.
- Anything confusing or unnecessarily difficult for a working financial advisor: unclear next actions, readiness that
  disagrees between Claude and Stratovell, a figure that looks inconsistent, too many steps, unclear wording.
- Competitive gaps (what other advisor platforms offer) separately from defects in what Stratovell already does.

## Known limitations going in

- Each trade group is checked on its own against reserves. When an account is already below its reserve, Claude must
  raise the difference within the group that buys there.
- Through the connector, the advisor profile and disclosures checks are judged in Stratovell, not by Claude.
- Plugin 0.1.2's skill doesn't mention `check_allocation`; 0.1.3's does.
- The client proposal opens with a short executive section, but the whole document is still about 16 to 18 pages.
- Installing a new plugin version takes four steps (remove, upload, connect, share again).
