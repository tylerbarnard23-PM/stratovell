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
| 3d | Connector readiness differs from Stratovell's | Plausible, to be measured in PR 3: `check_proposal_readiness` evaluates the shared snapshot (masked brief, actions and approvals as shared, no source documents), the app evaluates the live workspace | Two inputs to one evaluator; investigation only, nothing personal added to the share. |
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
  additive field on the working draft (`liquidityPlan`: answer hash, account, reserve, currency, confirmedAt,
  assumptions); absent means none, older builds ignore it. The backup schema accepts it (optional), restore keeps it.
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
  No client names, account numbers or notes leave Stratovell.
- **Compatibility identifiers.** No storage key, backup identifier, cookie or credential name changes.

## 4. Acceptance (integrated branch)

New household from statement upload, and an existing household with issued versions and abandoned drafts, on desktop
and phone: the 60/35/5 scenario, the unresolved $250,000 withdrawal, a revised liquidity scenario, Microsoft Keep,
an unsuccessful Claude submission, its correction, approval, both documents and Stop sharing. Clicks, repeat visits and
recovery steps are measured; failures and limitations are recorded as found, and test facts are never changed to pass.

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
