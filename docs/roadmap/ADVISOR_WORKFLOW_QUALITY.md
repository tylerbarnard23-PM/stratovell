# Advisor workflow quality (27 Dec 2026)

Branch `feat/advisor-workflow-quality`, from production main `1465c3d` (PR #192's merge commit). Six focused draft PRs
target this branch; the branch itself is the integrated release candidate against `main`. Nothing here merges to
`main`, migrates production, deploys or records a video without the owner's approval.

Source: the owner's 27 Dec instruction, after a genuine claude.ai walkthrough (by ChatGPT, plugin 0.1.2, fictional
Okafor household) that reached approval and both documents only with workarounds. No walkthrough transcript is in the
repository, so every finding below was reproduced from the code, Stratovell's own engines, or the documents our 24 Dec
production acceptance issued (`$S/prod-acc/run/desktop`, fictional data). Fictional households only; nothing calls
Claude; the scripted connector client stands in where a test needs one.

## 1. Reproduction (before any change)

| # | Finding | Reproduced | Root cause |
|---|---|---|---|
| 1a | A new proposal kept 11 older unapproved recommendations; Claude refused another proposal | Yes, in code and in an existing test that pins the behaviour (`tests/engines/repeatProposal.test.ts` "keeps work that isn't in a version") | `newProposalPlan` (src/engines/proposalScope.ts) sets aside only actions frozen in an approved version. Unversioned drafts stay in `workingDraft.memberIds`; when no version action is present it refuses ("already starts from the current recorded holdings"). `proposal_baseline` then tells Claude its groups are added after "the N actions already in this proposal (0 approved)", so a 60/35/5 decision on top of them is infeasible or over-shoots and Claude declines. |
| 1b | Review screen not on the current proposal | Partly: `/recommendations` opens on the working draft only when it has members, otherwise on All (every historical action) | Default view derived from membership, not from the proposal being prepared. |
| 1c | Status and next action misleading with older proposals | Yes, in code: `shareChecks` `new_proposal` counts version actions only, so with 11 unversioned leftovers it offers nothing and the share proceeds with them | Same scope rule as 1a. |
| 2 | $250,000 withdrawal within 1 year not identified as a shortfall against 5% cash | Yes: the withdrawal reaches only the client-profile capacity fact "money needed in 3 years" (src/engines/capacityFacts.ts) and the evidence register. The desk's reserves come only from account funding rules (`fundingRule.reserve`), which the discovery answer never sets. Okafor: 5% of the 4.02M scope is about 201,000, short of 250,000 by about 49,000, shown nowhere on Prepare. | No link between the recorded liquidity objective and the funding/reserve workflow. |
| 3a | No non-writing preflight | Yes: `propose_allocation` is the only validation; a refusal saves nothing, but an accepted decision with infeasible groups becomes the share's one draft | Validation exists only on the write path. |
| 3b | Correcting a submission forces a change to client facts | Yes: after a decision the server refuses another (`already_decided`) until the advisor shares an update, and ShareStatus offers "Share the update" only when what Claude would receive changed | No "ask Claude to revise" for an unchanged share. |
| 3c | Returned proposal not shown without a reload | Yes, by design: `returnRefresh.ts` reads again only on focus, pageshow or visibility. Stratovell visible beside Claude never fires them. | No timed read while a share waits for Claude. |
| 3d | Connector readiness differs from Stratovell's | Measured in PR 3 (`tests/advisorWorkflow/readinessParity.test.ts`): yes. Through Use in Claude, "Advisor profile complete" and "Required disclosures included" fail for Claude while Stratovell passes them, on every Okafor state tested; in Stratovell AI, after version 1 and a new proposal, Claude read "None approved yet" where Stratovell says "No recommendations yet" | One evaluator, two inputs: the share blanks the advisor's identity and sends no disclosure text (by design); the in-app snapshot carried no version membership. |
| 4a | "This group alone" includes other groups | Yes: `groupPaper` (src/engines/groupPaper.ts) compares the active alternative without the group to the alternative with it, so every other group is applied on both sides; the row is the group's marginal effect, labelled as standalone | Label and baseline disagree. |
| 4b-f | Comparison, grouping by account and strategy, funding/reserve/concentration/tax clarity, recommendation vs leg counts, repeated rationale, one next action | Observed in the 24 Dec journey screens; measured before and after in PR 4 | UI organisation over existing engines. |
| 5a | Literal `[Firm]` in version 2 disclosures although a firm name shows as recorded | Yes: a fresh browser seeds the sample firm "Harbor & Pine Wealth Partners"; restoring the Okafor backup (blank firm) keeps it; readiness accepts it; `resolveFirmPlaceholder` deliberately leaves `[Firm]` for the sample firm | Placeholder policy for the sample firm reaches an issued document. |
| 5b | Before/after late in the client document | Yes: v2 client PDF (19 pages) has Before / After on page 10, after recommendations | Section order. |
| 5c | Data-quality score unexplained | Yes: "Data quality score 56" on the executive summary (page 3) and section 11 | A score without its meaning. |
| 5d | Legacy "9 of 10" wording | Yes: "9 of 10 questions answered, 9 reviewed" in the v2 client PDF and advisor record; the questionnaire counts 12 required questions | The legacy ten-question count in the documents. |
| 6a | Restored statements show zero extracted holdings | Yes: restore empties `extraction.accounts` by design (workspaceBackup.ts, "never the extracted rows"); the Statement Workbench prints "Extracted Holdings (0)" and offers "Mark verified" on reconciled, reviewed statements | Archived evidence displayed as missing rows. |
| 6b-d | Archived vs missing verification; classification review; unsupported data kept unavailable | Observed in code; addressed in PR 6 within the existing SEC SIC / advisor-category design | |

## 2. Plan: six PRs, each RED tests first, then the fix, then Codex review

**PR 1 – Proposal lifecycle.** `newProposalPlan(ws, at, { reuseDrafts })`: by default every member leaves the working
proposal (version actions set aside as today; unversioned drafts kept as recommendations, unapproved, in no draft, so
nothing is deleted). `reuseDrafts: true` keeps the unversioned drafts in the new proposal (the explicit option). Allowed
whenever the working proposal holds anything after a version, or holds leftovers a returned Claude draft did not add.
Versions, issued documents and fingerprints are untouched (byte-identical tests). Review screen defaults to the working
proposal; status, share checks and `proposal_baseline` name older work outside the proposal without counting it in.

**PR 2 – Liquidity and advisor objectives.** A pure engine `liquidityPlan(workspace)` reads the reviewed liquidity answer
(amount, currency, timing) and compares it, through the FX engine, with the reserves and eligible cash the desk already
evaluates for the working proposal. Prepare shows the requirement, the shortfall, and a confirm step where the advisor
chooses the funding account and reserve (written to the existing account `fundingRule`), with timing from the answer
and an optional assumptions note. The desk shows the allocation before and after the anticipated withdrawal (proposed
holdings less the confirmed reserve). Nothing proposes an investment; no score.

**PR 3 – Claude validation and recovery.** A read-only connector tool `check_allocation` runs the same validation
`propose_allocation` runs (limits, trade-group integrity, funding, restrictions, targets) and saves nothing; it does not
use the share's one decision. "Ask Claude to revise" on a returned draft sends an update with unchanged content (new
revision, same consent check, stale-revision and idempotency rules as today), so the advisor never edits client facts
to get a revision. Timed refresh (every 10 s while visible and a share is waiting for Claude, stopping once a draft or
question arrives) in addition to the event-driven refresh. Investigate connector vs app readiness and report.

**PR 4 – Advisor review experience.** A standalone effect (current recorded holdings plus this group only) and the
cumulative effect (the proposal with and without the group), labelled as such. Compact current / target / proposed table.
Recommendations grouped by account and strategy; counts say "N strategies, M trades". Funding, reserves, concentration,
restrictions and tax unknowns in one place; rationale shown once per strategy with evidence on demand; one next action.

**PR 5 – Client proposal quality.** Disclosures resolve `[Firm]` to the recorded firm name, the sample firm included
(it is fictional and every page says SAMPLE); no regulatory status is added. New versions (frozen layout marker, as
earlier layouts) print an executive proposal: goal, before/after allocation, what changes, next steps, then appendices;
the data-quality score becomes data completeness in words (what is statement-sourced, advisor-entered, unavailable);
the brief count uses the questionnaire's required set. Versions approved earlier reprint exactly as before.

**PR 6 – Security information and data completeness.** Restored statements say "Archived: rows aren't kept in a backup;
N holdings came from this statement and were reviewed" from the holdings' own source trace, not "0"; verification state
is shown separately from archive state. Classification review lists unclassified holdings with their source and keeps
exposure, look-through, income and fees "not available" when unsupported. No GICS, no paid data, no SEC contact change.

## 3. Contract impact

- **Persisted state.** `STORE_VERSION` stays 13. PR 2 writes the existing `fundingRule` and adds one optional,
  additive field on the working draft (`liquidity`: answer hash, account, reserve, currency, timing, confirmedAt,
  assumptions); absent means none. Older builds ignore it in browser storage. The v13 backup schema accepts it
  (optional) and restore keeps it; a workspace without a confirmation exports exactly as before. Rollback cost, as with
  `listName`: a backup that carries a confirmation is refused by an older build (`Unrecognized key`), and nothing changes.
  The confirmation and its assumptions note are not shared with Claude (connector or in-app request); the reserve is,
  as before, on the account's funding rule.
  PR 1 changes no stored shape. PR 5 adds a frozen layout marker to new snapshots only (part of their fingerprint, like
  `clientWording`); older snapshots are untouched.
- **Financial integrity.** All figures come from the shared evaluator, desk, FX and exposure engines; the liquidity
  engine adds no second calculation path. Holdings stay observed data; reserves change only by advisor confirmation.
- **Connector.** No database migration. `check_allocation` is read-only and is listed in the tools; `TOOLS_VERSION`
  increments. "Ask Claude to revise" uses the existing update action. Plugin 0.1.2 keeps working (its skill doesn't
  name the new tool; every existing tool and rule is unchanged). A 0.1.3 package (skill: preflight before submitting;
  `plugin.json` and `NOTICE.md` links to `tylerbarnard23-PM/stratovell`) is prepared with its compatibility note and
  is not published without approval.
- **Final-PDF route.** Readiness gates and fingerprint checks unchanged; the new layout is selected only by the
  snapshot's own marker.
- **Privacy.** Shares gain nothing new except the confirmed reserve (an amount and account label already in scope).
  No client names, account numbers or notes leave Stratovell. PR 3: the in-app Stratovell AI request (never a share)
  carries each approved version's recommendation IDs, nothing else of a version.
- **Compatibility identifiers.** No storage key, backup identifier, cookie or credential name changes.

## 4. Acceptance (integrated branch)

New household from statement upload, and an existing household with issued versions and abandoned drafts, on desktop
and phone: the 60/35/5 scenario, the unresolved $250,000 withdrawal, a revised liquidity scenario, Microsoft Keep,
an unsuccessful Claude submission, its correction, approval, both documents and Stop sharing. Clicks, repeat visits and
recovery steps are measured; failures and limitations are recorded as found, and test facts are never changed to pass.
Results: [section 9](#9-integrated-acceptance-27-december-2026).

## 5. PR 3 rulings (implemented)

- **3a preflight.** `check_allocation` takes `propose_allocation`'s exact input schema and runs the same function
  (`decideAllocation`) with the decision slot cleared, then restores the run's decision, its cached result and the drafts
  it held. It saves nothing, records no decision event and leaves the share's one decision unused; a refusal is the
  same refusal text, prefixed "Preflight:". It is listed read-only (`readOnlyHint`), so the connector's revision,
  already-decided and unverified refusals, which apply to the writing tool only, never block it. It counts as one of the
  share's 30 recorded calls (replayed like any read). `TOOLS_VERSION` is `claude-led-2026-12-27-preflight`; the system
  prompt, the allocation task text and `CONNECTOR_INSTRUCTIONS` are unchanged, so plugin 0.1.2 keeps working. Cost if
  wrong: a preflight could disagree with submission only if `decideAllocation` read state the rollback misses; the test
  compares every figure of a preflight with the submission that follows it.
- **3a after a decision.** A preflight on a share that already holds Claude's decision still runs, and its result adds
  that `propose_allocation` will be refused until the advisor shares an update, naming "Ask Claude to revise".
- **3b Ask Claude to revise.** On a returned proposal (not a question, not while waiting) the share control offers
  "Ask Claude to revise" beside "Review the proposal". It opens the same checks, preview and consent tick, and "Share
  again for a revision" sends the unchanged copy through the existing update action: base revision, request key and
  consent bound to the exact copy, as for every update. The consequence is stated before sending: the next update number,
  that nothing recorded changes, and that the returned proposal is no longer offered from the share while anything
  already added stays. The prompt to paste then asks Claude to revise. No server change: the server already accepted an
  unchanged update; the block was the browser's "changed" state.
- **3c timed refresh.** `whileWaiting` reads the share list every 10 s while the page is visible and a share has no
  draft and hasn't expired, for at most 30 minutes from when the wait is seen; the focus, back-forward and visibility
  reads stay as they were. Cost if wrong: one owner `list` call per 10 s per waiting tab.
- **3d readiness parity.** In a share, `check_proposal_readiness` reports the two checks whose facts are withheld
  (`advisor_profile`, `disclosures_included`) as `passed: null` with "Kept in Stratovell and not shared with Claude.
  Stratovell checks it before any document.", computes `ready` from the checks it can judge, and says so in
  `not_shared`. Nothing new is shared and no gate moves: Stratovell's own readiness, approval and the final-PDF route
  judge them as before. In Stratovell AI the request carries version membership (IDs only), so history is judged as in
  the app. Remaining, recorded (pre-existing, not changed here): the share's projection names the client "Client"
  (`connectorInputs.ts`), and identity redaction then rewrites every "Client" in Claude-facing text, so the label reads
  "[client] profile complete" in every share. Nothing private is exposed; the wording is untidy. Changing the
  projection's placeholder alters the shared copy and its fingerprint, so it is left for a separate change.
- **Found in the browser run, fixed here (RED first).** (1) Once Claude's draft was back the page moved to the review
  step, which doesn't show the share control, so "Ask Claude to revise" was unreachable: the review step now carries it
  beside "Review proposal" (`ReviseShare`, one shared panel). (2) After the revision was shared the page kept showing
  update 1's draft as "Review proposal", with no prompt to continue in Claude: a draft from a share now gives way when
  the share lists a newer update with no draft yet (`supersededOnPage`), so the share step and the revise prompt return.
  Refusals from the revise action are shown beside it.
- **Call budget, recorded.** The 30-call limit is per share, across its updates. A share that is revised two or three
  times with full re-reads can reach it; the refusal then asks the advisor to share again (Stop sharing, then a new
  share starts a fresh budget). Not changed: the limit is a safeguard, and a per-update budget is an owner decision.
- **Plugin.** 0.1.2 is unchanged and compatible (the new tool is additive; no tool, rule or instruction it names
  changed). A 0.1.3 package is described in `docs/advisor-workflow-pr3-2026-12-27/plugin-0.1.3-compatibility.txt`:
  the skill adds the preflight step and the corrected repository links. It is not built or published without approval.


## 6. PR 4 rulings (implemented)

- **Standalone and cumulative effects.** `groupPaper` now returns `alone` (the recorded holdings with no other action,
  plus this group) next to `mix` (the proposal without and with the group). The card labels them "This group alone
  (from the recorded holdings)" and "In this proposal (with the other groups)"; the second row appears only when the
  other groups move the starting point. Both come from `evaluateSelection`; nothing new is calculated. Root cause of the
  reported defect: the old "This group alone" row was `mix`, so it started from the proposal with every other group.
- **Compact comparison.** The Keep or move panel opens with one table (Current, Target, Proposed (calculated)) from the
  same desk evaluation as its two sides; the sides keep their actions, distance, cash and funding lines. The approval
  dialog still shows the same rows and rounding (parity test kept, now read from the table).
- **Counts.** `proposalCounts` / `countsText` count an allocation strategy as a decision, trades with their groups,
  other recommendations and Keep current separately ("1 allocation strategy and 6 trades in 2 groups"). Used by Approved
  now, the view line, the approve step, Deliver's waiting note and the next action. `ProposalFacts` gains two optional
  descriptive strings (`pendingText`, `approvedText`); the numeric counts and their consumers are unchanged.
- **Evidence once.** A strategy's reviewed client answers are quoted once, on the strategy card when it is in view
  (otherwise on its first group), and each group card links there. Claude's per-group explanation and judgment stay.
- **By account and strategy.** With two or more groups, an outline lists each strategy's groups under the accounts they
  trade in, linked to the cards (`proposalOutline`; no reordering of the cards themselves).
- **Before you approve.** One panel lists restriction checks, tax facts not recorded and largest-holding changes per
  group, linked to the group (`reviewChecks`, read from the group papers). Funding is shown there only when the Keep or
  move panel, which already states funding and reserves, is not shown. It adds links only; the one next action is
  unchanged.
- **Limitations.** Concentration is the largest directly held position (as the group card already shows), not a
  look-through measure. The outline doesn't reorder cards. The client PDF is not changed by this PR (PR 5).

## 7. PR 5 rulings (implemented)

- **Frozen marker.** A version approved from this PR on freezes `clientProposal: "executive-v1"` and the required
  discovery count it prints (`requiredDiscovery: {total, complete}`), both covered by the fingerprint and accepted by
  the strict backup schema. A version without them reprints byte for byte (sha recorded on 79b8b92 and pinned in
  `tests/advisorWorkflow/clientProposal.test.ts`); `snapshotStatus` doesn't count their absence as a change. The count is
  derived from the client, holdings and classifications, so `snapshotStatus` doesn't compare it: a classification
  recorded later would otherwise mark the version changed with no part named (the existing release-review test
  caught it). Workspace
  drafts (the in-app preview and the draft route) get the new layout, with the count computed on the server from the
  client record. The share projection (`modelBoundClientBrief`) is unchanged.
- **[Firm] (5a).** New documents put in the recorded firm name, the fictional sample firm's included, through
  `resolveFirmName`; only a blank name keeps the placeholder (readiness already requires a firm name). Only the name is
  put in: no regulatory status, registration or Form ADV fact is added. The library's own wording, which already
  mentions Form ADV Part 2A and Form CRS, is unchanged; the disclosures page now says to check that it fits the firm.
  Older versions keep `resolveFirmPlaceholder` (sample firm keeps `[Firm]`).
- **Before and after near the front (5b).** Your Proposal shows a compact asset-class table (Asset class, Now,
  Proposed) straight after the goal, from the same slices as the Before / After page. The executive story already
  leads (Your Proposal is page 00), and the advisor record and detail pages follow; the concise layout and its
  left-out sections (task 8) are unchanged.
- **Data completeness (5c).** The executive summary and data page replace "Data Quality Score" with counts: holdings
  valued in the reporting currency and holdings with a recorded cost basis (`dataCompleteness`). The value basis by
  source is already stated in the executive summary ("Values used: ..."). Nothing is estimated.
- **Discovery count (5d).** Both documents print "N of N required discovery questions answered and reviewed" from the
  required set (`requiredDiscovery`, the rule readiness uses), not "9 of 10 questions answered". For the fictional
  Okafor household N is 11 (the required set depends on recorded facts such as concentrated positions).
- **Limitations.** Boilerplate removal is limited to what task 8 already leaves out by recorded evidence; required
  disclosures are never removed. The library's Form ADV and Form CRS sentences are generic and must be checked by the
  firm. A firm name ending in "s" prints "Partners's" as the library's "[Firm]'s" did before.

## 8. PR 6 rulings (implemented)

- **Archived evidence, derived, not stored.** `statementEvidence(doc, holdings)` reads a statement as `kept` (rows held),
  `archived` (no rows held, but holdings trace to it through `sourceTrace.sourceDocumentId`) or `none`. A backup never
  keeps rows, so a restored statement is archived; nothing new is stored and the backup format is unchanged.
  Statement check shows "Archived evidence" with the holdings it produced and how many are reviewed, in place of
  "Extracted Holdings (0)".
- **Verification apart.** The statement's own mark ("Marked verified by the advisor" / "Not marked verified") is a
  separate line; the holdings' review stays on Holdings. Mark verified is unchanged and still the advisor's choice.
- **Unclassified holdings say where they came from and what resolves them** (`gapGuidance`): the statement, or
  "Entered in Stratovell"; the public lookup only for a ticker, ISIN or CUSIP the holding carries, only where lookup is
  available, and not again once public sources returned nothing for it. Nothing is inferred from names.
- **Unavailable stays unavailable.** Industry, geography and look-through stay "Not available" when unsupported
  (unchanged exposure engine); income and fees stay "Unavailable" when not supplied (`costIncome`, pinned by a test).
- **Not done.** No GICS, no paid data, no SEC contact change, no new lookup source. The recorded public-data fixture in
  the cloud returns nothing for the Okafor tickers, so the review flow's acceptance from a found record was not
  exercised here; it is covered by the existing classification-review tests.

## PR 2 follow-up: the reserve's own account (integrated acceptance, 27 Dec)

- **Found.** In the existing-household run the revised $150,000 withdrawal was covered by the 5% target across the
  household, and the advisor confirmed it as a reserve in the joint account, whose eligible cash after the proposal's
  actions was $96,400. Prepare said "enough to cover it" and "You confirmed the reserve for it"; the gap first appeared
  when Approve version refused ("eligible cash USD 96,400 is below its USD 150,000 reserve").
- **Ruling.** Prepare states the confirmed account's own figure from the desk's reserve check (`reserveAccount`: account,
  eligible cash, reserve, gap, in the cash line's currency) and that the proposal can't be approved until that cash is
  raised there or the reserve changes. Display only: no new calculation, nothing sold, no gate moved, nothing persisted.
  Cost if wrong: a stale sentence beside a reserve whose cash is unknown is impossible, since unknown cash states nothing.
- **Codex on cb0eaf4: unvalued holdings.** While the desk can't value an in-scope holding (a missing FX rate), its totals
  are partial, so Prepare names the holding and withholds the cash-target comparison and the before/after allocation
  (the plan's `unvalued`, `targetCash` null, `after.cashShort` null). The confirm step stays: a reserve is per account and
  its own cash line, which the desk still checks.

## PR 3 follow-up: a group in an account already below its reserve (integrated acceptance, 27 Dec)

- **Found.** With a confirmed $250,000 reserve in the joint account (eligible cash $96,400), the scripted decision's
  same-account swap was refused with the reserve sentence twice and no way forward. A group that also raised the gap
  still left the next swap refused, because each group is checked on its own from the recorded holdings.
- **Ruling: the rule stays.** Each group is approvable alone, so a swap that only passes after another group's sale
  would breach the reserve if approved without it. The reason now says the breach once and adds what passes: "... is
  already below its reserve, so a group that buys there has to raise the difference itself (each group is checked on its
  own): include enough sales in it, or put that account's trades in one group." Text only, shared by the preflight, the
  submission and the in-app desk; no gate or figure changes. Plugin 0.1.2 is unaffected (no tool or field changed).
- **Recorded, not changed.** The next action still reads "Approve ..." while Approve version is blocked by a reserve;
  the approval dialog and "Still to resolve" name the reserve. A next action that names the blocker is a follow-up.

## 9. Integrated acceptance (27 December 2026)

Run on the integrated branch (code identical to `3c67a80`, the merge of the six reviewed heads), in the cloud container:
a production build on an isolated `awq7.localhost` origin, a fresh disposable PostgreSQL database, scripted test mode
(`COPILOT_MODE=test`, no model calls) and the real connector driven by the scripted MCP client. Fictional households
only. Evidence: [docs/advisor-workflow-acceptance-2026-12-27/](../advisor-workflow-acceptance-2026-12-27/evidence.txt).
This does not replace a genuine claude.ai walkthrough; the checklist for that is
[ADVISOR_WALKTHROUGH_CHECKLIST.md](ADVISOR_WALKTHROUGH_CHECKLIST.md).

| Journey | Desktop | Phone |
|---|---|---|
| Discovery from statement upload (fresh workspace, 12 required questions) | 3 / 3 checks; 32 clicks, 5 fields, 0 repeat visits | 3 / 3; 32 clicks, 5 fields, 0 repeat visits |
| New household: Claude's 60/35/5 decision, unresolved $250,000 withdrawal, reserve confirmed, Microsoft Keep, refused and corrected submissions, approval, both documents, Stop sharing | 40 / 40; 32 clicks, 0 repeat visits, 0 advisor clicks to correct | 41 / 41 (adds the no-overflow check); 32 clicks, 0 repeat visits, 0 advisor clicks to correct |
| Existing household: version 1 issued, abandoned drafts, Start a new proposal, revised liquidity ($150,000 within a year), an oversized submission saved with problems, Ask Claude to revise, version 2, both documents, Stop sharing | 47 / 47; 40 clicks, 1 repeat visit, 3 recovery clicks (Ask Claude to revise), 0 advisor clicks to correct | 48 / 48 (adds the no-overflow check); 40 clicks, 1 repeat visit, 3 recovery clicks, 0 advisor clicks to correct |

Clicks per stage, new household: Prepare 13, Share 1, Microsoft Keep 8, Review 1, Approve 5, Documents 2,
Stop sharing 2. Existing household: Restore 2, Start a new proposal 3, revise liquidity 8, Prepare 13, Share 1,
Ask Claude to revise 3, Review 1, Approve 5, Documents 2, Stop sharing 2. The existing household's one repeat visit is
the second open of Proposal after Ask Claude to revise, which is the recovery step itself.

What the runs showed, against the owner's findings:

- **Lifecycle.** Review opens on the current proposal; Start a new proposal says it starts from the recorded holdings
  and moves the earlier recommendations to Earlier drafts unchanged; version 1 and its documents are unchanged after
  version 2 and after Stop sharing.
- **Liquidity.** Prepare names the $250,000 withdrawal and the shortfall against the cash the proposal holds
  ($193,390, $56,610 short; the new household has no advisor target, so Claude proposes the 60/35/5 mix), or that the
  5% cash target covers the revised $150,000 (existing household, target set). After the reserve is confirmed, Prepare states when the
  reserve account's own eligible cash is below it: $96,400 against $250,000 (new, $153,600 short) and against
  $150,000 (existing, $53,600 short). Before and after the withdrawal are told apart. No investment is proposed by
  Stratovell.
- **Claude validation and recovery.** `check_allocation` names the reserve shortfall before anything is saved, with the
  remedy once; a decision with weights totalling 105 is refused and nothing is saved; the corrected decision passes
  and is accepted at the same share revision without changing a client fact (new household). In the existing household
  the decision sent without a preflight is saved with its problems shown on Claude's draft, a second decision on the
  same update is refused naming Ask Claude to revise, and the revised proposal (the three groups in the account below
  its reserve combined) returns. Returned proposals appear without a reload, within about 8 seconds.
- **Review.** One current / target / proposed table; "This group alone (from the recorded holdings)" is shown apart
  from "In this proposal (with the other groups)"; counts name strategies and trades; restrictions, tax facts not
  recorded and the largest holding appear together before approval.
- **Documents.** No `[Firm]` or other bracketed placeholder in either version 2 document; the before-and-after
  allocation is within the first three pages; data completeness is in words; "11 of 11 required discovery questions"
  (the restored household's required set) or 12 of 12 (new) replaces "9 of 10".
- **Security data.** Restored statements read as archived, not as zero extracted holdings; income, fees and unknown
  exposure stay Unavailable where unsupported (unit tests; no new data source).

Checks on the integrated code (`bb208b4`, same code tree as `3c67a80`): typecheck 0; tests 3176 passed, 44 skipped,
4 failed; eval 0; build 0. The 4 failures are `tests/pdfPageNotice.test.ts` (real Chromium): they fail identically at
the untouched base `79b8b92` in this container and pass in GitHub CI (9 of 9 on main and on PR 5's head `9633ae0`),
so they are this container's Chromium, not the change. The two private-PDF tests are among the 44 skipped.

## 10. Confirmed defects, remaining limitations and competitive gaps

**Confirmed defects, fixed** (reproduced in section 1, each with a regression test that failed first):

| Area | Defect | Fixed in |
|---|---|---|
| Lifecycle | A new proposal kept earlier unapproved recommendations, so Claude refused another; review opened on all history; status counted only version actions | PR 1 (#194) |
| Liquidity | A recorded withdrawal never reached the cash and reserve workflow; no shortfall against the cash target; no confirmation of reserve, account, timing and assumptions | PR 2 (#195) |
| Liquidity | (Found in integrated acceptance) Prepare said nothing when the reserve account's own cash was below the confirmed reserve; an unvalued holding still produced cash comparisons | PR 2 (#195) |
| Claude | No non-writing preflight; correcting a submission needed a change to client facts; returned proposals needed a reload | PR 3 (#196) |
| Claude | (Found in integrated acceptance) A group in an account already below its reserve was refused without saying how to pass | PR 3 (#196) |
| Review | "This group alone" was the group's marginal effect with the other groups applied; counts mixed strategies and trade legs; restriction checks ignored a standalone card's evaluated direction; a rejected card's warnings stayed in Before you approve | PR 4 (#197) |
| Documents | Literal `[Firm]` in disclosures; before-and-after late; unexplained data-quality score; "9 of 10" wording | PR 5 (#198) |
| Security data | A restored statement printed "Extracted Holdings (0)" beside reviewed holdings, so archived evidence read as missing rows | PR 6 (#199) |

**Remaining limitations** (observed at `5f2e2cc`; the correction round's status is in section 15):

- Resolved in C1 (#200): the next action can read "Approve …" while Approve version is blocked by a cash reserve; the
  approval dialog and "Still to resolve" name the reserve.
- Each trade group is checked on its own against reserves. When an account is already below its reserve, the group
  that buys there must raise the difference itself, or the account's trades go in one group. The reason now says so.
- Resolved in C1 (#200): Claude's draft card can repeat a reserve reason that also appears in a group's own problems.
- Resolved in C1 (#200): "Before you approve" has no reserve line when the proposal has targets; the reserve shows in
  Prepare, the approval dialog and "Still to resolve".
- Explained in C3 (#202): through the connector, the advisor profile and disclosures checks read "not shared"
  (`passed: null`), so Stratovell can show more items to resolve than Claude reports. The difference is intended (the
  share withholds them) and is explained in the tool result.
- Addressed in C6 (#205): plugin 0.1.2's skill does not mention `check_allocation`; Claude sees the tool in the
  connector's list. 0.1.3 names it; built and checked, not published.
- Reduced in C4 (#203): the client documents are long: 20 pages for the new household's version 1 (advisor record 13)
  and 18 for the existing household's version 2 (record 14). The executive part comes first and the detail is in
  appendices, but the total length is not reduced.
- Acceptance here used the scripted connector client. A genuine claude.ai walkthrough has not been run on this branch.

**Competitive gaps** (what other advisor platforms publicly document and Stratovell does not do; from the
[22 October review](../research/2026-10-22-advisor-ux-review.md), public capability claims not re-verified on
27 December; not defects):

| Gap | Documented by | Stratovell today |
|---|---|---|
| Interactive client presentation (presentation mode, shareable links) | CapIntel, eMoney Presentation View | Two PDFs only |
| Several saved scenarios compared side by side | Orion Compare, Kwanti | One proposal against current and target; alternatives exist but aren't compared side by side |
| Cash-flow and liquidity modelling over time | Addepar Navigator, planning platforms | One confirmed reserve for a dated withdrawal |
| Fees, expense ratios and income projections | Kwanti, Envestnet | Unavailable unless recorded (no data source, by policy) |
| Licensed research and classification data | Morningstar, FactSet | SEC SIC and the advisor's own categories; no GICS (by policy) |
| Risk scoring and stress tests | Nitrogen, StratiFi | Advisor's Low / Moderate / High assessment; no proprietary score (by policy) |
| Custodian, CRM, e-signature and account opening | Envestnet, Investipal, InvestCloud | None (deferred) |
| Configurable proposal templates and PowerPoint output | VRGL, Koyfin | One template, PDF only |

## 11. Plugin compatibility

Plugin 0.1.2 keeps working on this branch: no tool or field it names changed; `check_allocation` is additive and
read-only; `check_proposal_readiness` adds `passed: null` with a sentence saying not to report those checks as failing;
`CONNECTOR_INSTRUCTIONS` and the allocation task text are unchanged; `TOOLS_VERSION` is
`claude-led-2026-12-27-preflight`. The connector runs in the acceptance above were the same calls a 0.1.2 session makes,
plus `check_allocation`. A 0.1.3 package is described in
[plugin-0.1.3-compatibility.txt](../advisor-workflow-pr3-2026-12-27/plugin-0.1.3-compatibility.txt): skill text for the
preflight and Ask Claude to revise, and the obsolete `tylerbarnard23-PM/atlas-proposal-engine` links in `plugin.json`
and `NOTICE.md` changed to `tylerbarnard23-PM/stratovell`. It must not be published before a server that lists
`check_allocation` is deployed. Built in C6 (#205); see section 15 for its checksum, checks and rollback. Not published.

## 12. Correction round (27 December, after the RC at 5f2e2cc): contract impact note

Written before any code, for the owner's six Part 1 items. RED tests reproduce each on 5f2e2cc
(`tests/advisorWorkflow/approveBlockers.test.ts`, and the C2 and C3 files named below). Three focused correction PRs
into `feat/advisor-workflow-quality`: **C1** items 1-3, **C2** items 5-6, **C3** item 4.

**Reproduced on 5f2e2cc** (fictional Okafor brokerage and IRA, targets 60 / 35 / 5, a reviewed $250,000 withdrawal
within a year, the reserve confirmed in the joint account, Claude's two groups added):

1. The next action read "Approve 1 allocation strategy and 3 trades" while the joint account's eligible cash was below
   its $250,000 reserve, and after approving anyway it read "Apply linked replacements whole and keep cash reserves"
   with no account or amount. A reviewed near-term withdrawal with no confirmed reserve led straight to "Approve
   version 1".
2. Claude's draft card stated the joint group's reserve reason five times (the group line, the targets box, Show
   working's "Not available" line and the working paper's cash row).
3. Before you approve had no liquidity or reserve line at all, and showed funding only when no target mix was set.
4. `check_proposal_readiness` returned `ready: true` with the advisor-profile and disclosure checks as `passed: null`,
   while Stratovell itself showed those checks failing: the two read as contradictory.
5. Moving the confirmed reserve to another account left the old account's $250,000 reserve in force; removing the
   planned withdrawal left the reserve in force with Prepare saying "No withdrawal is planned"; confirming a reserve
   overwrote any reserve the advisor had already recorded on that account.
6. Prepare said "You confirmed the reserve for it." whether or not the account's eligible cash held it, and a reserve
   smaller than the withdrawal read the same as a full one.

**Design.** One shared liquidity evaluation in `src/engines/liquidityPlan.ts`, read by every surface; no second
calculation path. Its figures stay the shared desk's (`evaluateDesk`, draft view) and FX engine's.

- *Steps* (`liquiditySteps`): the ordered, actionable things a known reserve or liquidity requirement asks before
  approval: an in-scope reserve the account's eligible cash doesn't hold (account, cash, gap, remedy), a reserve rule
  that no longer resolves, a near withdrawal with no confirmed reserve, a confirmation that no longer matches, a
  confirmation left without a withdrawal (C2), and a partly reserved withdrawal with no recorded funding (C2). The
  next action takes the first step before any "Approve ..." label; the Proposal status line names it instead of asking
  for approval. Approval itself keeps its existing gates: the `funding_reserves` readiness check still blocks, and an
  unconfirmed withdrawal still doesn't (ordering only, as the share-first rule does).
- *Before you approve* lists every liquidity and reserve line (held or not), with targets set or not, linked to the
  place it is fixed.
- *Draft card*: each group's refusal reason is stated once, on its summary line; the targets box and Show working
  refer to it.
- *Reserve lifecycle* (C2, no new persisted field): the confirmation's `reserve` stays the withdrawal's reserve; the
  account's `funding.reserve` stays the one enforced total. The advisor's own reserve is the part of that total above
  the withdrawal's, so confirming adds to it instead of replacing it; moving the confirmation to another account takes
  only the withdrawal's part off the old one; a confirmation whose reviewed answer no longer plans a near withdrawal is
  *left over* and offers two explicit actions (release the withdrawal's part, or keep it as the account's own
  reserve). Nothing is released silently.
- *Funding state* (C2): `funded` only when the confirmed reserve covers the withdrawal and the account's eligible cash
  after the proposal holds the account's whole reserve; `partly funded` when the reserve covers part (the rest relies
  on the advisor's recorded funding note, or is named as unfunded); `short` when the account's cash doesn't hold it.
- *Connector readiness* (C3): adds the reason Claude can't verify the two withheld checks and that Stratovell's
  readiness decides, without sharing any advisor or disclosure detail; Stratovell's share status says the same in the
  same words. `ready` keeps its meaning (the checks Claude can judge) so plugin 0.1.2 reads it as before.

| Area | Impact |
|---|---|
| Engine and ordering | **N/A for calculations.** No proposal, trade, FX, valuation or tax figure changes. `liquidityPlan.ts` compares the desk's existing figures and adds steps, lines and a funding state. |
| Desk and previews | **Evidence:** every reserve figure shown comes from `desk.reserves` / `desk.blocked` (draft view); tests compare the text with the desk's numbers. |
| Store paths | **Affected (C2):** `confirmLiquidityReserve` adds the withdrawal's reserve to the account's own; new `releaseLiquidityReserve({ keep })`. `setAccountFunding` unchanged. No current holding changes. Evidence: amount, reserve, account, removal and repeat-proposal tests. |
| Readiness | **Unchanged gates.** No check added or relaxed in `evaluateWorkspaceReadiness`, so the browser, the final-PDF route and historical versions judge exactly as on 5f2e2cc. Next action, status line and Before you approve are guidance that reads the same evaluation. |
| Copilot | **Affected (C3):** `check_proposal_readiness` adds `stratovell_decides` (check labels only) and an explanation sentence; `ready` and `checks` keep their shapes. `TOOLS_VERSION` unchanged unless the tool's shape changes; the confirmation's assumptions note still never leaves the browser. |
| Backups | **N/A.** `LiquidityConfirmation` and `AccountFunding` keep their fields; the strict v13 schema is untouched, so a backup from this branch restores on 5f2e2cc and on main. |
| Transitions | **Affected (C2):** removing or reclassifying the confirmed cash line, taking the account out of scope, or removing the withdrawal leaves the confirmation stale or left over, never silently valid, and never erases the account's reserve. |
| Alternatives | **Evidence:** a confirmation belongs to its working draft (copied by Duplicate, as today); the reserve is the account's, shared by every alternative, as today. |
| Money semantics | **Affected:** reserve currency stays the cash line's; a withdrawal in another currency is compared through the shared FX engine or reported as not comparable; no relabelling. |
| Privacy and authority | **N/A.** Fictional data, scripted connector, no provider, key or paid call. Only the advisor confirms, releases or keeps a reserve. |

**Rulings** (cost if wrong in brackets):

- An unconfirmed near-term withdrawal orders the guidance (Confirm the reserve before Approve version) but doesn't
  block approval, because adding a readiness gate would change how the final-PDF route judges versions already
  approved. (A version can still be approved without a reserve if the advisor ignores the step; the share check and
  Before you approve both name it.)
- Raising an account's reserve elsewhere no longer makes the confirmation stale: the withdrawal's reserve is still held
  and the extra is shown as the account's own. Lowering it below the withdrawal's reserve still does. (No existing
  test asserts staleness on a raise; the lowering test stands.)
- Rollback to 5f2e2cc: a confirmation made here on an account that also has its own reserve reads as stale there and
  asks to be confirmed again; nothing is lost and nothing passes silently.
- C2 implementation: with no withdrawal planned, the plan stays `none` for every consumer and carries the left-over
  confirmation beside it (`leftOver`); the confirmation status is `left_over` only once the changed answer is reviewed,
  so an unreviewed edit releases nothing. (A consumer that ignores `leftOver` shows nothing, as before.)
- C2 implementation: confirming in an account whose own reserve is in another currency than its eligible cash line is
  refused with the reason, rather than replacing that reserve. (The advisor changes it under Funding first.)
- C2 implementation: the confirmation's existing optional note records how the rest of a partly funded withdrawal is
  paid; it is relabelled, not a new field, and still never leaves the browser. (A note that says nothing about funding
  still clears the step; the plan says the rest "relies on your funding note", so the advisor sees what it rests on.)
- C3 implementation: `check_proposal_readiness` adds `stratovell_decides` (the two check labels) and `explanation`
  only when a share withholds checks; `ready`, `checks` and `not_shared` are unchanged, so `TOOLS_VERSION` stays
  `claude-led-2026-12-27-preflight` and plugin 0.1.2 reads the result as before. The reason sentence is one constant
  (`WITHHELD_READINESS_REASON`) shown by the tool and by the share preview. (A client pinned to the old shape ignores
  the two new keys.)

## 13. C4: executive client proposal (Part 3): contract impact note

Written before implementation. Reviewed as an experienced advisor preparing for a client meeting, against the fictional
Okafor version 2 client PDF from the RC run (18 pages: cover, Your Proposal over two pages, then 15 detail and appendix
pages) and its 14-page advisor record.

**Findings on the RC client PDF**

- The meeting story is on Your Proposal (goal, allocation before and after, what changes, the strategy, why), but it
  says nothing about the planned withdrawal, the reserve that funds it, the material risks and trade-offs, or how the
  changes would be carried out.
- Repetition: the asset-class split is printed four times (Your Proposal, Executive Summary, Current Portfolio,
  Before / After). Executive Summary repeats Current Portfolio's net worth and liabilities and Data Sources' completeness.
  Proposed Portfolio holds two counts and generic implementation considerations.
- Unestablished firm facts: the Implementation plan states firm practice the advisor never recorded (written client
  consent for each action, trade tickets through the custodian, cross-border review with tax counsel, reconciliation at
  30, 60 and 90 days, an annual refresh). The three required library disclosures state that the firm has a Form ADV
  Part 2A brochure and a Form CRS on adviserinfo.sec.gov, that it is compensated for advisory services, and that a
  relationship begins only on a signed advisory agreement. Disclosures are library text, never edited by the advisor
  (`currentDisclosure`), so these are the product's assertions, not the firm's.

**Change (client PDF of versions approved from C4 on, and workspace drafts)**

- `CLIENT_PROPOSAL` becomes `"executive-v2"`. `executive-v1` and no marker reprint byte for byte (sha pinned for both).
  The advisor record is unchanged apart from what `executive` already gives it.
- Your Proposal becomes the executive proposal: Your objectives (the reviewed brief's objectives, time horizon,
  liquidity, income, risk, tax sensitivity and restrictions), the allocation now, recommended and, where one approved
  strategy covers the scope, its target, What changes, Why, then three new sections from the version's own figures:
  Liquidity (the reviewed withdrawal; each in-scope reserve, held or short after the proposal; set aside in full, in
  part or not at all), Risks, trade-offs and uncertainties (market direction of the change, largest holding before and
  after, cost basis and tax, value dates, unvalued holdings, an unfunded withdrawal), and Implementation (the approved
  groups in order with their account, what to confirm before trading, and that no trade has been placed).
- Left out of the v2 client PDF as repetition: Executive Summary and Proposed Portfolio; the Implementation plan list on
  Tax Considerations. Everything else (detail, exposure, risk, tax, data, valuation, assumptions, disclosures,
  appendices) stays as supporting information.
- Disclosures: v2 prints firm-neutral wording for `fees_expenses`, `conflicts_of_interest` and `not_an_offer`. The
  topic and the required flag stay; no regulatory document, compensation model or agreement is asserted. The library
  text and every frozen version's disclosures are unchanged, so `snapshotStatus` doesn't report a change.

**Contract impact** (docs/CONTRACT_IMPACT_CHECKLIST.md)

| Area | Impact |
|---|---|
| Calculations | **N/A.** New sections read the version's desk (`snapshotDesk`: reserves after the approved actions, unvalued holdings), the shared before/after slices, `dataCompleteness` and the reviewed liquidity answer through the same `reviewedNeed` the liquidity plan uses. No new figure is estimated. |
| Persisted state | **Affected (marker value only).** `clientProposal` accepts `"executive-v1" | "executive-v2"`; no new field; `STORE_VERSION` 13. |
| Backups | **Affected.** The strict v13 schema accepts both values. Rollback cost: a backup holding a v2 version is refused by 5f2e2cc and by main (`Invalid literal`), as a v1 backup already is on main; nothing changes. |
| Historical versions | **Protected.** v1 and unmarked versions reprint byte for byte; their fingerprints and `snapshotStatus` are unchanged. |
| Final-PDF route | **Affected.** Drafts render v2; a version renders its frozen marker. The route's readiness gates are unchanged. |
| Copilot and connector | **N/A.** No tool, share projection or `TOOLS_VERSION` change. |
| Privacy | **N/A.** The client PDF prints no new private field: the liquidity text is the reviewed answer the brief already prints; the advisor's funding note (`workingDraft.liquidity.assumptions`) is never in a version or a document. |

**Codex round on 881aa49 (impact note, written before the fix)**

- P1: Liquidity counted every in-scope reserve as set aside for the withdrawal. The account's reserve is its own plus
  the withdrawal's (`confirmLiquidityReserve` adds them), so $60,000 of the account's own plus $90,000 confirmed toward
  $150,000 printed "set aside in full". Change: a v2 version freezes `inputs.withdrawalReserve` (account, amount and
  currency of the confirmed reserve, only while `liquidityConfirmation` is `confirmed`; absent when none), and Liquidity
  counts only that part, from the account's eligible cash after its own reserve is held. Each reserve line says how much
  is for the withdrawal and how much is the account's own. Drafts read the same value from the workspace.
- P2: the advisor's engagement note (`proposal.notes`, already frozen in `inputs.proposal`) printed only on the
  Executive Summary that v2 leaves out. v2 prints it once, at the top of Your Proposal.
- P2: the allocation table left out an asset class that has a target but no holding now or recommended. v2's rows are
  the union of the allocation labels and the target's, at 0.0% where nothing is held.

| Area | Impact |
|---|---|
| Calculations | **N/A.** No new figure: the set-aside amount is the confirmed reserve, capped by the cash the desk already reports. |
| Persisted state | **Affected (new optional snapshot field).** `SnapshotInputs.withdrawalReserve?: { accountId, reserve, currency }`, covered by the fingerprint, only when a reserve is confirmed (confirming one also changes the account's frozen reserve, so no field is needed for none). No store field; `STORE_VERSION` 13. The funding note is never frozen. |
| Backups | **Affected.** The strict v13 schema accepts the optional field. Rollback cost is unchanged: a v2 version is already refused by 5f2e2cc and main. |
| Historical versions | **Protected.** v1 and unmarked versions reprint byte for byte, and their inputs and fingerprints are unchanged: a version with no confirmed reserve has no field. |
| Final-PDF route | **Affected.** A draft's client PDF reads the confirmed reserve from the posted workspace; readiness gates unchanged. |
| Copilot, connector, privacy | **N/A.** No tool or share change; no private field reaches a document. |

**Codex round on 993e3a0 (impact note, written before the fix)**

- P2: a version approved with executive-v1 or no marker can't hold `withdrawalReserve`, but the live capture adds it
  whenever a reserve is confirmed, so an unchanged workspace read as changed with no part named. The comparison now
  leaves the field out for a version that didn't freeze it, unless it is an executive-v2 version (which freezes it when
  one is confirmed, so its absence is meaningful).
- P2: Risks dated the figures by each holding's original `valuationDate`, not the value used. It now uses
  `valueDateSummary` (each value's own provenance date: an approved value's or override's source date), and a value
  with no recorded date is said as undated rather than given a date.

| Area | Impact |
|---|---|
| Calculations | **N/A.** No figure changes. |
| Persisted state, backups | **N/A.** No field added; the comparison only. |
| Historical versions | **Protected.** v1 and unmarked versions are no longer falsely reported changed; their PDFs are unchanged (the date line is executive-v2 only). |
| Final-PDF route, Copilot, connector, privacy | **N/A.** |

**Codex round on 402e70b (impact note, written before the fix)**

- P2: the executive Risks line said "Some values are manual or sponsor-reported valuations" whenever the manual-values
  topic was kept, including when it was kept only because a value has no recorded source (`evidence: "unknown"`). Like
  the cross-border line, it now reads the finding's evidence and uses an unconfirmed line in that case. Executive-v2
  only; v1 and unmarked versions are unchanged. No calculation, persisted field or route changes.

**Codex round on c1d105f (impact note, written before the fix)**

- P2: the draft preview and the final-PDF route's workspace path read the allocation targets and the confirmed
  withdrawal reserve from the active draft, while the actions they print are the reviewed alternative's (the one holding
  the approved actions, which `setActiveDraft` keeps). One helper, `documentDraftInputs`, now resolves that alternative
  with `reviewedAlternative`, as snapshot capture does, and the preview, the route and capture all use it. No figure,
  persisted field, backup or version changes; drafts only.

## 14. C5: the Okafor shortfall and the connector's call budget (Part 2)

### The scenario, as the household's own figures give it

Fictional Okafor household, two accounts in scope (Okafor Joint Brokerage, Okafor Rollover IRA), the advisor's
60 / 35 / 5 target and a reviewed **$250,000 withdrawal within one year**:

| Figure | Value | Where it comes from |
|---|---|---|
| Household assets in scope | $4,019,135 | the shared desk (equity $3,380,295, fixed income $445,450, cash $193,390) |
| 5% cash target | $200,957 | 5% of the scope total |
| Gap to the withdrawal | $49,043 | $250,000 less the target's cash |
| Eligible cash in the joint account | $96,400 | one cash line; no funding rule until the advisor sets one |
| Eligible cash in the IRA | $96,990 | one cash line |

Stratovell names the gap before anything is confirmed ("The 5% cash target comes to $200,957, $49,043 less") and the
first step is to confirm the reserve. It never changes the target, the withdrawal or the scope to make the gap disappear.

### How the gap is resolved, and what Stratovell checks for each

| Resolution | What Stratovell says | Test |
|---|---|---|
| **Change the target** (the advisor's own alternative, for example 58 / 35 / 7) | "The 7% cash target comes to $281,339, enough to cover it." Claude works from the new target | `okaforShortfall.test.ts` "an advisor-approved alternative allocation" |
| **Keep the target and hold more cash** (Claude's decision raises cash to cover the withdrawal) | New in C5: "The proposal holds $X in cash, $Y above the 5% target, to cover it: approving the proposal approves that departure from your target. Or change the target." The same line is a warning in Before you approve | "a proposal that holds cash above the advisor's target" |
| **A documented funding plan** (a $96,400 reserve in the joint account plus a funding note for the other $153,600) | "Partly funded: the $96,400 reserve in Okafor Joint Brokerage covers part of the withdrawal; the other $153,600 relies on your funding note." Never "fully funded" | "a documented funding plan" |
| **The whole reserve in one account** ($250,000 in the joint account) | "Not funded: Okafor Joint Brokerage's eligible cash is $96,400, $153,600 below the $250,000 reserve kept there"; the first step is "Raise $153,600 in Okafor Joint Brokerage for its $250,000 reserve". A household target large enough to cover the withdrawal changes nothing in the account | "checks the reserve in the account that pays it" |

The departure line is derived from figures the plan already holds (the target's cash and the proposal's cash); it adds
no gate and changes no calculation. Approving with it showing is allowed: the advisor approves the departure knowingly.

### A refused submission against a partly accepted one (through the real connector)

| Submission | Result | Saved? | The share's one decision |
|---|---|---|---|
| Weights totalling 105% | "Proposed weights not usable: The weights total 105%, not 100% (cash included)." | No | Still available |
| A valid decision with one group that can't be funded (sells more than a holding's value) | Saved for review; the result lists group 1 feasible and group 2 not feasible, with the reason | Yes | **Used**: a corrected decision on the same update is refused ("A proposal was already returned for update N … Nothing was saved."). The advisor's **Ask Claude to revise** shares the same facts as a new update |
| `check_allocation` with the same problem | `passed_with_problems`, `saved: false` | No | Still available |

So a preflight check costs one call and nothing else; a submitted decision with a problem costs the share's decision.
The plugin skill (0.1.3) tells Claude to check first.

### The 30-call budget, measured (not changed)

`MAX_CONNECTOR_CALLS = 30` per share revision (`src/server/connector/session.ts`). Every recorded tool call counts:
reads, simulations, `check_allocation`, refused submissions. An identical retry of the saved decision (a dropped
response) is not counted. When the advisor shares an update (including **Ask Claude to revise**), the count starts again
from zero. The 31st call is refused with "This share has reached its limit of 30 tool calls. Ask the advisor to share
the engagement again from Stratovell."

| Workflow (one share revision) | Calls | Left |
|---|---|---|
| Skill minimum: four reads, readiness, one submission | 6 | 24 |
| With one preflight check | 7 | 23 |
| Measured realistic Okafor pass: four reads, readiness, two simulations, a check that finds a problem, a refused submission, a clean check, the submission | 11 | 19 |
| Simulating every leg of the Okafor two-account decision (about six legs) plus two checks | 14 | 16 |
| A revision after **Ask Claude to revise** | resets | 30 |
| Pathological: simulating each leg of a 40-leg decision before submitting | over 30 | none: the submission can't be made on that revision |

Assessment: 30 calls leave roughly two to three times the realistic workflow's needs and stop a looping session. The
risk is a session that spends its budget on simulations before submitting: it then can't submit on that revision, and the
advisor has to share again. Options for the owner (none implemented, and the limit is unchanged): keep 30 and rely on the
0.1.3 skill's guidance (check once, don't simulate every leg); or reserve the last calls of a revision for
`check_allocation` and `propose_allocation`. Either is the owner's decision.

Tests: `tests/advisorWorkflow/okaforShortfall.test.ts` (7 tests: the scenario figures, the account-level check, the
alternative target, the documented plan, the departure line, the refused against partly accepted submissions, the
budget measurement including the retry, the 31st call and the reset on an update).

### C8: Codex on `c11c514` (#193): a draft's executive figures follow the reviewed alternative's scope (impact note)

**Finding (P2).** A workspace draft (the preview and the final-PDF route's draft variant) has no approved version, so
its executive section evaluated the proposal with the approved allocation strategy's scope, or every eligible account
when there was none (advisor-written actions). An account the reviewed alternative excludes then appeared in
Liquidity and Implementation (its reserve), could be named as the largest holding, and its holdings were counted in
the allocation table and the "Equity moves … of the investment scope" line. Reproduced on `c11c514` with a fictional
second account outside the proposal (RED: `tests/advisorWorkflow/executiveProposal.test.ts`, "Codex on c11c514").
Approved versions were not affected: they use the frozen scope (`snapshotDesk`).

**Rule.** A draft's executive section evaluates the reviewed alternative's own scope (the alternative whose approved
actions the document shows, by `reviewedAlternative`), the scope the approved version will freeze. The allocation
table, the direction line and the comparison with the target use that evaluation in a draft; an approved version keeps
its frozen evaluation.

**Contract impact.**

- `documentDraftInputs` also returns `scopeAccountIds` (the reviewed alternative's `scopeAccountIds`, `null` meaning
  every eligible account). Not persisted. Snapshot capture reads only its `withdrawalReserve`, so snapshots, their
  fingerprints and backups are unchanged.
- `ProposalPdfTemplateProps` gains optional `draftScopeAccountIds`. The preview page passes it; the final-PDF route
  derives it from the posted workspace and sets it after the request state is spread, so a value in the request is
  never used (`undefined` when the workspace has no draft). `snapshotTemplateProps` never sets it.
- Consumers checked: the preview page, the final-PDF route (draft and final), snapshot capture, the executive section
  of the template, and the advisor record (it has no executive section). The Copilot and connector don't read it.
- Historical versions: unchanged byte for byte (the executive-v1 and unmarked hashes in the same test file still
  hold). `STORE_VERSION` stays 13; no backup format change and no database migration; nothing to roll back.
- Not changed: a draft's supporting pages still show the household's figures, as before C4. Recorded as a
  limitation, not widened here.

### C9: Codex on `21327c7` (#193): the executive tax warnings recognise every kind of sale (impact note)

**Finding.** An `executive-v2` client document's Implementation line ("Before selling, confirm the cost basis of …")
and its Risks line on cost basis looked only for `reduce` and `sell`. An approved `raise_cash`,
`reduce_concentration`, negative `rebalance` or same-exposure swap that sells a holding with no cost basis was left out
of both, so the client document could say only "This proposal includes no tax analysis." while proposing a sale.
Reproduced with the fictional Okafor household: each of those three types takes $100,000 out of Apple Inc. (no cost
basis recorded) and neither line printed.

**Rule.** An approved action counts as a sale in the executive section when the shared `sellsHolding`
(`src/engines/actionTaxFacts.ts`) says it sells its holding, on the engine's own standalone preview
(`previewRecommendation`, already used by the template). That is the same test the Recommendations page and the group
working paper use for their tax facts. A positive rebalance buys and is not a sale. Cash and liabilities have no cost
basis question. Tax-deferred and tax-exempt accounts stay out of the "confirm the cost basis" list, as before.

**Contract impact.** None persisted. Only the wording of `executive-v2` client documents changes, and only where an
approved action of one of those types sells a holding. `executive-v2` isn't released: production has no such version,
and a version approved on the candidate isn't restorable on production anyway. Versions marked `executive-v1` or
unmarked reprint byte for byte (the hashes in `tests/advisorWorkflow/executiveProposal.test.ts` stay). No engine,
store, connector or route change. `STORE_VERSION` 13, no migration.

**Consumers checked.** `ProposalPdfTemplate` (the two executive lines; the advisor record and supporting pages already
use `actionTaxFacts`), the draft preview page and the final-PDF route (unchanged; they render the template).

**Left as is (noted in the backlog).** An advisor-written title that ends with a full stop, such as "… Apple Inc.",
prints a doubled full stop in the executive Implementation list. Cosmetic, and older than this round.

### C10: release corrections before the production release of #193 (impact note)

Owner's release instruction, Part 1 (28 December 2026). Three narrow corrections; no redesign.

1. **One denominator in a draft.** Since C8 a draft's executive section uses the reviewed alternative's scope, but its
   supporting pages (Current Portfolio, Before / After, currency, country, risk and income) still used the household. In
   the fictional excluded-account case the executive section says 87.2% equity of a $3.45M scope while Current
   Portfolio says "Investible Assets $6.53M" and 92.0% equity. An approved version already builds one desk over its
   frozen scope for every section and labels household figures ("Household net worth", "(investment scope)", the
   household-context line). From C10 a workspace draft builds the same desk through the shared `evaluateDesk`, from the
   reviewed alternative's scope (`documentDraftInputs`, as C8). So the draft preview, the draft PDF and the version
   approved from it print the same scoped figures. Two remaining mixed denominators in the executive-v2 client
   document are corrected too. The executive cost-basis line now counts the scope's holdings ("0 of the 8 holdings in
   the investment scope", not "0 of 10"). The four pages that intentionally stay household-wide (Data Sources &
   Quality, Valuation Sources & Dates, Appendix Holdings and Accounts) now say so whenever an account or liability is
   outside the scope.
2. **No doubled full stop.** An advisor-written action title that ends with a full stop printed ".." in the
   Implementation list (backlog 16). A title's own closing full stop is dropped before the list adds its own, and an
   abbreviation such as "Inc." keeps its full stop and gets no second one.
3. **Codex threads.** The two outdated threads on #193 (C8 and C9) are resolved once their fixes are confirmed still
   present on the final head.

**Contract impact.**
- *Consumers:*
  - the draft preview (`proposal-pdf/[id]`) and the draft variant of the final-PDF route, both through
    `ProposalPdfTemplate` with `draftScopeAccountIds`;
  - the executive-v2 client document of an approved version (cost-basis line and household labels only).
- *Unchanged:* the advisor record (already scope-labelled, and `exec2` excludes it), executive-v1 and unmarked versions
  (all gated on `exec2`; their byte-for-byte hashes are rerun), snapshots, fingerprints, the store (`STORE_VERSION` 13),
  backups, migrations, the connector and Copilot.
- *No new calculation path:* the draft's desk is `evaluateDesk` with the same arguments the executive section has
  used since C8.
- *Persisted or frozen:* nothing; executive-v2 is unreleased, so no production version's document changes.
- *Tests:* the C8 assertion that the excluded IRA never appears in Your Proposal becomes "appears only in the
  household-context line", the form an approved version already prints. C9's cost-basis pattern and the C4 risks
  test take the scoped wording.

**Result (test-first).** The impact note and nine failing tests were committed first (`b68ad6c`); the fix followed
(`65af992`). On the fictional excluded-account case (Okafor Joint Brokerage in scope, a fictional $3.08M IRA outside it):
- The draft preview, the draft PDF and the approved client proposal print the same supporting pages: "Investment
  scope $3.45M, 8 holdings, 1 of 2 accounts", "Household net worth $6.53M", "By Asset Class (investment scope) Equity
  87.2%", "Proposed portfolio (investment scope) Equity 84.3%". "Investible Assets $6.53M" no longer appears. Only page
  furniture differs (watermark, issuance line, "from the current draft" or "from approved version 1").
- The executive cost-basis line reads "0 of the 8 holdings in the investment scope". "0 of 10" now appears only on
  Data Sources & Quality, under its household label.
- Data Sources & Quality, Valuation Sources & Dates and both appendices each say once that they cover every holding,
  including the IRA outside the scope.
- The advisor record is unchanged: its scope table and "Readiness, valuation and exchange-rate checks cover the whole
  household."
- "Reduce Apple Inc." prints once with its own full stop; "Trim the Apple position." no longer prints "..".
- Executive-v1 and unmarked versions reprint byte for byte (hashes rerun).

Checks: typecheck, eval and build pass. The focused file passes (52 tests). The full suite passes except the four
container-only real-Chromium page-notice tests, the known failures in this container. Evidence: real PDFs from the
built candidate's route and in-browser draft-preview screenshots from an isolated origin, in
`docs/evidence/c10-release-corrections-2026-12-28/`.

## 15. Integrated release review (C7, 27 December 2026)

**Integration.** The six correction PRs, each Codex clean on its final head with CI green (including real
PostgreSQL), were merged into `feat/advisor-workflow-quality` by fast-forward at their reviewed heads: #200 `8444ab8`,
#201 `67cabd4`, #202 `6f9cb7d`, #203 `2a9da7e`, #204 `acfc9bd`, #205 `c11c514`. Codex's review of #193 at `c11c514` then
found one P2, corrected test-first in C8 (#206 `21327c7`), and its review at `21327c7` one more, corrected in C9
(#208 `355636e`); both were fast-forwarded. PR #193's runtime code is `355636e`;
the documentation commit after it changes no runtime code. Nothing was merged to `main` or deployed.

**Checks** (cloud only; fictional data; scripted connector, no model calls):

| Check | Result |
|---|---|
| CI on `c11c514`, `21327c7` and `355636e` (typecheck, tests, eval, build; connector on real PostgreSQL) | Green |
| Codex on each correction head | No findings on the final heads; findings on earlier heads were fixed test-first, each with an impact note. On #193 at `c11c514`: one P2 (a draft's executive scope), fixed in C8; at `21327c7`: one P2 (sale types in the executive tax lines), fixed in C9. #206 at `21327c7` and #208 at `355636e`: no findings |
| Local full suite at `355636e` (cloud container) | Typecheck 0; 3278 passed, 44 skipped. The 4 real-Chromium page-notice tests fail in this container, as on `c11c514` and earlier heads; CI's run is green. Eval 0; build 0. [evidence.txt](../advisor-workflow-release-review-2026-12-27/evidence.txt) |
| Historical versions (executive v1 and unmarked versions reprint byte for byte; frozen inputs; issuance status) | 9 suites: 169 passed, 16 skipped without a database; the 16 pass on real PostgreSQL (below) |
| Both domains (`stratovell.vercel.app` and `atlas-proposal-engine.vercel.app`), on real PostgreSQL | 35 of 35 |
| Desktop and phone journeys, new household from statements and existing household with version 1 issued | 182 checks, 0 failed, 0 page errors |
| Backup and rollback | Below |
| Focused security review of authorization and proposal boundaries | No defect; [security-review.txt](../advisor-workflow-release-review-2026-12-27/security-review.txt) |

Journeys (run on a build of `c11c514`; C8 changes only a draft's executive section, which these journeys don't open, so it
was checked with a real-Chromium draft PDF from the C8 build, `c8-draft-excluded-account.pdf`; clicks per journey;
screenshots and both documents in the evidence folder):

| Journey | Checks | Clicks | Repeat visits | Advisor clicks to recover a refused submission |
|---|---|---|---|---|
| New household, desktop | 40 | 32 | 0 | 0 (Claude corrected at the same revision) |
| New household, phone | 41 | 32 | 0 | 0 |
| Existing household, desktop | 47 | 40 | 1 | 0 (3 for **Ask Claude to revise**) |
| Existing household, phone | 48 | 40 | 1 | 0 (3 for **Ask Claude to revise**) |

Client proposal length: 18 pages for the new household's version 1 (was 20) and 16 for the existing household's
version 2 (was 18). Advisor record: 13 and 14 pages. The executive proposal is pages 1 to 3: the cover, then Your
Proposal over two pages (objectives; allocation now, recommended and target; what changes; the strategy and why;
liquidity; risks, trade-offs and uncertainties; implementation). Supporting detail follows on pages 4 to 14,
disclosures on page 15 and appendices after. Version 1 of the existing household is unchanged throughout (`v1Same`).

**Backup and rollback.** Details in [backup-rollback.txt](../advisor-workflow-release-review-2026-12-27/backup-rollback.txt).

- A backup made by production's code (`1465c3d`) with two approved versions restores on the candidate unchanged, and
  each version's fingerprint matches.
- A backup made on the candidate with versions approved on it is refused whole by production's code ("Unrecognized
  keys: clientProposal, requiredDiscovery, withdrawalReserve"); nothing is restored or changed. Its final-PDF route
  also refuses those versions. That is the rollback cost already recorded for PR 5 and C4: such a backup waits for the
  release to return.
- `STORE_VERSION` stays 13; no database migration (the hosted migrations are identical to production's).

**Plugin 0.1.3.** `stratovell-plugin-0.1.3.zip`, sha256 `359082f17a349c7e3d2107bb4fd20d3db4c2f12772d361984efebc8885939f05`.
Changes: the preflight with `check_allocation`, what to do when a decision is already saved, keeping within the call
budget, and links to `tylerbarnard23-PM/stratovell`. Against a deployment of this candidate (12 tools) 0.1.3 and 0.1.2
are both compatible, and the check's token is revoked. Against production's tool list (11 tools, read from its source
offline) 0.1.3 is incompatible and 0.1.2 compatible
([plugin-vs-production.txt](../advisor-workflow-release-review-2026-12-27/plugin-vs-production.txt)). Installing
means removing the old plugin, uploading the zip, connecting and sharing again; rollback is the same with 0.1.2 (sha256
`d8aeeecf591b07fb0e66a1eb29cb58446b0c4005971104344910018bd00d731d`, unchanged and pinned by a test). Not published.

**Genuine claude.ai validation.** Previews are behind Vercel Authentication and aren't on the connector's origin
allowlist, and the OAuth callback is claude.ai's only, so a genuine connection can't reach a preview, and neither
protection should be relaxed. The simplest safe route is a short production window once the owner approves it:
promote the reviewed head, keep plugin 0.1.2, run [the walkthrough checklist](ADVISOR_WALKTHROUGH_CHECKLIST.md) with
fictional households, and roll back to deployment `dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL` (GitHub deployment 8825267390,
`1465c3d`) if needed. No new infrastructure.

### Remaining limitations, honestly sorted

**Confirmed defects.** None open. Two were found during this review, both in the new executive section, and both
fixed test-first: Codex on #193 at `c11c514` showed that a draft's executive figures counted accounts outside the
reviewed alternative's scope (C8, #206), and at `21327c7` that its tax lines missed sales made by `raise_cash`,
`reduce_concentration` or a negative `rebalance` (C9, #208).
Every Part 1 item has a regression test that failed first (sections 12 to 14). The genuine walkthrough may find more.

**Usability improvements** (not defects):

- The executive page says "The recommended mix differs from the target mix" without saying, on that line, that the
  extra cash is the withdrawal reserve. The strategy and Why lines say so; the line itself could.
- The whole client document is still 16 to 18 pages. The executive part is three pages; the rest is supporting detail,
  disclosures and appendices. A shorter "meeting pack" (executive pages and disclosures only) would need the owner's
  decision on what a client must receive.
- Each trade group is checked on its own against reserves, so in an account already below its reserve Claude must
  raise the difference within the group that buys there.
- ~~A draft's supporting pages show the household's figures, while its executive section (since C8) and an approved
  version show the investment scope.~~ Fixed in C10: one investment scope throughout, with excluded accounts named as
  household context.
- Installing a new plugin version takes four steps (remove, upload, connect, share again).
- The 30-call budget is enough for the measured workflows (6 to 14 calls per update) but a session that simulates
  every position before submitting can run out; options are in section 14, and the limit is unchanged.
- Cosmetic: one doc comment in `src/store/useStore.ts` now sits above the wrong function.

**Unverified risks:**

- No genuine claude.ai session has run against this candidate. Whether Claude follows the preflight with 0.1.2's
  skill, and real call counts, are unmeasured.
- The 0.1.3 upload and connect flow in claude.ai hasn't been exercised; only the package checks have.
- Phone results come from a phone-sized Chromium window, not real devices or Safari.
- Advisors haven't reviewed the partly funded and departure wording, or the executive proposal, in a real meeting.
- ~~Production rollback was exercised for #192, not for this candidate.~~ Rehearsed for this candidate on a persisted
  browser workspace on 28 December (section 16): nothing lost or rewritten; the rollback-period limits are listed there.
- Marketplace and directory policies change; [MARKETPLACE_DISTRIBUTION.md](MARKETPLACE_DISTRIBUTION.md) records them
  as read on 27 December 2026, and the ChatGPT path is designed, not built.

**Competitive product opportunities:** the table in section 10 still stands (interactive client presentation,
side-by-side scenarios, cash-flow modelling, fees and income, configurable templates, custodian and CRM integration).
Distribution through the Claude directory is the nearest opportunity, because the connector and plugin already exist;
ChatGPT can reuse the same backend, tools and approval workflow ([MARKETPLACE_DISTRIBUTION.md](MARKETPLACE_DISTRIBUTION.md)).

**Next recommended actions:** superseded by section 17 after the production release.

## 16. Rollback rehearsal on a persisted browser workspace (28 December 2026)

The owner's release instruction of 28 December asked for the rollback to be tested on the advisor's own browser
workspace, not only on backup files. Details, raw storage hashes, PDFs and backups:
[rollback-rehearsal-2026-12-28](../evidence/rollback-rehearsal-2026-12-28/README.txt).

**Setup.** One isolated origin, one persistent Chromium profile, one disposable PostgreSQL database and one credential
key for every build; only the server code changed. Production `1465c3d` and the candidate `65af992` (the runtime of
#193's head `8db7736`; the rest is docs). Fictional Okafor household, scripted connector client, all in the cloud.

**Sequence.**

1. Production restores its own backup (version 1 approved) and exports one.
2. The candidate opens the same workspace. The stored workspace is byte-identical; nothing is migrated.
3. The candidate approves version 2 with the new fields ($150,000 within one year, the withdrawal reserve, the executive
   proposal), after sharing, a refused and a corrected submission. 47 checks pass.
4. Rollback to production. Nothing is lost or rewritten. Production refuses version 2's PDFs (HTTP 422) and refuses to
   export a backup ("contents don't match its fingerprint", production's wording: the contents are intact). It offers
   "Approve version 3"; approving it adds version 3 in production's layout and keeps versions 1 and 2 byte-identical,
   and the liquidity fields stay in storage.
5. Roll-forward to the candidate. The workspace is byte-identical to the end of step 4. All three versions reprint,
   version 2 matching its issued PDF except the issue time. Backups export again.

**Assessment.** No destructive rollback risk and no material regression, so no change before release. The
rollback-period limits are refusals or additions only:

- Versions approved on the release can't be printed or backed up by older code until the roll-forward.
- A version approved during a rollback lacks the release's liquidity safeguards.
- The Deliver screen's "changed after approval" note has an empty reason.

**Recovery instructions** (strengthened on 28 December 2026 at the owner's instruction). Historical data survives
a rollback, but the previous code can approve a new proposal without the release's liquidity safeguards. A rollback is
therefore a holding position, not a way of working.

1. **Fix forward first.** Correct the defect on a branch, review it, and promote the fixed deployment. Roll back only
   when production can't stay up long enough for a fix to be reviewed and promoted.
2. **Rolling back.** Vercel Instant Rollback to `dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL` (`1465c3d`), with no database
   change. After an Instant Rollback, Vercel doesn't promote later production deployments by itself until one is
   promoted again.
3. **While rolled back, suspend new approvals and issuance, for every household.**
   - Don't approve a version.
   - Don't issue a client proposal or an advisor record.
   - Don't take a Claude draft through to approval.
   - Advisors may open workspaces and read them. Reprinting documents the older code already issued is allowed.
   - Nothing in the older code enforces the suspension. The owner tells the advisors before the rollback, and again
     when the release is restored.
4. **Don't modify existing workspaces or backup files to force compatibility.**
   - Don't edit a backup to remove fields the older code refuses, and don't restore an edited backup.
   - Don't clear browser storage, delete versions or re-approve a version to get past a refusal.
   - The older code's refusals leave the data intact: HTTP 422 for a release-approved version's PDFs, and "contents
     don't match its fingerprint" when a backup is exported. Leave them in place until the roll-forward.
5. **Roll forward.** Promote the release, or the fixed deployment, again. Then open one affected workspace and check
   three things: every version reprints with its own fingerprint, a backup exports, and the stored workspace was not
   rewritten.
6. **A version approved during the rollback despite the suspension** stays in the record unchanged. If its household
   has a liquidity need, approve a new version on the release and give the client that one.

Version-aware, read-only protection that would enforce step 3 in the application is in the technical backlog
([POST_MIGRATION_BACKLOG.md item 17](POST_MIGRATION_BACKLOG.md#added-28-dec-2026-rollback-rehearsal)). It is not
implemented. It can only protect rollbacks to code that already contains it, so it does not cover a rollback to
`1465c3d` or to the current release.

The previous target, `dpl_6SCZfdVBUjq3DvnqwTnzC6Hop9gF` (`17dc0ec`, GitHub deployment 8809692086), stays available.

## 17. After the production release (28 December 2026)

#193 was released on 28 December, pinned to its reviewed head `fb6672a`. The merge commit is `c2044b3`, and the Vercel
production deployment is `dpl_CkFBJDxyxj11MyEvzhHcK8mcfmH8`. The rollback target is `dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL`
(`1465c3d`). The release record, with the live checks, is on #193.

**Next:**

1. ChatGPT runs the genuine claude.ai walkthrough with [ADVISOR_WALKTHROUGH_CHECKLIST.md](ADVISOR_WALKTHROUGH_CHECKLIST.md),
   using plugin 0.1.3 with 0.1.2 as the fallback. It reports connector calls per share update.
2. The owner decides the next development phase from that report. The 30-call budget stays unchanged until genuine
   usage evidence exists. Development is not complete.

**Distribution (unchanged order):** the Claude directory first, because the connector and plugin already exist; then
ChatGPT compatibility on the same backend, tools and approval workflow
([MARKETPLACE_DISTRIBUTION.md](MARKETPLACE_DISTRIBUTION.md)). Nothing is submitted or published, and no subscription
is bought, without the owner.

**Opportunities kept on the roadmap** (none started):

| Opportunity | Where it is described |
|---|---|
| Interactive client presentation (presentation mode, shareable view) | section 10 |
| Side-by-side proposal scenarios | section 10 |
| More concise client meeting packs (the client proposal is still about 16 to 18 pages) | section 15; [POST_MIGRATION_BACKLOG.md](POST_MIGRATION_BACKLOG.md) |
| Fees and income analysis | section 10; [R16](R16-cost-and-income-comparison.md) |
| Private ChatGPT integration testing, before any listing | [MARKETPLACE_DISTRIBUTION.md section 3](MARKETPLACE_DISTRIBUTION.md#3-chatgpt-the-plugin-directory-second) |
| Controlled financial advisor usability testing with synthetic scenarios | [R25](R25-advisor-usability-and-accessibility.md) |

None of these needs new infrastructure to plan. Each is the owner's decision to start.

**Next-phase assessment** (read-only, 28 December 2026). [NEXT_PHASE_ASSESSMENT.md](NEXT_PHASE_ASSESSMENT.md) covers the
first three opportunities in depth: the advisor problem, competitors, the experience, engineering scope, dependencies
and acceptance criteria. It also lists the outstanding marketplace prerequisites. Nothing is started.

**Acceptance package** for ChatGPT's genuine claude.ai walkthrough:
[docs/acceptance/genuine-claude-2026-12-28](../acceptance/genuine-claude-2026-12-28/README.txt).
