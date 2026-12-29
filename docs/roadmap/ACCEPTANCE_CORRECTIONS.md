# Acceptance corrections (29 December 2026)

ChatGPT ran a supplemental, independent walkthrough from an advisor's perspective on production. Production was
`a32479c` (`dpl_FahYjnVnRCweGUM3DqneD55MakoL`), which runs the #193 release. The core workflow passed. This document has
four parts:
- the findings, with the owner's corrections;
- the contract impact note, written before any code change;
- the rulings made while correcting;
- the results.

Branch: `awq/acceptance-corrections`, from `a32479c`. Nothing here merges or deploys without the owner's explicit
authorization after independent review.

## 1. Findings and the owner's priority order

### Phase 1: material workflow findings

1. **Manual sizing.** Choosing Reduce against a holding without an amount previews a 50% reduction. Any recommendation
   that changes a holding's value must be sized explicitly.
2. **Concentration.** Correct the largest-holding figures and wording in proposal review, the meeting view and new
   documents:
   - count standalone recommendations as well as linked trade groups;
   - give the largest holding before and after the proposal, including when a different holding becomes the largest;
   - keep an individual holding separate from aggregated issuer exposure.
3. **Liquidity and funding wording.** Keep five things apart:
   - current recorded cash;
   - simulated draft cash;
   - approved proposed cash;
   - required reserves;
   - unfunded withdrawals.

   An unapproved simulation must never imply that the client's actual withdrawal is funded.
4. **Approval and unresolved risks.** Show material uncertainties prominently before approval:
   - unknown cost basis and tax;
   - remaining concentration;
   - material departures from the allocation targets;
   - stale valuations;
   - unconfirmed assumptions and implementation dependencies.

   Keep technical readiness apart from investment suitability and completeness. No gate is weakened, and no missing
   financial fact is invented.
5. **Document accuracy.**
   - Fix the inconsistent unchanged-holding counts, including cash.
   - Fix orphaned headings, unnecessary blank space and inconsistent physical page numbers in new advisor records.
   - Investigate how bond quantity and price are checked when bonds are priced per 100 of face value.

   Historical approved versions, fingerprints and documents are preserved, and nothing issued is rewritten.

### Phase 2: workflow usability

6. A confirmed bulk action that marks missing cost basis as Unknown. It never overwrites a known value and never
   substitutes zero.
7. Correct the misleading statement-confirmation and discovery status wording.
8. **Resolve the reserve** leads to meaningful choices instead of only pointing at the problem.
9. A simpler manual proposal workflow, and Claude connector instructions that match the current release.
10. Readiness explanations tell an infeasible recommendation apart from one that is only awaiting approval.

### Approved priority order (owner, 29 December 2026)

1. Acceptance testing and material corrections (this work).
2. Side-by-side portfolio and proposal scenario comparisons.
3. A concise client meeting proposal of about 4–5 pages.
4. Enhancing the existing interactive client presentation (the meeting view).
5. Claude marketplace readiness.
6. ChatGPT integration.

The existing comprehensive client proposal (about 19 pages) and the detailed internal advisor record stay available.
Items 2–6 don't start during this correction phase. Each reuses what exists: the alternatives and the shared
evaluator, the approved snapshot, the executive layout and the meeting view.

## 2. Contract impact note (written before any code change)

**Unchanged:**
- `STORE_VERSION` stays 13. No database migration, new infrastructure, provider, paid data or AI call.
- `MAX_CONNECTOR_CALLS` stays 30.
- Storage keys, the backup format identifier and Atlas compatibility identifiers.
- Plugins 0.1.2 and 0.1.3 stay compatible; the connector's tool list and schemas don't change.
- Every existing readiness and approval gate stays. Where a gate changes, it only gets stricter for new work, and only
  where stated below.

| Area | Impact |
|---|---|
| Engine and ordering | **Affected.** See the note below the table. |
| Desk and previews | **Affected.** The desk, the contextual preview and the Recommendations preview all read the evaluator above, so they agree. An unsized action previews as "Enter an amount" with no figures. The proposal-level concentration and the liquidity cash bases are new outputs of the shared engines (`exposureEngine` / a shared concentration summary, and `liquidityPlan`). No page computes its own. |
| Store paths | **Evidence (6).** The confirmed bulk action already exists (`RecordMissingCostBasis` and the store's `recordMissingCostBasisUnknown`, on Accounts & Assets and Prepare). It is reused, not duplicated: Review and compare now offers it too. It sets the existing `costBasisUnknown` marker only where no cost basis is recorded and no marker exists, after re-checking the holdings it showed. Known values are never touched, and zero is never written. No store action is added or changed. Approval, rejection, undo and delete paths are unchanged. |
| Readiness | **Affected (wording only), browser and final-PDF route alike.** 10: an infeasible action and one awaiting approval get different explanations from the same readiness evaluation. 1: an unsized action in a new proposal is reported as not executable, and approval was already refused for it. No gate is relaxed. The final-PDF route keeps every gate and reads the same snapshot evaluation. |
| Copilot / connector | **Evidence.** The scope and preflight read the shared desk. An unsized action Claude could never create (its schema requires sizes) is reported as not applied rather than at 50%. No schema, tool or version change. |
| Backups | **Affected (marker value).** `CLIENT_PROPOSALS` gains `executive-v3`, so the strict backup schema accepts it. Older code rejects a backup holding an `executive-v3` version. This is the same rollback limit the previous marker had, and it is covered by section 16's recovery instructions (fix forward; no edited backups). Export, restore and reload are tested. |
| Transitions | **N/A.** No change to deleting, reclassifying or recurrencing a referenced holding or account. |
| Alternatives | **Evidence.** Concentration and liquidity are evaluated for the reviewed alternative alone, as now. |
| Money semantics | **Affected.** See the note below the table. |
| Documents | **Affected, gated by marker.** See the note below the table. |
| Privacy and authority | **N/A.** Fictional data only. No new service, key or provider. Advisor authority is unchanged: Stratovell states uncertainties and never judges suitability. |

**Engine and ordering (1).** Today `applyRecToValue` sizes a sale-type action saved with no amount and no target at
50% (reduce, reduce_concentration, pay_down_debt) or as a full exit (sell, raise_cash). The new behaviour:
- In every new evaluation, such an action is not applied. It is reported as a blocked unit with cause `unsized`: "needs
  an explicit amount (100% for a full exit)".
- An approved version whose stored results were produced with the old implicit sizes is still checked and reprinted with
  those sizes, through a legacy evaluator option. This mirrors the existing `allowBelowZero` handling. Fingerprints are
  `contentHash({alternative, inputs})` and don't change.

**Money semantics (3).**
- The liquidity plan states three cash bases separately: recorded cash today, cash in the working draft, and cash under
  the approved recommendations.
- "Funded" is said only when the approved recommendations hold the reserve.
- A draft that would hold it says so as a simulation, alongside what is recorded today.
- Reserves and unfunded amounts keep their current calculation.

**Documents (2, 5).**
- New versions freeze `clientProposal: "executive-v3"`. Its client PDF and meeting view state concentration before and
  after, and name a different largest holding where there is one. They keep an individual holding apart from aggregated
  issuer exposure, and count unchanged holdings with cash lines included, saying so.
- Its advisor record prints physical page numbers, keeps headings with the content that follows, and drops forced
  blank space.
- `executive-v1` and `executive-v2` versions reprint exactly as approved, as the meeting view shows them.
- Nothing already issued is rewritten.
- The comprehensive client proposal and the advisor record both stay.

**Bond pricing (5), investigation first.** The import and the holding data-quality check share `quantityPriceBasis`
and `quotedPer100`. Two places don't:
- the value check behind Confirm holding values and statement confirmation (`valueReview.valueFlags`) accepts per-100
  for any instrument, so a share whose value is 100× too small passes;
- manual entry in the import centre fills the value as quantity × price, which is 100× too high for a bond priced per 100.

Both are corrected to use the shared convention. Nothing already recorded changes.

## 3. Rulings

Recorded as they are made, each with what it costs if wrong.

| # | Finding | Ruling | Cost if wrong |
|---|---|---|---|
| R1 | 1 | A Reduce, Sell or Increase saved without an amount is not applied in any new evaluation (draft, approval, readiness, Copilot, connector); the card says the amount is missing and readiness names it. This includes a legacy live action approved without an amount: it must be restated before it executes. | A live workspace with such an action shows it as not executable until the advisor enters the amount. |
| R2 | 1 | An approved version whose stored results match only the old implicit size keeps that size: the template and readiness evaluate it under the rule it was approved with (`approvedUnderRule`), so its document reprints unchanged and its fingerprint still verifies. Its per-action effect tables, funding notes and sale previews are computed with its sizes stated as they then were (`withImplicitSizeStated`), and only a version approved before the zero floor prints them without; the client PDF, advisor record and meeting view match the `a32479c` output byte for byte (Codex review of `00b3337`). | Such a version stays issuable at the size it was approved with, which is what was approved. |
| R3 | 1 | The bundled sample recommendations are left as they are; none is an unsized value-changing action. | None found; a future sample with one would show as not executable. |
| R4 | 2, 3, 5 | One new layout marker, `executive-v3`, carries every document change in this correction (concentration sentences, funding basis, unchanged count, record layout). Versions under `executive-v1`, `executive-v2` or no marker reprint byte for byte. | Older production code rejects a backup that holds an `executive-v3` version: a documented rollback limit, as with `executive-v2`. |
| R5 | 2 | The concentration line on Review and compare shows for any draft with a changing action, standalone or grouped, and is labelled "Concentration". | A draft with only Keep current shows no line; nothing changes, so nothing to report. |
| R6 | 2 | Combined issuer exposure groups only single-issuer securities by their recorded issuer (CIK, else published name). Funds are never grouped and never looked through. A new investment the proposal buys takes its identity from its destination: the candidate's identifier (the advisor's confirmed one first) and the advisor's reviewed security type. The same new security bought in two accounts is therefore one combined exposure (Codex review of `e1b96e7`). While any in-scope investment has no value, the scope's total is unknown, so no share and no largest holding is stated; the unvalued investments are named instead (Codex review of `6b97924`). | Two share classes of one issuer without a recorded issuer are reported separately. |
| R7 | 3 | Funding basis: "recorded" when recorded eligible cash already holds the reserve; otherwise "approved" when the approved actions alone hold the reserve (the same evaluation with only approved actions, so an unrelated unapproved action such as a Hold doesn't change it; Codex review of `9cf2515`); otherwise "simulated". The recorded cash is the eligible cash line valued as the desk values it, a locked approved value first (Codex review of `6b97924`). Only "recorded" may say the withdrawal is funded today. A reserve smaller than the withdrawal ("partial") is never said as funding the withdrawal: the approved or simulated actions fund the reserve, and the rest of the withdrawal is stated again beside it (no recorded funding, or relying on the advisor's note) on Proposal › Liquidity, Before you approve and the approval uncertainties. Recorded cash that isn't known reads "not known", never $0 (independent review of `bdb9512`). | An approved but unplaced plan reads "funded once those trades are placed", never "funded". Live wording only: no PDF, approved version, backup or connector carries it. |
| R8 | 4 | The open points before approval are informational and never a gate. They are worked out from the approved view of the records the version would hold. A dependency is reported only when an account's buys exceed its current cash and the same account has sales. Concentration counts only single-issuer, non-fund holdings at or above 8% of the scope, including a new investment the proposal buys, read with the advisor's reviewed classification. A holding counts as sold for the tax facts when its value falls, and also when an action sells a lot without the value falling (a same-exposure swap, or a sale offset by a purchase of the same holding). The last two rules came from the Codex review of `88554c0`. | A dependency funded across accounts isn't listed; the existing funding and readiness checks still apply. |
| R9 | 5 | The unchanged count in the client story counts holding lines as the change list does, cash included, and says so ("cash included"). The advisor record's trace adds the unchanged line count. Earlier markers keep their sentence. | None beyond R4. |
| R10 | 5 | An `executive-v3` advisor record prints as one flow after its cover: sections continue below each other instead of each starting a page; the footer is the margin-box footer numbered by physical page (the cover unnumbered, as in the concise client document); headings and section headers stay with the text after them; one page-fixed watermark replaces the per-section ones. On screen the record is unchanged. | A long table can still break across pages (rows don't split). |
| R11 | 5 | Bonds priced per 100 of face value: the Holdings review flag uses the shared `quantityPriceBasis` and `quotedPer100` rule, so only an instrument quoted per 100 (a recorded bond type, or fixed income identified by CUSIP or ISIN) may match per 100. Manual entry of a fixed-income holding without a market value asks whether the price is per unit or per 100 of face value and doesn't default either; choosing per 100 records the instrument as a bond. | A share or fund matching only after dividing by 100 is now held back from bulk confirmation for a one-by-one check. |
| R12 | 6 | The existing confirmed action (`RecordMissingCostBasis`) is offered in Review and compare when the tax facts list a cost basis that isn't recorded and that the action would record. Its scope stays `costBasisMissingIds` (taxable accounts, and brokerage accounts whose tax treatment isn't recorded). A missing basis in another kind of account with no recorded treatment is still listed among the tax facts and the open points before approval, and is recorded on the holding itself. The browser run found the first version offering the action beside such a sale, where it listed other holdings and left that one unrecorded; a regression test covers it. | An advisor with such an account records its basis individually. |
| R13 | 7 | Wording only. The statement confirm step says that the statement's values add up to its total and how many of them also pass every check; its button names how many values it confirms. A discovery section is "Complete" only when every required answer is the client's own and nothing else in it is left to review; otherwise it reads "Required complete" with what that rests on (answers recorded as Unknown or Declined, answers to review). The overall count says the same. The evaluator, counts and gates are unchanged. | Older screenshots and walkthrough notes quote the earlier wording. |
| R14 | 8 | A reserve shortfall's step is "Choose how to resolve it" and opens a panel on the Proposal screen with the evaluator's figures and three resolutions: add a sale in that account (the recommendation editor), keep the reserve in another account, or change the reserve (the withdrawal reserve on Prepare, an account's own reserve on its funding rule). Each opens the advisor's own edit; nothing is sold, moved or changed by choosing. Approval keeps its gate. | One more click than a direct link to the reserve form. |
| R15 | 9 | A proposal the advisor writes by hand (their own recommendations in it, nothing shared with Claude, nothing Claude drafted) folds the Claude workspace behind "Prepare with Claude instead (optional)"; step 1 becomes "Check the inputs", which stay open. Before anything is written, or once Claude is involved, step 1 is as before. The connector steps name plugins 0.1.3 and 0.1.2 as adding the same connector. No connector, tool, schema, plugin package or call budget change; nothing is published. | An advisor who writes one recommendation and then wants Claude opens one line first. |
| R16 | 10 | The proposal facts count the waiting recommendations the shared draft desk can't carry out as entered (a blocked unit: no amount, a reserve breach, a partial linked group), with the evaluator's reasons. The status line names them apart from those that only wait, and when none of the waiting ones can be carried out the next action is to correct them, not approve them. The status word itself is unchanged; no gate changes. | Where a reserve breach is also the liquidity step, the line names it twice in two forms. |

## 4. Results

Branch `awq/acceptance-corrections`; checked at `ba9a1f1` (runtime). Later commits change documentation only. Draft PR
[#212](https://github.com/tylerbarnard23-PM/stratovell/pull/212). Evidence:
[browser-and-pdf-evidence.txt](../acceptance/corrections-2026-12-29/browser-and-pdf-evidence.txt).

**Regression tests.** `tests/acceptanceCorrections/` holds 16 files and 53 tests, all fictional. Each finding's tests
failed on the baseline (`65af992`, the same source as production `a32479c`) or on the branch before its fix, and they
pass now. Existing tests whose wording or links changed on purpose were updated, with comments:
`tests/accounts/suggestions.test.ts` and `tests/advisorWorkflow/approveBlockers.test.ts`.

**Automated checks (cloud container, `ba9a1f1`).**
- Typecheck: clean.
- Full suite: 3339 passed and 44 skipped. 4 failed, all in `tests/pdfPageNotice.test.ts`, which fails identically on
  the baseline in this container's Chromium. CI is the authority for it. The two private-PDF tests are among the skips.
- Extraction eval: 2 of 2 passed.
- Production build: passed.

**Browser (isolated `*.localhost` origins, fictional Harrow sample, before versus after).**
- Manual sizing: a Reduce with no amount now says it can't be applied, instead of previewing half the position.
- Readiness: the status line names it as not executable as entered, instead of "waits for your approval".
- Manual path: step 1 becomes "Check the inputs" and the Claude workspace folds behind one line.
- Reserve shortfall: the resolution panel offers three choices. On a phone there is no horizontal overflow.
- Cost basis: the review action appears only where it records the reported basis. This browser run found the first
  version offering it beside an out-of-scope sale; that is fixed in `ba9a1f1` with a regression test.

**PDF (real Chromium, fictional Okafor version).**
- A new advisor record prints in 9 pages instead of 13. Its footers carry physical page numbers 2 to 9, the cover is
  unnumbered, and no heading ends a page.
- An `executive-v2` version reprints byte for byte, with its fingerprint unchanged.

### Remaining acceptance gaps and limitations

- **Statement and discovery wording (finding 7)** is covered by tests only. The sample has no Unknown or Declined
  required answers, and the statement confirm step needs an import, so neither was exercised in the browser.
- **Unknown cost basis in the review's tax line.** Once a basis is recorded as Unknown it is still listed under "Tax
  facts not recorded", because gains still aren't estimated. Before you approve says "is recorded as Unknown"
  precisely, but the review heading groups the two states together.
- **Bulk action scope (R12).** Missing cost basis in an account with no recorded tax treatment that isn't a brokerage
  account is recorded one holding at a time.
- **A reserve shortfall that the evaluator doesn't block** (a withdrawal reserve breached by an otherwise executable
  purchase) stays in the liquidity gate and Before you approve, and the recommendation reads as waiting for approval.
  That is how the gate is defined; no gate changed.
- **Long tables in the advisor record** can still break across pages, although rows don't split (R10).
- **Genuine claude.ai acceptance** of the connector wording (plugins 0.1.3 and 0.1.2) was not repeated. Only the
  owner's walkthrough can confirm it; no scripted client stands in for it.
- **Nothing is merged or deployed.** Production stays `a32479c` until the owner authorizes a release after
  independent review.
