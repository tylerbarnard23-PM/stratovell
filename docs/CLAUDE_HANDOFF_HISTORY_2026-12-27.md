# Handoff history (moved 27 December 2026)

## 27 December 2026: advisor workflow quality, first release candidate (`5f2e2cc`)

- **Production:** unchanged since #192 (merge commit `1465c3d`, deployment 8825267390; rollback target 8809692086).
  Release record on [#192](https://github.com/tylerbarnard23-PM/stratovell/pull/192).
- **Branch `feat/advisor-workflow-quality`** (from `1465c3d`): six PRs, each RED tests first and Codex clean on its
  final head, merged into the branch by fast-forward at their reviewed heads: #194 `687e017`, #195 `3ad96cc`,
  #196 `c862414`, #197 `3f818e1`, #198 `9633ae0`, #199 `4d8577e`. Rulings, contract impact and results:
  [ADVISOR_WORKFLOW_QUALITY.md](roadmap/ADVISOR_WORKFLOW_QUALITY.md).
- **Contracts:** `STORE_VERSION` 13; no database migration; one optional working-draft field (`liquidity`); a frozen
  layout marker on new snapshots; `check_allocation` read-only; `TOOLS_VERSION` `claude-led-2026-12-27-preflight`.
- **Acceptance (scripted connector, cloud):** all journeys pass on desktop and phone (section 9). Remaining limitations
  and competitive gaps are in section 10, kept apart from defects.
- **Plugin:** 0.1.2 unaffected. 0.1.3 is described in `docs/advisor-workflow-pr3-2026-12-27/plugin-0.1.3-compatibility.txt`;
  not built or published.
- **Next:** ChatGPT's genuine claude.ai walkthrough with
  [ADVISOR_WALKTHROUGH_CHECKLIST.md](roadmap/ADVISOR_WALKTHROUGH_CHECKLIST.md). No merge to `main`, migration,
  deployment, video or plugin release without the owner's approval.

## 24 December 2026: migration complete, final UI/UX polish next

- **Released:**
  - #182: dual-domain connector and plugin 0.1.2, with database migration 0004 (Neon backup branch `pre-0004-2026-12-23`).
  - #183: repeat proposals. Start a new proposal; one scope for preview, readiness and approval; final client PDFs only from an approved snapshot. Merge commit `7809724`, production GitHub deployment 8804884199. The rollback point is the b0059e0 deployment (`dpl_8rY656QCEikYJdAn5Btf5t6auaJG`).
- **Production acceptance of #183:** fictional Okafor household, scripted connector client, no model calls.
  - Results: 21 of 21 checks on desktop, 7 of 7 on the legacy address, 8 of 8 on mobile. Recorded on [#183](https://github.com/tylerbarnard23-PM/stratovell/pull/183).
- **Renames (24 Dec):**
  - The GitHub repository is now `tylerbarnard23-PM/stratovell` (same repository ID; the old name redirects).
  - The Vercel project is now `stratovell` (same project ID).
  - Both production addresses stay assigned with no redirect: https://stratovell.vercel.app and https://atlas-proposal-engine.vercel.app. Each names itself as OAuth issuer and resource.
  - Plugin 0.1.1 keeps the original address and plugin 0.1.2 the Stratovell address. The 0.1.2 source is unchanged, so its committed zip stays byte-identical.
- **Never renamed** (pinned by `tests/productIdentity.test.ts`): the browser-storage keys (`atlas-proposal-engine`, `stratovell-*`), `atlas-workspace-backup`, legacy cookies, credential and keychain identifiers, the CSRF header, `package.json` `name`, `PRODUCTION_ORIGIN` and the original connector address.
- **Next:**
  - `feat/final-ui-ux-polish` and its plan, `docs/roadmap/FINAL_UI_UX_POLISH_PLAN.md`: seven focused PRs, implemented in order.
  - No UI/UX deployment or demo recording until the owner reviews the integrated results.
  - ChatGPT conducts the next genuine Claude.ai test independently.
