# Handoff

## 27 December 2026 (latest): advisor workflow quality, integrated release candidate for review

- **Production:** unchanged since #192 (merge commit `1465c3d`, deployment 8825267390; rollback target 8809692086).
- **Release candidate:** draft [#193](https://github.com/tylerbarnard23-PM/stratovell/pull/193)
  (`feat/advisor-workflow-quality` to `main`). Runtime code at `355636e`; the C7 documentation PR follows it.
  - #194–#199 (first round), the correction PRs #200–#205 (C1–C6), #206 (C8, Codex on #193 at `c11c514`: a draft's
    executive scope) and #208 (C9, Codex at `21327c7`: sale types in the executive tax lines) were merged into the branch by fast-forward at their reviewed heads, each
    Codex clean with CI green, including real PostgreSQL.
  - Results, honest limitations and next actions:
    [ADVISOR_WORKFLOW_QUALITY.md section 15](roadmap/ADVISOR_WORKFLOW_QUALITY.md#15-integrated-release-review-c7-27-december-2026).
    Evidence, screenshots and PDFs: `docs/advisor-workflow-release-review-2026-12-27/`.
- **Contracts:** `STORE_VERSION` 13; no database migration; `clientProposal` `executive-v2`; optional
  `withdrawalReserve` on new snapshots; v1 and unmarked versions reprint byte for byte. `MAX_CONNECTOR_CALLS` stays 30.
- **Rollback cost:** production's code refuses a backup holding versions approved on the candidate (nothing changes).
- **Plugin:** 0.1.2 unchanged and compatible with both. 0.1.3 built (sha256 `359082f1…9f05`), compatible with the
  candidate, incompatible with production; not published.
- **Next:** the owner reviews #193. If the owner approves a production window, ChatGPT runs
  [ADVISOR_WALKTHROUGH_CHECKLIST.md](roadmap/ADVISOR_WALKTHROUGH_CHECKLIST.md) on claude.ai. No merge to `main`,
  deployment, video, plugin release or marketplace submission without the owner's approval. Development is not complete.

## Working agreements

- One active implementation branch/coherent task. Preserve other files, the stash and existing work; do not reset or clean. If the previous command already created work, reconcile/reuse it.
- Current holdings are observed data. Draft actions, action approval, prose inclusion and version approval are distinct. Use one shared evaluator; preserve source/currency/date, FX, funding, incomplete-import, missing-value, link/currency-review and approval gates.
- Trace the minimum contract before changing it (impact note first: [checklist](CONTRACT_IMPACT_CHECKLIST.md)); test financial/state examples first. Iterate with focused checks, self-review and fix blockers together, then run the required final typecheck/full tests/eval/build and relevant browser/PDF checks. Keep baseline assertions; no recapture to hide regressions. CI remains enabled.
- Include plan/checkpoint docs in the feature PR. Stop for Codex review; merge/deploy only when owner-authorized and pinned to the reviewed head. Record releases on the PR/issue, not a new release-only docs PR.
- Public mode stays scripted/synthetic, with no live API key or real client information. Follow [PII_PROTECTION.md](roadmap/PII_PROTECTION.md) / #59 and [AGENT_EVALUATION.md](roadmap/AGENT_EVALUATION.md). Paid live evaluations need an explicit budget. No provider/model/spend/name decision is implied by routine coding authority.
- Preserve browser data before opening Stratovell for mutation tests; restore exactly, keep test data synthetic/private and stop task-owned servers. Third-party PDFs stay out of git; the private UBS fixture remains ignored and its two tests may skip in CI.
- Development models: Sonnet 5.5 for routine work; Opus 5.5 at High effort for financial/domain, migration and security decisions. Development guidance only, never Stratovell's runtime model or API settings.

## Context budget and history

Keep this file to the latest checkpoint, rules and next command (roughly 100 lines or fewer). Move superseded notes to a same-directory history file when needed rather than appending every release forever. Earlier checkpoints are preserved in [CLAUDE_HANDOFF_HISTORY_2026-10-24.md](CLAUDE_HANDOFF_HISTORY_2026-10-24.md), [CLAUDE_HANDOFF_HISTORY_2026-10-28.md](CLAUDE_HANDOFF_HISTORY_2026-10-28.md), [CLAUDE_HANDOFF_HISTORY_2026-11-16.md](CLAUDE_HANDOFF_HISTORY_2026-11-16.md), [CLAUDE_HANDOFF_HISTORY_2026-11-17.md](CLAUDE_HANDOFF_HISTORY_2026-11-17.md) and [CLAUDE_HANDOFF_HISTORY_2026-11-20.md](CLAUDE_HANDOFF_HISTORY_2026-11-20.md), [CLAUDE_HANDOFF_HISTORY_2026-11-23.md](CLAUDE_HANDOFF_HISTORY_2026-11-23.md), [CLAUDE_HANDOFF_HISTORY_2026-12-08.md](CLAUDE_HANDOFF_HISTORY_2026-12-08.md), [CLAUDE_HANDOFF_HISTORY_2026-12-14.md](CLAUDE_HANDOFF_HISTORY_2026-12-14.md), [CLAUDE_HANDOFF_HISTORY_2026-12-15.md](CLAUDE_HANDOFF_HISTORY_2026-12-15.md), [CLAUDE_HANDOFF_HISTORY_2026-12-22.md](CLAUDE_HANDOFF_HISTORY_2026-12-22.md), [CLAUDE_HANDOFF_HISTORY_2026-12-24.md](CLAUDE_HANDOFF_HISTORY_2026-12-24.md), [CLAUDE_HANDOFF_HISTORY_2026-12-27.md](CLAUDE_HANDOFF_HISTORY_2026-12-27.md); the D2 release record is on [PR #75](https://github.com/tylerbarnard23-PM/stratovell/pull/75) and the licensing correction in [LICENSING.md](../LICENSING.md). Do not load them automatically.

For the next package read [the delivery plan](roadmap/DEMO_DELIVERY_PLAN.md), [the command playbook](roadmap/CLAUDE_COMMANDS.md), the shared implementation rules and only the needed plan/code contracts. Start from [CLAUDE.md](../CLAUDE.md); for financial or persisted-state changes use the [contract impact checklist](CONTRACT_IMPACT_CHECKLIST.md). All 25 plans remain linked from [ROADMAP.md](../ROADMAP.md), not prerequisites to read in full each session.
