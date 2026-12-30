# Interactive client presentation (roadmap priority 4)

Authorized by ChatGPT on 30 December 2026, after its verification of the PR #214 production release. Branch
`feat/client-presentation`, from production `83c074e`. This document holds the inventory of what exists, the design, the
contract impact note and the financial validation plan. It was committed before any runtime code changed. Plan: [R21](R21-client-presentation-and-sharing.md),
issue #16. The [Financial Calculation and Explainability Standard](../FINANCIAL_CALCULATION_STANDARD.md) applies throughout.

**Boundaries (from the authorization):** the advisor-led presentation inside the existing workspace only. No public or
remote sharing links, client authentication, e-signature or acknowledgment, trade execution, new forecasts or risk
metrics, marketplace submission or ChatGPT integration. No new persistence, schema or infrastructure. Fictional data only.

## 1. Inventory: what exists today (production `83c074e`)

| Capability | Where | What it does today |
|---|---|---|
| Route | `src/app/meeting/[id]/page.tsx`, `layout.tsx` | `/meeting/<version id>`, outside the AppShell (`AppShell.tsx` bypasses `/meeting/`), with the PDF stylesheet (`PDF_BASE_CSS`) |
| Version selection | same page | Reads the approved version by id from the browser's store (`snapshots`), never the live workspace. An unknown id says the version isn't in this browser's workspace and links back to Deliver |
| Rendering | same page | `ProposalPdfTemplate` from `snapshotTemplateProps(snapshot, { variant: "final", presentation: "meeting" })`: the version's frozen inputs at its approval time |
| Which document it shows | same page | **The full client proposal.** It passes no `layout`, so an `executive-v4` version shows its comprehensive document (about 19 pages), not its meeting proposal |
| Read-only and not issuing | banner, `snapshotMarker` | "Approved version N · read-only meeting view, not an issued document"; the document's marker says "Read-only meeting view: not an issued document". Opening it records no PDF history |
| Stale inputs | `snapshotTemplateProps` → `finalIssuanceBlockers` | Readiness is rerun at viewing time; when final issuance would refuse the version (for example an exchange rate older than `STALE_FX_DAYS`), the document says so. The figures are never refreshed |
| Fit controls | `src/app/meeting/[id]/meetingFit.tsx` | The 8.5 in document is scaled to the window (`zoom`, floor 0.3) or shown at actual size with sideways scrolling; the region is focusable and scrolls with the arrow keys. Print is unaffected |
| Entry point | `src/app/review/page.tsx` (Deliver) | "Present version N" opens `/meeting/<id>` in a new tab, beside the download buttons for the meeting proposal, the full client proposal and the advisor record |
| Downloads | `src/components/proposal/requestPdf.ts` | Deliver posts the version to the final-PDF route and records the job (`recordPdfJob`). The meeting view itself offers no download |
| Tests | `tests/meetingView.test.ts`, `tests/approvedSnapshot.test.ts`, `tests/legacyRoutes.test.ts` | Fit scale; the view reads the snapshot and not the workspace; the route outside the shell |

**Content available but not used by the view.** The `meeting-v1` layout (`ProposalPdfTemplate`, `meetingLayout` branch)
already assembles the five sections a meeting needs from the shared engines: objectives and recommendation; portfolio
now and recommended (allocation chart, material changes in full-precision points, gross purchases, sales and change in
cash); recommended changes and implementation; trade-offs and considerations (risks, concentration, liquidity and
funding, tax, fees); data limitations, the advisor and disclosures. The scenario comparison has "How calculated"
explanations (`calculationExplain.ts`, `HowCalculated.tsx`) over `compareScenarios`.

**Limitations of the current view.**
1. It presents the comprehensive document, not the meeting proposal, and on paper geometry: on a 375 px phone the page is
   scaled to 46%, so its 10 pt text renders at about 6 px.
2. No navigation between topics, no keyboard flow beyond scrolling, no full-screen mode, no persistent version indicator
   once the banner scrolls away (the banner is sticky, but carries no section context).
3. No interactive or accessible chart detail, no "How calculated" for a version, no downloads in the view.
4. Wording carried from the PDF: "Bought" and "Sold" read as completed trades; a reserve and cash set aside for a planned
   withdrawal are described in one sentence ("keeps $X in cash for it").

## 2. Reuse map

| Need | Reused (not rebuilt) |
|---|---|
| The version and its inputs | The store's `snapshots`; `snapshotTemplateProps` (unchanged) |
| Every figure, sentence and withheld comparison | The `meeting-v1` branch of `ProposalPdfTemplate`, which already reads the shared engines (`snapshotDesk`, `allocationChangePts`, `scopeLineCounts`, `grossTrades`, `proposalStory`, `clientLiquidity`, `concentrationSummary`, `costIncomeCoverage`, `dataCompleteness`, `valueDateSummary`, `fxFreshness`, `documentDisclosure`) |
| How calculated | `compareScenarios` and `explainScopeGroup` over the version's frozen inputs; the `HowCalculated` component |
| Document view and fit controls | The current page body and `meetingFit.tsx`, unchanged, behind a view switch |
| Downloads and issuance history | `requestPdf` with `recordPdfJob`, exactly as Deliver calls it; the final-PDF route's gates |
| Stale-input notices | `snapshot.blocked` from `finalIssuanceBlockers`, as the documents use it |

## 3. Design

### 3.1 One content path

The presentation does not compute or select figures of its own. The `meeting-v1` branch of the template gathers what its
pages print into one structured, client-safe object (`MeetingContent`, `src/domain/meetingContent.ts`): the same values
and sentences, plus the engine rows they come from (the desk's class rows, the story's changes, the liquidity result's
reserves). The template accepts one optional, screen-only prop, `renderMeeting(content)`. When it is given and the
version has a meeting layout, the template returns that rendering instead of its pages. No PDF path passes it:
`snapshotTemplateProps`, the final-PDF route and the PDF preview are unchanged. Every document's printable HTML is
byte for byte that of the production baseline, and its generated PDF is identical apart from the file's own creation
and modification dates (§7.4).

Rejected alternatives: (a) a separate presentation model that re-selects and rewords the meeting figures (a second path
whose parity would rest on tests alone); (b) restyling the printed pages for the screen (keeps the paper layout and its
limitations); (c) refactoring the template to build every document from a model first (a large change to a frozen
document with no benefit to the client).

### 3.2 Which versions

A version approved with `executive-v4` (a meeting layout) opens in the presentation, with the document view one click
away. A version approved before it has no meeting layout and opens in the existing document view, unchanged, with a line
saying it was approved before the screen presentation. Historical versions, their fingerprints and their reprints are
untouched.

### 3.3 Structure

Five sections, in the meeting proposal's order, one on screen at a time:

1. **Overview**: advisor branding (firm name, validated logo and accent), the household, the approved version and its
   approval date, the valuation basis (value dates, currency, exchange rates in use with their dates), the investment
   scope value, the client's reviewed objectives (time horizon, risk tolerance and liquidity needs among them, as
   recorded), the planned withdrawal and the recommendation in plain words (the advisor's engagement note, the
   recommendation sentence, any approved strategy).
2. **Portfolio comparison**: an accessible bar chart of each asset class now and recommended, with the recorded target
   where it may be compared; a table of the same figures in dollars and percentages with the full-precision change in
   points; the withheld-comparison notices (partial valuation, empty or zero denominator); proposed purchases, proposed
   sales and the net change in cash; "How calculated" panels on request.
3. **Recommended changes**: each holding that changes, its current and recommended value and the proposed change
   (new position, increase, reduction or exit); the advisor-approved reasons, linked trades stated once; implementation
   details on request.
4. **Trade-offs and considerations**: risks and concentration; liquidity, the planned withdrawal, cash reserves and
   funding still to be agreed; fees and their coverage; tax and unknown cost basis; valuation and currency limitations.
5. **Next steps and disclosures**: implementation steps, outstanding uncertainties, the advisor's contact details, the
   disclosures, and the matching approved documents to download.

### 3.4 Interaction and accessibility

- A persistent header: firm, household, "Approved version N", and "Read-only presentation: not an issued document, a
  signed agreement or a trading authorization". A stale-input notice when issuance would refuse the version.
- Section navigation as a labelled list of steps (`aria-current="step"`), Previous and Next buttons, and the keys
  Left/Right, Page Up/Page Down, Home and End (ignored while focus is in a control that uses them). The section heading
  receives focus on change and a polite live region announces "Section 2 of 5: Portfolio comparison".
- Full screen through the Fullscreen API, with an always-visible "Exit full screen" control (Escape also exits).
- "How calculated", implementation details and disclosures in native `<details>` disclosure widgets.
- The chart has an accessible name, each bar a text label, and the same numbers in a table beside it; nothing is
  conveyed by colour alone. Hover and keyboard focus show the exact figures.
- Layout from 360 px phones to wide monitors; reduced motion respected; visible focus.
- The section in view is reflected in the URL hash (`#portfolio`) so the advisor can return to it. Nothing is stored.

### 3.5 Wording the presentation corrects (screen only; PDFs unchanged)

- Proposed transactions: "Proposed purchases", "Proposed sales", "Net change in cash (proposed)", and per holding
  "Proposed new position", "Proposed increase", "Proposed reduction", "Proposed exit". Every list of changes is closed by
  "Proposed, not executed: no trade has been placed."
- Reserves and the withdrawal: a reserve is stated apart from cash earmarked for the planned withdrawal, from the
  liquidity result's own split (`reserve`, `withdrawal`, `own`): "Fictional Taxable Account keeps $40,000 in cash:
  $25,000 earmarked for the planned withdrawal and $15,000 as its own reserve."
- Approved recommendations are never described as executed; the approved version is never described as issued.

## 4. Contract impact note

| Area | Impact |
|---|---|
| Calculations | **Affected, display only.** No new calculation in a page or component. Two figures the presentation shows that the meeting proposal does not, the per-holding proposed change and its direction, come from a new engine function (`holdingChange` in `src/engines/presentationFigures.ts`) with independent expected values (§5). "How calculated" for a version uses `compareScenarios` over the frozen inputs, tested to agree with the version's desk |
| Engine and ordering | N/A: no evaluator, ordering or action change |
| Desk and previews | Evidence: the version's desk (`snapshotDesk`) and the comparison built from the same frozen inputs agree on totals, class values, weights and gross trades |
| Store paths | N/A: no store action, field or `STORE_VERSION` change (13). Opening, navigating, expanding, switching views and full screen change nothing in the store (tested) |
| Readiness | Evidence: the presentation shows the same issuance blockers as the documents (`finalIssuanceBlockers` at viewing time). Downloads go through the unchanged final-PDF route and its gates |
| Copilot and connector | N/A: no tool, `TOOLS_VERSION`, plugin or call-budget change (`MAX_CONNECTOR_CALLS` 30) |
| Backups | N/A: no persisted shape changes; a version restored from a backup presents as before |
| Transitions | N/A: the presentation reads only the frozen version |
| Alternatives | N/A: later workspace edits, scenarios and approvals never reach an earlier version's presentation (tested) |
| Money semantics | Evidence: unknown stays unknown; partial and empty denominators withhold comparisons exactly as the meeting proposal does; reserves and withdrawal cash are distinguished; proposed is never executed |
| Privacy and authority | Evidence: the presentation carries only client-document content. Not shown: the approval note, the advisor record, action origins, Claude or AI reasoning, the alternative's internal name, unrelated engagements, connector data (tested). Synthetic data only |
| PDF documents | Evidence (§7.4): every document of every marker has the printable HTML of `83c074e` byte for byte, and the same generated PDF apart from its creation and modification dates; the template's meeting pages are unchanged |

**Rollback impact.** Nothing persisted changes, so the production build before this change reads every workspace and
backup made with it; the presentation simply isn't there. PR #214's rollback note still applies: a build before #214
cannot restore or print an `executive-v4` version.

## 5. Financial validation plan

### 5.1 Figures the presentation shows

Every figure is the meeting proposal's own (§3.1) unless marked **new**. The definitions are the documents' (see
[PR214_CORRECTIONS.md §1–2](PR214_CORRECTIONS.md)); in summary:

| Figure | Source | Formula and denominator | Scope and exclusions | Missing data | Rounding |
|---|---|---|---|---|---|
| Investment scope value | `snapshotDesk().totals` | Sum of the valued scope holdings, reporting currency | Scope accounts; liabilities and other accounts are household context | Partial: "(valued holdings only)"; none valued: "Not valued" | Whole units |
| Class value now / recommended | `DeskRow.current`, `.proposed` | Sum per asset class | As above | An unvalued holding is out of every class and named | Whole units |
| Class weight now / recommended | `DeskRow.currentPct`, `.proposedPct` | Class value ÷ valued scope total of that side | As above | Null when that side's total is zero: no weight shown | One decimal |
| Change in points | `allocationChangePts(DeskRow)` | Recommended weight − current weight, unrounded | As above | Null when either weight is null: "change not available" | One decimal, rounded once |
| Target weight | The version's recorded targets | As recorded | Shown only when every scope holding is valued and both totals are positive | Withheld otherwise, with the reason | One decimal |
| Proposed purchases / sales | `grossTrades().purchases`, `.sales` | Each applied action's own movement, before netting; a swap counts its size on both sides | Scope investments; cash lines, liabilities and blocked actions excluded | "(incomplete)" with the swapped holdings named | Whole units |
| Net change in cash | `grossTrades().netCash` | Recommended − current cash across the scope | Scope cash lines | — | Whole units, signed |
| Holding before / after | `proposalStory().changes` | The holding's value now and recommended | Every approved action that changes a holding | "not valued in USD" | Whole units |
| **Proposed change per holding (new)** | `holdingChange(row)` | after − before; direction: new (before 0), exit (after 0), increase, reduction | Same rows | Null and "not valued" when either side is unvalued | Whole units, signed |
| Holdings that change | `scopeLineCounts()` | Lines now in the scope (cash included) that change, of the lines held now; new lines apart | Scope only | — | Counts |
| Planned withdrawal, set aside | `clientLiquidity()` | Confirmed reserve cash applied to the withdrawal, against its amount | Scope accounts | "can't be checked" | Whole units |
| Reserve and earmarked cash | `clientLiquidity().reserves[]` | `reserve` = `withdrawal` part + `own` part | Per account | Unchecked: the reason | Whole units |
| Weighted expense ratio | `costIncomeCoverage()` | Value-weighted over holdings with a supplied ratio | Scope | Coverage stated; a missing ratio is never zero | Two decimals |

### 5.2 Expected results, calculated independently before the implementation

Calculated by hand and checked with exact fractions in a scratch script that shares no code with Stratovell.

**Okafor (fictional), Case C.** Scope 3,011,385 + 346,350 + 96,400 = 3,454,135, now and recommended (internal trades).

| Class | Now | Recommended | Change |
|---|---|---|---|
| Equity | $3,011,385, 87.1820% → 87.2% | $2,436,385, 70.5353% → 70.5% | −16.6467 → −16.6 points |
| Fixed income | $346,350, 10.0271% → 10.0% | $896,350, 25.9501% → 26.0% | +15.9229 → +15.9 points |
| Cash | $96,400, 2.7909% → 2.8% | $121,400, 3.5146% → 3.5% | +0.7238 → +0.7 points |

Proposed purchases $550,000; proposed sales 300,000 + 250,000 + 25,000 = $575,000; net change in cash +$25,000.
Per holding (new figure): Apple 900,000 → 600,000, proposed reduction −$300,000; NVIDIA 700,000 → 450,000, −$250,000;
total market fund 1,411,385 → 1,386,385, −$25,000; aggregate bond fund 346,350 → 896,350, proposed increase +$550,000;
cash 96,400 → 121,400, +$25,000. The changes sum to 0 (an internal reallocation). 5 of 5 holdings change.

**Lindqvist-Adeyemi (fictional), Case L.** The EUR fund is 250,000 EUR × 1.08 (advisor-entered) = $270,000. Scope
2,770,000 now and recommended.

| Class | Now | Recommended | Change |
|---|---|---|---|
| Equity | $2,120,000, 76.5343% → 76.5% | $1,270,000, 45.8484% → 45.8% | −30.6859 → −30.7 points |
| Fixed income | $500,000, 18.0505% → 18.1% | $1,100,000, 39.7112% → 39.7% | +21.6606 → **+21.7** points (rounded endpoints would give +21.6) |
| Cash | $150,000, 5.4152% → 5.4% | $400,000, 14.4404% → 14.4% | +9.0253 → +9.0 points |

Proposed purchases 200,000 + 400,000 = $600,000; proposed sales 400,000 + 350,000 + 100,000 = $850,000; net change in
cash +$250,000. Per holding: global equity index fund 1,200,000 → 800,000, −$400,000; Apple 650,000 → 300,000,
−$350,000; European equity fund 270,000 → 170,000, −$100,000; core bond fund 300,000 → 500,000, +$200,000; cash
150,000 → 400,000, +$250,000; Treasury fund 0 → 400,000, proposed new position +$400,000; the municipal fund
(200,000) is unchanged and not listed. The changes sum to 0. 5 of 6 holdings change, plus 1 new.

**Boundary cases** (fixtures from `tests/compactProposal/correctionRound.test.ts` unless stated):

| Case | Inputs | Expected in the presentation |
|---|---|---|
| S, excluded account | Scope A: equity 600,000, bonds 300,000, cash 100,000; B outside: equity 200,000. Reduce A's equity by 100,000 into cash | 2 of 3 holdings change; class values 500,000 / 300,000 / 200,000 of 1,000,000; B listed as household context, in no figure |
| S2, new position | As S; sell 100,000 equity and buy 100,000 of a new Treasury fund together | 1 of 3 change, plus 1 new; the Treasury fund is a proposed new position of +$100,000; the two legs stated once |
| P, partial valuation | Valued 600,000 / 300,000 / 100,000; a 200,000 EUR fund with no rate; targets 60/35/5; move 50,000 equity → bonds | Shares of the valued holdings ($1,000,000): 60.0 → 55.0 (−5.0), 30.0 → 35.0 (+5.0), cash 10.0; the EUR fund named as not valued; no target bar, no target column, no "differs from the target mix" |
| Z, empty denominator | The scope's only holding is a 200,000 EUR fund with no rate | "Not valued"; no chart, weight, change or target; the not-valued holding named |
| Zero recommended | 100,000 cash only; pay 100,000 of a loan held outside the scope | "$100,000 now and $0 recommended, so no allocation comparison can be shown"; no weights |
| K, keep current | Approved Keep current | No changes listed; no purchases or sales; "We recommend keeping your current holdings." |
| Swap | Tax-loss harvest of 8,000 of the equity fund | Allocation unchanged; proposed purchases $8,000 and proposed sales $8,000; net change in cash $0 |
| Partial withdrawal funding | Withdrawal 50,000; 20,000 confirmed reserve; trim equity 100,000 into cash | "$20,000 of $50,000 set aside"; $30,000 still to be agreed; the account's 20,000 is cash earmarked for the withdrawal, not its own reserve |
| Missing FX | Case P's EUR fund | The fund is not valued, named with the missing EUR to USD rate; never shown as $0 |
| Exit (new test) | Allocation fixture: sell all 125,000 of the core bond fund into cash | Proposed exit −$125,000; cash 25,000 → 150,000, +$125,000 |
| Stale FX (new test) | Case L viewed 35 days after approval | The figures as approved; a notice that final issuance would refuse the version until the rate is reviewed; nothing refreshed |

### 5.3 Tests

- **Parity by construction and by test:** for Okafor, Lindqvist-Adeyemi and each boundary case, every figure and
  sentence the presentation shows appears identically in the same version's meeting proposal, and the class figures
  match the full client proposal and the advisor record.
- **Independent values:** the literals above, with their arithmetic, in the tests.
- **Version integrity:** after a later workspace edit, a refreshed price, a new scenario and a second approval, version
  1's presentation is unchanged (same rendered text) and its fingerprint unchanged.
- **No side effects:** navigating, expanding, switching views and full screen leave the store (snapshots, fingerprints,
  approvals, PDF history) byte for byte as before, in unit tests and in the browser.
- **Documents unchanged:** the meeting proposal, full proposal and advisor record HTML for these cases, and the
  historical `executive-v1`, `v2`, `v3` and unmarked reprints, are byte for byte those of `83c074e`. The generated PDFs
  are identical once the file's creation and modification dates are set aside (§7.4).
- **Privacy:** a version whose inputs carry an approval note, an action origin and Claude reasoning shows none of them.
- **Accessibility:** keyboard navigation, focus, landmarks and the chart's text alternative; phone, tablet, laptop and
  desktop in the cloud browser.
- Required: typecheck, the full suite, the presentation-arithmetic guard, extraction eval, production build, the real
  PostgreSQL connector job (CI) and the cloud-browser walkthroughs below.

### 5.4 Advisor walkthroughs (cloud browser, isolated `*.localhost` origins, fictional households)

Okafor and Lindqvist-Adeyemi, plus the boundary fixtures: open the approved version from Deliver; explain the
objectives; compare now and recommended; explain why each investment changes; explain concentration, cash, funding,
fees and uncertainties; answer how a figure was calculated; download the matching formal proposal; return to Deliver.
Desktop (1440), laptop (1280), tablet (768) and phone (390), with keyboard-only passes. Before and after each walkthrough
the workspace's snapshots, fingerprints and PDF history are compared; only a deliberate download adds a history entry.

## 6. Results

### 6.1 Commits on `feat/client-presentation` (draft PR [#215](https://github.com/tylerbarnard23-PM/stratovell/pull/215))

| Commit | Content |
|---|---|
| `0c76c5e` | This document (inventory, design, impact note, validation plan), the roadmap and handoff after the #214 release, and the PDF-history correction (layout is in the server-issued file name, not a persisted field) |
| `1fc5448` | `MeetingContent` handed over by the template's `meeting-v1` branch; `meetingExplanation`; presentation fixtures and the content, explanation and boundary tests |
| `2aaafbe` | The screen presentation on `/meeting/[id]` (`src/components/presentation/`), the page wiring, and the view and navigation tests |
| The commit adding this section | The pre-meeting-layout banner sentence and these results |

### 6.2 Decisions

- **One content path, kept.** Every figure and sentence on screen comes from `MeetingContent`, which the template builds
  from what its own meeting pages print. The template gained a few hand-over fields: formatted weights and targets, the
  valuation sentence, the withdrawal heading and coverage, a formatted check time, and the allocation basis apart from
  the trades sentence. They were added so that no component formats or computes a figure. The earlier claim that
  "124 renders" were byte-identical to `83c074e` is withdrawn as evidence: its script wasn't committed and was lost
  with an earlier container, so whether it compared template markup or generated PDF files can't be confirmed (most
  likely markup). §7.4 replaces it with two explicit comparisons, one of printable HTML and one of generated PDFs.
- **The trades sentence is split, not reworded in the PDF.** The document's basis says "Bought and sold are gross…". On
  screen, the same scope is stated as "Proposed purchases and sales are gross…", next to "Proposed, not executed: no
  trade has been placed." The PDF keeps its sentence: the allocation basis and the trades sentence are joined exactly as
  before.
- **A stale input is named, not refreshed.** The blocked note uses issuance's own check (`finalIssuanceBlockers` at
  open time) with a formatted check time. The figures stay those frozen with the version, and downloads still go
  through Deliver's request, so issuance refuses the same versions it refused before.
- **Documents reuse Deliver.** The presentation's download sends Deliver's exact request (final variant, the version's
  snapshot and its id, and `layout: "meeting"` for the meeting proposal), so the server issues and records it as it
  would from Deliver.
- **Only versions approved with the meeting layout are presented.** Older versions open in the existing document view,
  with the same fit controls. The banner says why (corrected in §7): "This version was approved with an earlier
  document layout that has no screen presentation, so it opens as its approved document."
- **Phone layout.** The version band is not sticky below 768 px, where it would take a third of the screen. The fixed
  footer carries the version there. Scroll padding keeps focused controls clear of the sticky band and the footer
  (WCAG 2.4.11).

### 6.3 Expected against actual (independent values from §5.2)

| Check | Expected (calculated independently) | Actual on screen |
|---|---|---|
| Okafor equity | $3,011,385 ÷ $3,454,135 = 87.18% → 70.54%; change −16.646715 points, shown −16.6 (rounded endpoints would give −16.7) | "Equity: $3,011,385 (87.2%) now, $2,436,385 (70.5%) recommended; change −16.6 points." |
| Okafor fixed income and cash | +15.922945 → +15.9 (not +16.0); cash +0.7 | +15.9 points; +0.7 points |
| Okafor proposed trades | purchases $550,000, sales $575,000, net cash +$25,000 | "Proposed purchases $550,000 · Proposed sales $575,000 · Net change in cash (proposed) +$25,000" |
| Okafor How calculated | $3,011,385 ÷ $3,454,135 = 87.18% | the same line, from the engine explanation |
| Lindqvist-Adeyemi | scope $2,770,000; fixed income +21.660650 → +21.7 (not +21.6); the new Treasury fund 0 → $400,000 | +21.7 points; "Proposed new position" $400,000 |
| Lindqvist-Adeyemi reserve | $100,000 withdrawal, set aside in full, stated apart from the account's own reserve | "$100,000, set aside in full" with the earmarked and own amounts shown separately |
| Excluded account | scope $1,000,000 only; sales $100,000, net cash +$100,000 | the same; the excluded account named as outside the scope |
| Exit | the core bond $125,000 → 0 | "Proposed exit" |
| Allocation-neutral swap, keep current | no mix change; keep current shows no trades block | the same |
| Stale EUR rate, opened later | figures unchanged; the rate named; download refused by issuance | the same; "Final PDF blocked: approved version 1 no longer passes readiness checks now (Exchange rates current)" |
| Missing FX, zero denominator, nothing valued | cannot be approved, so never presented | refused at approval (unit test) |

### 6.4 Checks

- **Typecheck:** clean.
- **Full suite in CI** (Node 24, head `2aaafbe`): 274 files; 3,498 passed, 44 skipped. The real-PostgreSQL connector
  job passed.
- **Full suite locally** (Node 24): 3,494 passed, 44 skipped. 4 failed in `tests/pdfPageNotice.test.ts`, which prints
  with this container's pre-installed Chromium. The same 4 fail on the untouched `83c074e`, and the file passes in CI.
  The container's default Node 22 also fails `liveSession` and `localConnect`, whose scripts require Node 24; on Node 24
  they pass.
- **Presentation suites:** `tests/clientPresentation` and `tests/standards` pass, 39 tests. They cover parity with the
  meeting proposal, independent values, boundary cases, privacy, version integrity, no store writes, navigation, and the
  presentation-arithmetic guard over `src/components`.
- **Historical documents and backups:** `historicalVersions`, `meetingDocument`, `meetingRoute`, `meetingDelivery`,
  `crossDocumentAgreement`, `workspaceBackup` and `backupConsistency` pass. (The "124-render byte comparison" stated
  here earlier is withdrawn: see §6.2 and §7.4.)
- **Extraction eval:** passed (recall 100.0%, label 100.0%, currency 87.5%, wrong currency 0, spurious 0).
- **Production build:** succeeded; `/meeting/[id]` builds.
- **Vercel preview:** built for `2aaafbe`; deployment protection was left as it is.

### 6.5 Cloud-browser advisor walkthroughs (scripted, isolated `*.localhost` origins, fictional households)

| Walkthrough | Result |
|---|---|
| Okafor, 1440 px: Deliver → Present → five sections, chart details, table, How calculated, implementation details, full screen on and off, document view and back, meeting proposal downloaded, Back to Deliver | 74 pass, 0 fail |
| Lindqvist-Adeyemi, 1440 px: as above, plus the stale EUR rate and the refused download | 65 pass, 0 fail |
| Boundary cases, 1280 px: target mix, excluded account, new position, exit, allocation-neutral swap, keep current, partly funded withdrawal, outside-scope action, pre-meeting-layout version | 66 pass, 0 fail |
| Responsive and keyboard: 1280, 768 and 390 px; no sideways page scroll, version always identified, 44 px controls; tab order, focus ring, Enter on steps and disclosures, arrow and page keys, Alt+Left left to the browser | 52 pass, 0 fail |

In every walkthrough, the stored snapshots, fingerprints, approvals and PDF history were compared before and after.
Navigating, expanding, switching views and full screen left them byte for byte unchanged. Only the deliberate download
added a PDF-history entry, and it did not change the snapshots. These runs are scripted: they are not genuine
claude.ai acceptance, which remains outstanding.

### 6.6 Limitations

- An action outside the scope is identified by its account. Unapprovable versions (missing FX, a zero denominator,
  nothing valued) never reach the presentation, so the presentation has no screen for them.
- The recommendation sentence is the meeting proposal's, including "The pages that follow…". Linked replacements are
  grouped as the implementation lines group them. For keep current, the implementation list includes the existing
  tax-loss line.
- Superseded in §7: only the Left and Right arrows move between sections; Page Up/Page Down, Home, End, Space and the
  vertical arrows scroll. The Fullscreen button is hidden where the browser doesn't support it. The version band is not sticky on
  phones; the footer carries the version there.
- The documents keep their wording ("Bought and sold", and reserves without the earmarked split); changing them needs a
  new document layout and stays tracked.
- Codex review findings and their resolution are recorded on PR #215.

## 7. Final correction round (review of `9a4b8ee`)

### 7.1 Contract impact note (written before the code)

| # | Finding | Change | Consumers checked | PDFs |
|---|---|---|---|---|
| 1 | The presentation marked a change as inside or outside the investment scope by its account's **name**. Two accounts with the same name, one in the scope and one outside it, were both shown as inside it. | The shared story rows (`storyChanges`) and the client reserves (`clientLiquidity`) also carry the evaluator's `accountId`. The meeting content tests scope membership with the evaluator's `desk.scope.accountIds`, never a name, and keys reserves by id. Both fields are additive outputs, computed at render and never persisted. | `presentationFigures.holdingChange`, the meeting branch of `ProposalPdfTemplate`, `PresentationSections`, tests that compare reserves exactly. No other reader of `storyChanges` or `ClientReserve`. | Unchanged: React keys and the new field aren't printed. |
| 2 | The blocked note didn't separate frozen figures from today's workspace, and a blocker was only found by trying a download. | The band says the figures are as approved and frozen. The blocked note says what is frozen, what the issuance check found today, and that the remedy is to resolve it in the workspace and approve a new version; refreshing data never changes this version. It links to Deliver. While a blocker is known, the download buttons are replaced by that route. The server route still runs every check. | `ClientPresentation`, `NextStepsSection`, `snapshotTemplateProps` (unchanged), the final-PDF route (unchanged). | Unchanged. |
| 3 | The sample notice was only in the last section. | A short **SAMPLE / DEMONSTRATION ONLY** label in the fixed footer, on every section, at every width and in full screen. The full notice and the disclosures stay in Next steps. | `ClientPresentation`, `src/domain/legal.ts` (new screen-only label). | Unchanged: the label isn't used by any template. |
| 4 | Page Up, Page Down, Home and End moved between sections, so they couldn't scroll a long section. The bottom space was fixed while the footer's height varies. The document-view banner said a version was "approved before the screen presentation", but executive-v4 versions approved before this PR do get the presentation. | Only the Left and Right arrows move between sections; every scrolling key scrolls. The page's bottom padding and scroll padding follow the footer's measured height. The banner names the actual rule: the version was approved with an earlier document layout that has no screen presentation. | `presentationNav`, `ClientPresentation`, `/meeting/[id]`. | Unchanged. |

Financial integrity: no new calculation. Every figure still comes from the template's meeting branch, which reads the
version's frozen inputs through the shared evaluator. The presentation-arithmetic guard still covers the components.

### 7.2 Commits

| Commit | Content |
|---|---|
| `c9fe5b9` | The impact note in §7.1, written before the code |
| `da8dee5` | Finding 1: scope membership by account id; the duplicate-name regression |
| `90de3b8` | Findings 2–4: frozen-figure wording, the route back to Deliver, the sample label, reading keys, footer fit, the document-view banner |
| The commit adding §7.2 onwards | These results |

Regressions, shown failing before the fix and passing after it:

- **Finding 1.** On `c9fe5b9` (before the fix), the duplicate-name test failed. All four change lines were reported as
  inside the scope, including the outside account's fund and its synthetic cash line. It passes on `da8dee5`.
- **Findings 2–4.** On `da8dee5`, five new view and navigation tests failed: scrolling keys changed section, the stale
  note didn't distinguish frozen figures, the sample label was missing outside Next steps, the band didn't say the
  figures are frozen, and the blocked guidance and Deliver links were absent. The banner test failed too. All pass on
  `90de3b8`.

### 7.3 Independent reconciliation (finding 5)

The expected figures were recomputed outside the application, in exact rational arithmetic, from the fixtures' raw
inputs only: holding values, the EUR rate of 1.08, and the approved actions as entered. Each expected string was then
looked for in five places: the presentation's content model, the rendered screen presentation (all five sections), its
How calculated explanation, the printed meeting proposal and the printed full client proposal. The full proposal
states the scope in its short form, for example $3.45M. The script checked **424 values, and all agree**.

| Household | Scope | Equity now → recommended | Fixed income | Cash | Purchases / sales / net cash |
|---|---|---|---|---|---|
| Okafor | $3,454,135 | $3,011,385 (87.2%) → $2,436,385 (70.5%), −16.6 points | 10.0% → 26.0%, +15.9 | 2.8% → 3.5%, +0.7 | $550,000 / $575,000 / +$25,000 |
| Lindqvist-Adeyemi (EUR 250,000 at 1.08 = $270,000) | $2,770,000 | $2,120,000 (76.5%) → $1,270,000 (45.8%), −30.7 | 18.1% → 39.7%, +21.7 | 5.4% → 14.4%, +9.0 | $600,000 / $850,000 / +$250,000 |
| Excluded account (outside $200,000 not counted) | $1,000,000 | 60.0% → 50.0% | 30.0% → 30.0% | 10.0% → 20.0% | $0 / $100,000 / +$100,000 |
| New position (Treasury fund 0 → $100,000) | $1,000,000 | 60.0% → 50.0% | 30.0% → 40.0% | 10.0% → 10.0% | $100,000 / $100,000 / $0 |
| Duplicate account names | $1,000,000 | 60.0% → 50.0% | 30.0% → 40.0% | 10.0% → 10.0% | $100,000 / $100,000 / $0 |
| Outside-scope action only | $1,000,000 | unchanged 60.0% | 30.0% | 10.0% | $0 / $0 / $0 |
| Exit (core bond $125,000 → $0) | $500,000 | 70.0% → 70.0% | 25.0% → 0.0%, −25.0 | 5.0% → 30.0%, +25.0 | $0 / $125,000 / +$125,000 |
| Partly funded withdrawal | $500,000 | 70.0% → 50.0% | 25.0% | 5.0% → 25.0% | $0 / $100,000 / +$100,000 |
| Keep current | $500,000 | unchanged | | | no trades block |
| Allocation-neutral swap | $500,000 | unchanged | | | $8,000 / $8,000 / $0 (the swap) |

Further checks in the same run:

- **Scope membership by id.** In the duplicate-name case, both accounts are named "Fictional Taxable Account". The
  outside account's fund (−$50,000) and its new synthetic Net Proposed Cash line (+$50,000) are marked outside the scope.
  The in-scope new Treasury fund is not. Neither outside line counts toward the scope's value, allocation or trade totals.
- **Conservation.** The scope value is unchanged by the trades in every case, and net cash equals the change in the
  scope's cash.
- **Withdrawals and reserves.** For Lindqvist-Adeyemi, $100,000 is set aside in full. The account's reserve is $115,000:
  $100,000 for the withdrawal and $15,000 of the account's own. Cash after the trades is $400,000, so the reserve is
  held. For the partly funded case, $20,000 of the $50,000 is set aside, and the other $30,000 is stated as not set aside.
- **Precision.** Points are the difference of the full-precision weights. For example, Okafor fixed income is
  +15.922945, shown +15.9, not the +16.0 that rounded endpoints would give. How calculated shows each class value over
  the scope value to two decimals, on screen and in the engine's explanation.
- **Missing valuations and zero denominators.** A missing EUR rate, every holding at zero, and nothing valued are each
  refused at approval ("All holdings valued in the reporting currency"; "Approved actions can be carried out as entered").
  None of them can reach a presentation.

No presentation component calculates: the presentation-arithmetic guard over `src/components` still passes. The screen
adds no financial statement of its own, and no AI-generated text.

### 7.4 Historical version integrity (finding 6)

**What the earlier "124 identical renders" was.** Its script wasn't committed and was lost with an earlier container.
It can't be confirmed whether it compared template HTML or generated PDF files, and it most likely compared markup. It
is not relied on.

**What replaces it.** The same inputs were rendered by `83c074e` and by this branch. The inputs: 52 frozen versions (10
fictional households, each at `executive-v4` and re-marked `executive-v1`, `v2` and `v3` with recomputed fingerprints,
plus the 12 persisted historical versions in `tests/fixtures/allocation-*`) and 13 live drafts. Each document went
through the generate-pdf route's own steps: the template, `buildPrintableHtml`, then Chromium with
`emulateMediaType("print")`, `setContent` and `page.pdf(PDF_PRINT_OPTIONS)`. The documents were the client final, client
draft copy and advisor record of every version, the meeting proposal of every `executive-v4` version, and the draft,
draft meeting and final of every live draft: **205 documents** in each tree.

| Comparison | Result |
|---|---|
| Printable HTML, byte for byte | 205 of 205 identical |
| Generated PDF files, raw bytes | 0 of 205 identical: each file carries its own `/CreationDate` and `/ModDate` |
| Generated PDF files, with only those two dates normalised | 205 of 205 identical; 205 distinct documents |

The dependencies (`package.json`, the lockfile), `src/pdf/printOptions.ts` and the persisted contracts
(`src/domain/types.ts`, the store, `approvedSnapshot`, `snapshotRecord`, `workspaceBackup`) have no changes against
`83c074e`.

**Suites repeated on the final code:** `historicalVersions`, `tests/compactProposal` (including `meetingDocument`,
`meetingRoute`, `meetingDelivery` and `crossDocumentAgreement`), `approvedSnapshot`, `proposalDelivery`,
`versionIssuanceStatus`, `deliverAgreement`, `meetingView`, `workspaceBackup`, `backupConsistency` and
`tests/clientPresentation`: 19 files, 216 tests, all passed.

**No writes.** In the browser runs below, the stored workspace (every `localStorage` key) was compared before and
after. The comparison covered navigating, the keyboard, full screen, expanding every disclosure and calculation, and
opening a blocked version. Every byte was unchanged: snapshots, fingerprints, approvals and PDF history alike. The final-PDF
route still refused the stale Lindqvist-Adeyemi version (422, "Final PDF blocked: approved version 1 no longer passes
readiness checks now (Exchange rates current)…").

### 7.5 Meeting usability and accessibility (finding 4), cloud browser

The checks ran on Chromium against a local dev server of this branch, on isolated `*.localhost` origins with fictional
households, including a long-content version: 1,055-character rationales and disclosures lengthened by about 1,000
characters each. **140 checks passed, 0 failed.**

| Area | Result |
|---|---|
| Widths | 1280×800, 640×400 (1280 at 200%), 320×200 (1280 at 400%), 390×844, 360×640, 768×1024, and iPhone 13 emulation |
| Reading | On every width, Page Down alone reads Next steps to its end (8 presses at 1280, 46 at 320×200) without leaving the section. End, Home and Page Up scroll; Left/Right change section. |
| Last lines | With every disclosure and How calculated expanded, the last line of each section clears the fixed footer on every width. |
| Focus | No focused control is hidden by the footer or band (WCAG 2.4.11) on any width. At 320×200, two chart figures taller than the free space between band and footer are partly covered (150 px figure: 142 of 154 px shown; 157 px figure: 154 of 154 px shown), which 2.4.11 allows and 2.4.12 (AAA) wouldn't. A short viewport gets a compact footer. |
| Sample label | SAMPLE / DEMONSTRATION ONLY visible in the footer on every section, at the top and bottom of the scroll, in full screen and on the phone emulation |
| Frozen and stale | The band says "Figures as approved on…". Lindqvist-Adeyemi opened on 30 Dec shows the frozen statement, the stale rate, the instruction to resolve it and approve a new version, and Go to Deliver (which opens Deliver). Next steps shows no download while the blocker is known. |
| Duplicate names | Exactly the outside account's two lines carry "Outside the investment scope"; the scope reads $1,000,000 |
| Older layout | An `executive-v3` version opens as its document with the corrected banner and no presentation |

Screenshots (2× scale) were taken from these runs. They are scripted runs, not genuine signed-in claude.ai acceptance,
which remains outstanding.

### 7.6 Review

- Codex was asked to review `9a4b8ee` (PR comment of 30 Dec, 14:56 UTC). By the time this round was finished, it had
  posted no review, inline comment or reaction, so there were no Codex findings to resolve. A fresh review of this
  round's final commit is requested on the PR, and its findings and resolutions are recorded there.

### 7.7 Remaining limitations

- Genuine signed-in claude.ai acceptance is outstanding. It can't be simulated by Claude Code or a scripted client.
- At 400% zoom (320×200), the two chart figures are partly covered while focused (above). The presentation's layout
  and sections are unchanged by this round.
- The browser checks ran on a local dev server of this branch. The Vercel preview is built per push and kept behind
  deployment protection, which was not changed.
- `tests/pdfPageNotice.test.ts` still fails 4 tests locally with this container's Chromium, exactly as it does on
  `83c074e`; it passes in CI.

### 7.8 Checks on the final code (`90de3b8`; the commit after it changes documentation only)

- **Typecheck:** clean.
- **Full suite locally (Node 24):** 3,500 passed and 44 skipped. The 4 failures are in `tests/pdfPageNotice.test.ts`,
  exactly those on the untouched `83c074e` with this container's Chromium; the file passes in CI.
- **Extraction eval:** passed (recall 100.0%, label 100.0%, currency 87.5%, wrong currency 0, spurious 0).
- **Production build:** succeeded; `/meeting/[id]` builds.
- **CI** (both jobs, including real PostgreSQL), the **Vercel preview** and **Codex** on the final commit are recorded
  on PR #215.
