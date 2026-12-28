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
| Store paths | **Affected (6 only).** One new store action marks missing cost basis as Unknown for the holdings the advisor confirms. It sets the existing `costBasisUnknown` marker only where no cost basis is recorded and no marker exists. Known values are never touched, and zero is never written. Approval, rejection, undo and delete paths are unchanged. Current holdings are otherwise never mutated. |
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

## 4. Results

To be completed with the draft PR: before/after evidence, automated and browser results, rendered PDF checks, remaining
limitations and the exact commit.
