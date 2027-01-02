# Handoff history: 29–30 December 2026

Moved from [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md) on 30 December 2026, when priority 4 started. Both items below are
released: #212 (`b9bfa51`) and #214 (`83c074e`). The priority 4 checkpoint that follows them was moved here on 2 January
2027; it is released as #215 (`56be412`).

## 30 December 2026: compact client meeting proposal, correction round

- **Production:** PR #213 released and independently verified: merge `6d29dc1`, Vercel
  `dpl_G5K5gPaKEK3AWykkJQgcWWxBCceq`; rollback target `dpl_3GwTwY4PRfLjiqafaw18nmq1pXmW` (#212). Release record on #213.
- **Standard:** the mandatory [Financial Calculation and Explainability Standard](FINANCIAL_CALCULATION_STANDARD.md)
  and its [inventory](roadmap/CALCULATION_INVENTORY.md) govern every calculation.
- **Work:** roadmap priority 3 on `feat/compact-client-proposal`, draft [#214](https://github.com/tylerbarnard23-PM/stratovell/pull/214): the `executive-v4` meeting proposal, "How
  calculated" explanations and the concurrent-PDF (`spawn ETXTBSY`) fix. Design, impact note, validation plan and
  results: [COMPACT_CLIENT_PROPOSAL.md](roadmap/COMPACT_CLIENT_PROPOSAL.md). Not merged or deployed.
- **Correction round (30 Dec):** both Codex findings (scope counts, partial valuations), full-precision change points
  (Okafor −16.6 / +15.9 / +0.7), page-2 bought/sold/cash figures, accurate meeting disclosures, rationale checks before
  approval, How calculated approval basis and incomplete markers, empty-denominator wording, a presentation-arithmetic
  guard and the review checklist (standard §9). Definitions, independent expected values, before/after, evidence
  fingerprints and open gaps: [PR214_CORRECTIONS.md](roadmap/PR214_CORRECTIONS.md). Meeting proposal: five content
  pages plus one for the 9 pt disclosures.
- **Contracts:** `STORE_VERSION` 13; `clientProposal` gains `executive-v4` and PDF jobs an optional `layout`; no
  migration, infrastructure, connector, plugin or call-budget change (`MAX_CONNECTOR_CALLS` 30).
- **Outstanding:** a fresh independent Codex review of #214 after the correction round; ChatGPT's review and the owner's
  merge decision; genuine claude.ai production acceptance (never simulated). Priority 4 not started.

## 29 December 2026: acceptance corrections (released as #212)

- **Baseline:** production `a32479c` (`dpl_FahYjnVnRCweGUM3DqneD55MakoL`), the #193 runtime; #211 merged; no rollback.
- **Work:** ten corrections from ChatGPT's independent advisor walkthrough on `awq/acceptance-corrections`, draft
  [#212](https://github.com/tylerbarnard23-PM/stratovell/pull/212). Findings, impact note, rulings R1–R16 and results:
  [ACCEPTANCE_CORRECTIONS.md](roadmap/ACCEPTANCE_CORRECTIONS.md). Released after independent review (see above).
- **Contracts:** `STORE_VERSION` 13; no migration, infrastructure, environment variable, connector tool, plugin or call
  budget change (`MAX_CONNECTOR_CALLS` 30). New documents use the `executive-v3` layout; v1 and v2 versions reprint
  unchanged.
- **Priority order (owner):** corrections, then side-by-side scenarios, a 4–5 page meeting proposal, the interactive
  presentation, Claude marketplace readiness, ChatGPT integration:
  [ROADMAP.md](../ROADMAP.md#acceptance-corrections-and-approved-priority-order--29-december-2026).

## 30 December 2026 (before the #215 release): interactive client presentation (priority 4)

- **Production:** PR #214 released and independently verified by ChatGPT: approved head `0649fd6`, merge `83c074e`
  (tree identical to the reviewed head), Vercel `dpl_3UgikknF59BoQbHK4Ku9w5PyM8ob` on both domains; main CI run
  52706886986 passed. Rollback target: the #213 deployment `dpl_G5K5gPaKEK3AWykkJQgcWWxBCceq`, which cannot restore or
  print an `executive-v4` version, so fix-forward is the primary recovery. Release record and production regression
  evidence: [#214](https://github.com/tylerbarnard23-PM/stratovell/pull/214#issuecomment-8215319896).
- **Correction:** PDF history entries have no `layout` field. A meeting proposal is identified by the server-issued file
  name (`documentLabel`, `src/engines/pdfDocuments.ts`); [COMPACT_CLIENT_PROPOSAL.md](roadmap/COMPACT_CLIENT_PROPOSAL.md)
  is corrected.
- **Standard:** the mandatory [Financial Calculation and Explainability Standard](FINANCIAL_CALCULATION_STANDARD.md)
  and its [inventory](roadmap/CALCULATION_INVENTORY.md) govern every workstream.
- **Work:** priority 4 is implemented on `feat/client-presentation`, draft
  [#215](https://github.com/tylerbarnard23-PM/stratovell/pull/215), from `83c074e`. It is a screen-first, advisor-led
  presentation of an approved version on `/meeting/[id]`, built from the same content as the version's meeting proposal.
  The final correction round on the review of `9a4b8ee` (CLIENT_PRESENTATION.md §7) is done:
  - scope membership by account id, with a duplicate-name regression;
  - frozen-figure and new-version guidance, with a route back to Deliver;
  - a SAMPLE / DEMONSTRATION ONLY label on every section;
  - reading keys and footer fit;
  - the corrected document-view banner;
  - 424 independently reconciled values;
  - 205 documents compared with `83c074e`: HTML byte-identical, and PDFs identical apart from the files' own dates. The
    earlier "124 renders" claim is withdrawn.
  There is no persistence, schema, connector, plugin or call-budget change (`STORE_VERSION` 13, `MAX_CONNECTOR_CALLS`
  30). Next: Codex review of the final commit on #215, then ChatGPT's final review and release decision. The PR stays a
  draft; no merge or deployment without authorization.
- **Tracked:** reserve versus planned-withdrawal wording and explicit proposed purchase and sale labels in the documents;
  comprehensive-document pagination (#114); the explainability gaps in [PR214_CORRECTIONS.md §9](roadmap/PR214_CORRECTIONS.md),
  including a completely empty investment scope; broader advisor- and AI-authored recommendation validation (§10).
- **Outstanding:** genuine claude.ai production acceptance by a real signed-in session (never simulated); it is a
  prerequisite for completing marketplace readiness. Priority 5 is not started and needs ChatGPT's authorization.
