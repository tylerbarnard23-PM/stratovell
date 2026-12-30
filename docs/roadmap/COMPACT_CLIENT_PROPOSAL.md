# Compact client meeting proposal, calculation explanations and document reliability

Roadmap priority 3, authorized on 29 December 2026 after ChatGPT verified the #213 release. Branch
`feat/compact-client-proposal` from production `6d29dc1`. This note was committed **before any runtime code**: the
review, the contract impact, the layout contract, the calculation validation plan with its independently calculated
expected results, and the investigation plan for the PDF failure. It follows the
[Financial Calculation and Explainability Standard](../FINANCIAL_CALCULATION_STANDARD.md); the inventory and gaps are
in [CALCULATION_INVENTORY.md](CALCULATION_INVENTORY.md).

## 1. What exists (reviewed before changing anything)

- **`executive-v3` client document** (`src/pdf/templates/ProposalPdfTemplate.tsx`): a cover page, *Your Proposal*
  (allocation now, recommended and target; what changes; liquidity; risks, trade-offs and uncertainties;
  implementation; scope), then the comprehensive pages: client profile, current portfolio, sleeves, recommendations,
  before and after, currency and country exposure, risk, liquidity, fees and income, tax, data sources, value sources,
  assumptions, disclosures and appendices. About 19 pages for the Okafor household. Every figure comes from one
  computation at the top of the template: the version's desk (`snapshotDesk`), the evaluator's proposed holdings, the
  concentration summary, the liquidity plan and the data-completeness counts.
- **Approved snapshot** (`src/engines/approvedSnapshot.ts`): `buildSnapshot` freezes the inputs and layout markers
  (`clientProposal`, `deliveryLayout`, `clientWording`, `clientSections`, `recordLayout`, `holdingCurrencyLabels`, …)
  under the fingerprint; `snapshotTemplateProps` renders any version from its own inputs; a new behaviour needs a new
  marker value so every earlier version reprints byte for byte (`tests/acceptanceCorrections/historicalVersions`).
- **Advisor record**: the same template with `document: "advisor_record"` (decision trace, unresolved items, Claude's
  reasoning, exposure, reviewed package, data and value sources, compliance appendix). Unchanged by this work.
- **Delivery**: `POST /api/proposals/[id]/generate-pdf?variant=draft|final&document=client|advisor_record`. A final
  client document is issued only from a version and only when `finalIssuanceBlockers` passes; the browser records the
  job in the PDF history (`requestPdf`) and a version counts as issued only after a confirmed client-document success
  (`issueState`).
- **R20 plan and issue #53**: concise templates must keep required caveats and disclosures, must not alter numbers,
  approval or scope, and must not hide manual valuations or unknown fees; branding survives. Its D3 minimum is
  released; the rest of R20 (firm template library, contextual disclosure rules) stays open.
- **Recorded defect** ([ACCEPTANCE_CORRECTIONS.md](ACCEPTANCE_CORRECTIONS.md)): "Apple Inc., held in 1 holdings,
  together come to 21.9%…" from `concentrationSentences`.

## 2. Design

### Layout contract (versioned)

- `CLIENT_PROPOSAL` becomes **`executive-v4`**, added to `CLIENT_PROPOSALS`. `executive-v4` means: everything
  `executive-v3` does, plus the **meeting proposal layout `meeting-v1`** and the corrected concentration wording.
  `executive-v1` to `v3` versions keep their documents byte for byte and offer no meeting proposal.
- A future change to the meeting layout ships as a new marker value (`executive-v5` → `meeting-v2`); the marker frozen
  in a version selects its layout. The layout version is printed in the document's footer reference and returned in
  the `X-Client-Layout` response header.
- **Route:** `document=client&layout=meeting` renders the meeting proposal; `layout` absent or `full` renders the
  comprehensive client document as today. A version without the marker is refused with 422 and a plain reason. Any
  other `layout` value is refused with 400.
- **Single calculation path:** the meeting pages are rendered by the same template call from the same computed values
  (desk, proposed holdings, concentration, liquidity, completeness); they add no calculation. Template selection never
  changes the inputs, the fingerprint, the approval state or the scope.
- **File name:** `SAMPLE_<household>_Meeting_Proposal_v<n>_<date>.pdf` (draft copies `…_Draft_Meeting_Proposal_…`).

### Content (design direction, not a page rule)

As delivered in `meeting-v1` (each item starts a new page; a long item continues onto the next):

1. **Objectives and recommendation:** firm identity band (logo, firm, proposal identity, version, prepared date), the
   issue line with the fingerprint, three key figures from the desk (investment scope value, holdings that change,
   planned withdrawal and how it is funded), the reviewed objectives and the recommendation in plain language. No
   cover-only page.
2. **Your portfolio now and recommended:** one allocation chart with now and recommended for each class, the advisor's
   target printed under the class when one is recorded, and the material changes in points. No table repeats the
   chart's figures.
3. **Recommended changes and implementation:** what changes for each holding (from and to), why (each action's or
   group's rationale and intended outcome), then the implementation steps, linked legs as one step carried out
   together, cost-basis and tax-timing cautions, reserves to keep and "No trade has been placed".
4. **Trade-offs and considerations:** risks, trade-offs and uncertainties (concentration in the corrected wording),
   liquidity and funding, tax (only recorded facts; no tax analysis), known fees (supplied only, with coverage; no
   saving derived).
5. **Data limitations, your advisor and disclosures:** valuation coverage and cost-basis coverage, each exchange rate
   used with its date and any caution, the accounts covered and household context, what is not estimated; the
   advisor's contact details; every disclosure in full, set as two-column fine print.

Long descriptions wrap; a complex household may take more pages. Disclosures, sample labels, caveats and
uncertainties are never removed to meet a page count. Nothing is invented: no risk score, forecast, tax saving, fee or
income that was not supplied.

### Preference for new proposals

On Deliver, a version approved with `executive-v4` offers **Download the meeting proposal** as its primary document,
**Download the full client proposal** beside it, and the advisor record as today. Either client document issues the
version; the PDF history records which layout was produced. The PDF preview of a workspace draft offers the same
choice, meeting proposal first. Earlier versions are unchanged.

### Calculation explanations ("How calculated")

- A new engine, `src/engines/calculationExplain.ts`, turns the evaluator's own output for one scope group of the
  comparison (`compareScenarios`) into explanations for: investment scope value, allocation weights, drift and
  distance to target, purchases, sales and change in cash, reserves and the planned withdrawal. Each explanation has
  the formula, the actual inputs per column, the result, the dates and rates used, what is excluded and the
  limitations. It formats the engine's numbers; it calculates nothing new.
- The Compare scenarios page shows it on request below each comparison table (a closed disclosure, one per table).
- The meeting proposal's last page states the basis of its figures in plain language (scope, valuation and cost-basis
  coverage, each rate and its date, unknowns) from the same values.
- AI: the Copilot and connector already return Stratovell's figures and the plugin skill forbids parallel
  calculation. No tool, `TOOLS_VERSION`, plugin or call-budget change in this slice; a formula block in tool results
  is gap 5 of the inventory (P2).

## 3. Contract impact

| Area | Impact |
|---|---|
| Engine and ordering | **N/A for arithmetic.** No evaluator, valuation, funding, tax or liquidity rule changes. `concentrationSentences` gains a wording option (`grammar: "v2"`); its default output is unchanged, and v2 is used only by `executive-v4` documents and the live review screen. New `calculationExplain` reads engine output only. |
| Desk and previews | Unchanged. The explanation is built from the comparison's own figures; tests check it states the same numbers the page shows. |
| Store paths | **Corrected 30 December 2026:** `PdfGenerationJob` has no `layout` field; as released, a meeting proposal is identified in the PDF history by the server-issued file name (`…_Meeting_Proposal_v<N>_…`, read by `documentLabel` in `src/engines/pdfDocuments.ts`). No store action, field, migration or `STORE_VERSION` change (13). |
| Readiness | Unchanged. The meeting proposal goes through the same `finalIssuanceBlockers` gate in the route as the full document. |
| Copilot | N/A: no snapshot, tool or result change. |
| Backups | `clientProposal` enum gains `executive-v4`; the PDF job schema is unchanged (corrected 30 December 2026: no `layout` field was added; the file name identifies a meeting proposal). Older backups restore unchanged. **Rollback impact:** code before this change refuses a backup holding an `executive-v4` version (a meeting proposal's history entry alone is read as a client proposal), and refuses those versions' PDFs (HTTP 422), exactly as `executive-v3` did at #212. The data is never rewritten; the existing recovery instructions apply ([ADVISOR_WORKFLOW_QUALITY.md §16](ADVISOR_WORKFLOW_QUALITY.md)). |
| Transitions | N/A: no reference model changes. |
| Alternatives | N/A: layout choice never touches alternatives, scope or approval. |
| Money semantics | Unchanged; the meeting proposal prints the same desk figures, value dates, rates and unknowns as the full document. Agreement tests below. |
| Privacy and authority | Fictional data only; no new service, key, provider, model or paid call; advisor approval and issuance unchanged; private notes stay out of client documents. |
| Historical versions | `executive-v1/v2/v3` documents, the advisor record and the meeting view reprint byte for byte (existing hashes kept, not recaptured). |
| Connector | No tool or version change; plugin 0.1.2 and 0.1.3 compatibility unchanged; `MAX_CONNECTOR_CALLS` 30. |
| PDF reliability | `renderPdf` obtains the serverless Chromium path through a single-flight helper (section 5). Failure responses are unchanged in shape; a failure is recorded as failed and never issues a version. |

## 4. Calculation validation plan (expected results calculated by hand, before implementation)

### Case A: the fictional Marlow household (several currencies)

Accounts: Marlow Brokerage (USD, taxable), Marlow IRA (USD, tax-deferred), Marlow Euro Account (EUR). Values dated
15 December 2026; EUR/USD 1.10 dated 15 December 2026. Scope: all three accounts. Targets: equity 60%, fixed income
35%, cash 5%.

| Holding | Account | Class | Native | USD |
|---|---|---|---|---|
| Total Market Fund | Brokerage | Equity | 600,000 USD | 600,000 |
| Apple Inc. | Brokerage | Equity | 200,000 USD | 200,000 |
| Bond Fund | Brokerage | Fixed income | 150,000 USD | 150,000 |
| Brokerage cash | Brokerage | Cash | 50,000 USD | 50,000 |
| Bond Fund (IRA) | IRA | Fixed income | 250,000 USD | 250,000 |
| IRA cash | IRA | Cash | 30,000 USD | 30,000 |
| European Equity Fund | Euro Account | Equity | 100,000 EUR | 110,000 (100,000 × 1.10) |

Actions (one scenario): reduce Apple Inc. by 100,000 USD; increase Bond Fund by 90,000 USD, both in the brokerage.

| Figure | Current | Proposed |
|---|---|---|
| Investment scope value | 1,390,000 | 1,390,000 (internal trades) |
| Equity | 910,000 = 65.4676% | 810,000 = 58.2734% |
| Fixed income | 400,000 = 28.7770% | 490,000 = 35.2518% |
| Cash | 80,000 = 5.7554% | 90,000 = 6.4748% (brokerage 60,000, IRA 30,000) |
| Drift (points) | — | equity −1.7266, fixed income +0.2518, cash +1.4748 (sum 0) |
| Drift (amount) | — | equity −24,000 (target 834,000), fixed income +3,500 (486,500), cash +20,500 (69,500) |
| Distance to target | — | 1.7266 points (half of 1.7266 + 0.2518 + 1.4748) |
| Bought / sold / change in cash | — | 90,000 / 100,000 / +10,000 |

Invariants: weights sum to 100.0000%; target amounts sum to 1,390,000; drifts sum to 0; bought − sold = −(change in
cash) = −10,000.

**Reserve:** a funding rule on the brokerage cash with a 40,000 USD reserve leaves 60,000 eligible after the actions:
headroom 20,000, reserve met.

**Planned withdrawal:** 30,000 USD within one year (reviewed). Recorded cash 80,000; proposed cash 90,000, which
covers it (shortfall 0). After taking it from cash: total 1,360,000; equity 810,000 = 59.5588%, fixed income 490,000 =
36.0294%, cash 60,000 = 4.4118% (sum 100.0000%).

### Case B: the same household with no EUR/USD rate (missing data)

The European fund has no value in USD and is listed as unvalued. Valued scope 1,280,000. Current: equity 800,000 =
62.5%, fixed income 400,000 = 31.25%, cash 80,000 = 6.25% **of the valued holdings**. Proposed: equity 700,000 =
54.6875%, fixed income 490,000 = 38.28125%, cash 90,000 = 7.03125%. Drift, distance to target and concentration
shares are withheld, with the reason. The explanation names the unvalued holding and the missing rate.

### Case C: the fictional Okafor household (cross-document agreement)

One joint account, statement values of 30 November 2026: equity 3,011,385, fixed income 346,350, cash 96,400, total
3,454,135. Actions: reduce Apple Inc. 300,000 and NVIDIA 250,000 into the aggregate bond fund (+550,000), and trim the
total market fund 25,000 to cash.

| Class | Now | Recommended |
|---|---|---|
| Equity | 3,011,385 = 87.2% | 2,436,385 = 70.5% |
| Fixed income | 346,350 = 10.0% | 896,350 = 26.0% |
| Cash | 96,400 = 2.8% | 121,400 = 3.5% |

Bought 550,000, sold 575,000, change in cash +25,000; total unchanged. The meeting proposal, the full client
proposal, the advisor record and the application's desk must print these same figures for the same version.

### Other cases

Long descriptions (a 600-character rationale wraps, nothing clipped), a linked group whose legs move together, tax
uncertainty (no cost basis: "not recorded", no gain stated), supplied fees for some holdings only (coverage stated),
required disclosures present, and a complex household that runs past five pages without losing any disclosure.

## 5. Document generation reliability: `Browser launch failed: spawn ETXTBSY`

**Observed** during #213 production validation: concurrent fictional PDF requests returned HTTP 500 with that message;
the same requests one at a time all succeeded.

**Cause (from the library code, to be reproduced before any change).** `@sparticuz/chromium-min` 148
`executablePath()` returns `/tmp/chromium` as soon as that file **exists**. On a cold instance the first request
downloads the pack and `inflate()` decompresses `chromium.br` with `createWriteStream("/tmp/chromium", { mode: 0o700 })`,
which creates the file at its first byte and keeps it open for writing until the end. Vercel's in-function concurrency
runs a second request in the same process; it finds the file, returns its path and `puppeteer.launch` spawns a binary
that is still open for writing, which Linux refuses with `ETXTBSY` ("text file busy"). Two cold requests can also both
download and both write the same files.

**Plan.**

1. Reproduce with the real library: two concurrent `executablePath` calls on an isolated temporary directory with a
   real pack, then spawn the returned path; and a burst of simultaneous fictional draft requests against a cold
   preview deployment of the unchanged code.
2. Fix only the cause: one module-level, single-flight promise for the executable path per process (a rejected
   attempt is not cached, so the next request retries extraction). No retries around launch, no infrastructure change.
3. Regression tests: concurrent requests share one extraction; a failed extraction is not cached; a launch failure
   returns an error, the browser records the job as failed, the version is not issued and its snapshot is unchanged.
4. Repeat the burst against the preview with the fix. Any concern left unresolved is reported before merge.

**Reproduced (29 December 2026, cloud container, fictional data).**

- Library alone, real v148 pack, fresh temporary directory: a second `executablePath` call made while the first was
  extracting returned `/tmp/chromium` at 2.0 s and its launch failed with `spawn ETXTBSY`; the first launched
  Chromium 148 at 3.5 s. Three fully simultaneous calls: two `ETXTBSY`, one success.
- The real route, unchanged code (`next dev` with `VERCEL=1`, so the serverless path with the real library and the
  real pack from GitHub), cold instance, four simultaneous requests for one fictional approved version (two client
  proposals, two advisor records): three returned HTTP 500 `Browser launch failed: spawn ETXTBSY`, one returned the PDF.
  This is the production message exactly.
- The Vercel preview of the docs-only commit is behind deployment protection and this session has no Vercel access
  link, so the burst there was not run; protection was not weakened. The container run exercises the same code path.

**Fixed** in `src/pdf/browserLaunch.ts`: one Chromium preparation per instance is shared by every request that arrives
while it runs (`shareInFlight`). A failed preparation is reported to each waiting request as
`Browser launch failed: Chromium could not be prepared: <cause>`, the partial file is removed and nothing is
remembered, so the next request extracts again. `puppeteer-core` and the library load once per instance. No retries,
no new infrastructure and no change to the pack, its version or the function configuration.

**After the fix**, the same cold-instance burst with six simultaneous requests (three client proposals, three advisor
records): all six returned their PDF with the matching `X-Document-Type`, from one extraction.

**Regression coverage**: `tests/browserLaunch.test.ts` (shared preparation, failure reaches every waiter, clean-up
once, not remembered) and `tests/pdfConcurrency.test.ts` (the route with a faithful model of the library: simultaneous
client and advisor-record requests, a request arriving mid-extraction, a failed preparation returning JSON with no
document type, recovery on the next request, the approved version and its fingerprint unchanged, and the browser
recording a failure as failed and never as issued). Five of those route tests fail on the unchanged route.

**Remaining concern**: a cold instance still pays one download and extraction (about 4 s here) before its first
document; requests during that time now wait for it instead of failing. Instances are separate, so each new instance
downloads once, as before.

## 6. Results

> **Superseded in part by the correction round of 30 December 2026:** figures, page layout (page 2 now carries
> each holding's change and bought/sold/cash; disclosures at 9 pt run to a sixth page), checks and evidence are in
> [PR214_CORRECTIONS.md](PR214_CORRECTIONS.md) §8. The results below are those of `6c0b1a8`.

Recorded 29 December 2026 in the cloud container, fictional data only. Evidence (PDFs, page strips, screenshots):
[docs/compact-proposal-2026-12-29](../compact-proposal-2026-12-29/evidence.md).

**Physical page counts** (Chromium print, Letter, counted with `pdfinfo`; every meeting page inspected for
readability, clipping and pagination):

| Household | Meeting proposal (`meeting-v1`) | Full client proposal | Advisor record |
|---|---|---|---|
| Okafor (typical: one account, 4 actions) | **5** | 16 | 8 |
| Lindqvist-Adeyemi (complex: long names and rationale, a linked replacement, EUR manual rate, partial cost basis, planned withdrawal with a reserve) | **5** | 17 | 9 |
| Okafor, same version reprinted as `executive-v3` (historical) | n/a (refused, 422) | 16 | n/a |

The first meeting drafts printed 6 and 7 pages. They reached 5 without removing anything: the allocation table that
repeated the chart was dropped (the chart prints now, recommended and the target), implementation moved beside the
changes, and every disclosure is kept in full as two-column fine print. Disclosure blocks are identical to the full
proposal's (tested).

**Agreement (Case C, hand-calculated):** the meeting proposal, the full proposal, the advisor record and the
application's "How calculated" all print equity 87.2% → 70.5%, fixed income 10.0% → 26.0%, cash 2.8% → 3.5%, bought
550,000 and change in cash +25,000, for fingerprint `b5d2b47435859a76`. The application shows the unrounded
87.18% / 70.54%, 10.03% / 25.95%, 2.79% / 3.51% with each division written out.

**Wording rulings (meeting-v1 only; v3 and v4 full unchanged):** "all N of your holdings" when every holding changes;
a linked replacement prints its verb once ("Replace: sell … and buy …, carried out together"); concentration in the
v2 singular/plural grammar.

**Browser walkthrough** (production build of this branch on an isolated `cp.localhost` origin, fresh browser):
Compare scenarios shows one closed "How calculated" per table; opened, it lists the actual inputs, formula and result
per column (Harrow sample and a restored Okafor workspace). The PDF preview offers Meeting proposal (selected) and Full
client proposal. A backup holding the approved `executive-v4` version restored through Clients with its fingerprint
unchanged; Deliver offered Download the meeting proposal, the full client proposal and the advisor record; all three
downloaded through the real route (HTTP 200; `X-Client-Layout` `meeting-v1` / `full`; 5, 16 and 8 pages), and the
history recorded "Meeting proposal issued" and "Client proposal issued" separately. Phone width: no horizontal
overflow. No page errors.

**Checks:** typecheck passed. Full suite (Node 24): 3,430 passed, 44 skipped, 4 failed; the 4 are the real-Chromium
`pdfPageNotice` tests that fail only in this container and pass on CI. Extraction evaluation passed (recall 100%,
label 100%, currency 87.5%, wrong currency 0, spurious 0). Production build passed. PostgreSQL connector suites (the
seven CI runs, real PostgreSQL 16): 154 passed, 0 skipped. Historical hash tests (`executive-v1` to `v3`, advisor
record, meeting view) pass unchanged.

**Compatibility:** backups and PDF jobs gain only the optional values in section 3; a v13 backup without them
restores unchanged. No connector tool, `TOOLS_VERSION`, plugin or call-budget change; plugin 0.1.2 is unaffected.

**Limitations and follow-ups:** the full proposal still prints a linked step as "… and replace: buy …" (v3 is frozen;
a change there would be a new marker). Page 1 can show
"Planned withdrawal: None recorded" beside the objective "No planned withdrawals". A cold serverless instance still
spends about 4 s preparing Chromium before its first document (requests now wait instead of failing). The Vercel
preview is behind deployment protection, which was not weakened; only its build status was checked.
