# Handoff history: 27 December 2026 checkpoint

Superseded by the 28 December checkpoint in [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md).

## 27 December 2026: advisor workflow quality, integrated release candidate for review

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
