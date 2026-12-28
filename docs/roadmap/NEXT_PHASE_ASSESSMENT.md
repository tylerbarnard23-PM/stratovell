# Next-phase assessment: three competitive improvements (28 December 2026)

This is a read-only assessment for the owner. It assesses three possible improvements: an interactive client
presentation, side-by-side proposal scenarios, and a concise client meeting pack. **Nothing here is started.** The owner
chooses the next priorities after reviewing ChatGPT's genuine claude.ai acceptance findings. The assessment also
restates the distribution plan and lists what is still missing before any marketplace submission. Nothing is submitted
or published.

Production when this was written: `705ad56` (#210, docs only, on top of the #193 release `c2044b3`). Development is
not complete.

## Shared rules for all three

These rules restate [CLAUDE.md](../../CLAUDE.md) and the [contract checklist](../CONTRACT_IMPACT_CHECKLIST.md) for this
work. They aren't new policy.

- **One calculation path.**
  - Every figure comes from the existing engines: `evaluateDesk` and `compareAlternatives` (`src/engines/allocationDesk.ts`),
    `proposalEngine`, `clientLiquidity` and `liquidityPlan`, `taxFacts`, `costIncome` and `complianceEngine`.
  - No feature adds a calculation of its own in a page, a component, a route or the Copilot.
- **One approved record.**
  - Client-facing figures for a version come only from its frozen snapshot: `buildSnapshot`, `snapshotTemplateProps`
    and the fingerprint (`src/engines/approvedSnapshot.ts`).
  - A draft is always labelled a draft.
  - The browser gates and the final-PDF route's gates (`src/app/api/proposals/[id]/generate-pdf/route.ts`) apply
    unchanged.
- **History stays put.** A version approved before a change reprints exactly as approved. New layouts follow the
  existing pattern of a layout marker frozen with each new version, as `clientSections` and `clientProposal` do.
- **Persisted changes are a contract change.**
  - Any new persisted field or enum value needs an impact note first and a rollback rehearsal.
  - The rollback rehearsal showed that the previous code's strict backup schema refuses unknown fields. Prefer designs
    with no persisted change.
  - Where a persisted change is unavoidable, it is a reason to schedule the version-aware recovery protection
    ([backlog item 17](POST_MIGRATION_BACKLOG.md#added-28-dec-2026-rollback-rehearsal)) first.
- **Other limits:**
  - No new infrastructure, paid data, model or provider change.
  - `STORE_VERSION` stays 13, and storage keys and backup identifiers stay unchanged.
  - The 30-call connector budget is unchanged.

Competitor capabilities below come from the
[22 October review](../research/2026-10-22-advisor-ux-review.md) and its public sources (C1 to C21 there). They were not
re-verified for this assessment, and they describe what vendors publicly document, not measured parity.

## 1. A concise client meeting pack

**Advisor problem.**
- The client proposal is 16 to 20 pages: 20 for the new household's version 1 and 18 for the existing household's
  version 2 (section 10 of [ADVISOR_WORKFLOW_QUALITY.md](ADVISOR_WORKFLOW_QUALITY.md)).
- The executive section comes first, but a client meeting needs a short handout. Today an advisor would print the
  whole document or cut pages by hand. Cutting pages by hand loses the version's fingerprint and can drop the
  disclosures.

**Representative competitor capabilities.**
- Koyfin documents one-page summaries and reusable report templates (C14).
- VRGL documents configurable proposal templates and PDF and PowerPoint output (C3, C4).
- CapIntel generates presentations from its comparison workflow (C1, C2).

**Expected experience.**
- Deliver offers a third document for an approved version: **Meeting pack**, beside Client proposal and Advisor record.
- It holds about four pages:
  1. The executive summary.
  2. Your proposal (current, proposed and, where set, target).
  3. Liquidity and the reserve.
  4. Implementation, followed by the required disclosures and the version's fingerprint.
- Its first page names the full client proposal and points to it.
- A draft meeting pack is watermarked as a draft, as the draft client proposal is.

**Engineering scope.** Small to medium; one PR.
- A section selection in `ProposalPdfTemplate` that reuses the executive-v2 sections. No new figures.
- A layout marker frozen with versions approved after the change. Older versions don't offer the pack, or print it from
  their own marker, never a newer layout.
- The PDF route, Deliver and `pdfDocuments` need a new document type. `PdfDocumentType` is persisted in `pdfHistory`
  and in backups, so this is a contract change with rollback cost. An alternative is to record the pack as a
  `client_proposal` variant.

**Dependencies.**
- **Owner decision:** what a client must receive at a meeting, and whether the pack is an issued, recorded document or
  an unrecorded handout.
- The existing disclosures.
- Backlog item 17 if a new persisted document type is chosen.

**Acceptance criteria.**
- **Same figures:** every figure in the pack equals the same figure in the client proposal of the same version. A text
  comparison of the two PDFs checks this.
- **Same record:** the pack prints the same fingerprint.
- **Same gates:** the pack is refused wherever the client proposal is refused, in the browser and in the route.
- **History:** versions approved before the change reprint byte-identically except their issue time.
- **Length and audience:** at most five pages for both fictional households. The disclosures are always present.
  Advisor-only content never appears.
- **Rollback:** a rehearsal shows that older code refuses the new document without losing or rewriting anything.

## 2. Side-by-side proposal scenarios

**Advisor problem.**
- An advisor often weighs two credible proposals, for example a lower-turnover option against one aligned with the
  model.
- Stratovell already keeps named alternatives (`WorkingDraft[]` in the store), and the allocation desk evaluates each
  of them with `compareAlternatives`.
- The Proposal stage, however, shows one draft at a time against current and target. Comparing means switching drafts
  and remembering figures.

**Representative competitor capabilities.**
- Orion Compare documents saved scenario comparisons with allocation, cash, risk and tax context (C6).
- Kwanti keeps portfolio and model comparisons with the portfolio, in a paired view of allocation, expenses and income
  (C13).
- CapIntel documents interactive portfolio comparisons (C1).

**Expected experience.**
- Proposal › Review gains **Compare**. The advisor picks up to three columns: Current, the active draft and one or two
  alternatives.
- Each column shows:
  - the mix against the target;
  - cash against the confirmed reserve, with the funding state;
  - trades and the amount sold;
  - tax facts where they are known;
  - the largest position;
  - data completeness;
  - what still blocks approval.
- Unknown is shown as unknown, never as zero.
- **Use this proposal** makes a column the active draft. Approval stays one version, from one draft, through the
  existing approval dialog.
- On a phone the columns stack.

**Engineering scope.** Medium; one or two PRs.
- A comparison view on the Proposal stage over `compareAlternatives`, which already evaluates every draft against the
  same holdings, accounts and rates.
- Liquidity and tax facts come from the existing engines, per draft.
- The comparison selection can stay in the page, with no persisted change.
- Freezing the compared alternatives into the approved record would change the snapshot contract. It is left out of
  the first slice and is a separate owner decision.

**Dependencies.**
- Named alternatives and `setActiveDraft`, both of which exist.
- The input basis (`inputsChanged`), so every column states the same valuation date and rates.
- Fees and income ([R16](R16-cost-and-income-comparison.md)) only where recorded. `costIncome` already reports what
  data it covers.
- Claude keeps returning one decision per request. A Claude draft becomes one more alternative to compare, with no new
  tool and no change to the call budget.

**Acceptance criteria.**
- **Same figures:** each column's figures equal the same draft's figures when it is opened alone, from the same
  evaluator.
- **Same basis:** every column uses the same scope, values and rates, and any difference in basis is named.
- **Unknown stays unknown:** a draft with an unvalued holding says its comparison is unavailable, as the desk does
  today. Unknown never appears as zero.
- **No side effects:** choosing **Use this proposal** changes no other draft. An approval made after comparing produces
  the same snapshot and fingerprint as the same approval made without comparing.
- **Accessibility:** keyboard operable, readable by a screen reader, and usable on a phone.
- **No persisted change** in the first slice. The stored workspace is byte-identical after a comparison session.

## 3. An interactive client presentation

**Advisor problem.**
- In a meeting, the advisor walks the client through the proposal. Today that means scrolling a PDF on a shared
  screen.
- A presentation view would let the advisor move through goals, the change and its reasons, the liquidity reserve and
  the next steps, one at a time, with figures identical to the issued document.

**Representative competitor capabilities.**
- CapIntel documents a presentation mode, links and PDF (C2).
- eMoney documents Presentation View for digital plan delivery and several reports in one workspace (C20, C21).

**Expected experience.**
- From Deliver, **Present** opens a full-screen, read-only view of an approved version, in this order:
  1. Goals.
  2. Current against proposed.
  3. What changes and why.
  4. Liquidity and the reserve.
  5. Costs and tax facts where known.
  6. Next steps.
- Each screen carries the version's fingerprint.
- A draft can be presented only under a persistent "Draft, not approved" banner.
- The advisor record, private notes and evidence references never appear.
- Keyboard and clicker navigation; a phone or tablet layout; reduced motion respected.
- No client link.

**Engineering scope.** Medium for the in-browser view.
- `ProposalPdfTemplate` is a React HTML template that Chromium prints (`src/app/proposal-pdf/[id]`). The presentation
  can render the same components from `snapshotTemplateProps` with a screen stylesheet and step navigation, so it
  needs no new figure code.
- **Large if shareable client links are wanted.** Links need hosted storage of client-facing snapshots, authentication
  and revocation. That is new infrastructure and an owner decision, and it is out of scope here.

**Dependencies.**
- The executive-v2 sections.
- Owner decisions: whether a draft may ever be presented, and whether client links are ever wanted.
- Advisor usability testing ([R25](R25-advisor-usability-and-accessibility.md)) to judge whether the view helps in a
  real meeting.

**Acceptance criteria.**
- **Same figures:** every figure on screen equals the same version's client proposal PDF, checked by comparing their
  text.
- **Fingerprint:** every screen shows the fingerprint.
- **Audience:** no advisor-only content appears, and an automated check covers it.
- **Read-only:** the stored workspace and its pdfHistory are byte-identical after a presentation session.
- **Gates:** a version blocked from issue can't be presented as issued.
- **Accessibility:** works on a phone and a tablet, keyboard-only, with a screen reader and with reduced motion.

## Suggested order (the owner decides)

The suggestion is provisional, pending the genuine acceptance findings.

1. **Meeting pack first.** It is the smallest, it reuses the executive sections, and it answers the length problem
   that has been measured.
2. **Side-by-side scenarios second.** The engine and the alternatives already exist, and the first slice needs no
   persisted change.
3. **Presentation third,** as an in-browser view only.

If the meeting pack's document type is to be persisted, schedule backlog item 17 before it. If the genuine walkthrough
finds workflow defects, those come before all three.

## Distribution: kept, not started

The order is unchanged ([MARKETPLACE_DISTRIBUTION.md](MARKETPLACE_DISTRIBUTION.md)): first the Claude connector and
plugin directories, because the connector and plugin already exist; then ChatGPT compatibility on the same backend,
tools and approval workflow.

**Outstanding before a Claude directory submission** (section 2 there):

- **Blocking:**
  - A published privacy policy.
  - A verified support or security contact.
  - A public documentation page.
- **Connector changes:** a `title` on every tool, and `destructiveHint: false` on `propose_allocation`. Both are small,
  additive connector changes, and the plugin compatibility impact is documented before any release.
- **Policy work:**
  - Read the Acceptable Use Policy's high-risk requirements page (not read yet).
  - Map each requirement to a screen or document.
- **To draft:** the reviewer's steps (share from the sample, then at least three example prompts), the listing fields
  and the data-handling declaration.
- **Owner decisions:**
  - The publisher account and plan.
  - A custom domain, needed only for Verified.
  - A connector-only listing or a public plugin repository.
  - A plugin licence.
  - Whether Claude Code users can connect (loopback callbacks).

**Outstanding before any ChatGPT listing** (section 3 there):

- **Blocking:**
  - "Trial or demo plugins will not be accepted": the public fictional-data service can only be tested as a private
    custom MCP connection.
  - A reviewer login with sample data: Stratovell has no accounts.
- **Owner decisions:**
  - A verified publisher.
  - A domain-verification route.
  - A UserInfo endpoint with a verified email, which is a material privacy decision, because Stratovell holds no
    advisor identity today.
  - RFC 9207 `iss` and the ChatGPT redirect URI on the allowlist.
- **Changes:** `destructiveHint: false`, and skill wording with no steering toward Stratovell over other plugins.
- **Unverified:** which plans can install directory plugins, and any submission fee.
- **Next useful step, with the owner's approval:** private ChatGPT integration testing through a custom MCP
  connection. It needs no listing.

## Not in this assessment

- Building any of the three, a new calculation engine, new infrastructure or a demo recording.
- Submitting or publishing a listing, or buying a subscription.
- Changing the 30-call budget, the plugin versions or the connector.
