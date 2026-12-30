# Handoff history: 29–30 December 2026

Moved from [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md) on 30 December 2026, when priority 4 started. Both items below are
released: #212 (`b9bfa51`) and #214 (`83c074e`).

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
