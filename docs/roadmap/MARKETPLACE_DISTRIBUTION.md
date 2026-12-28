# Marketplace distribution: Claude first, ChatGPT second

Status: strategy for owner review (27 Dec 2026, correction C6 of the advisor-workflow-quality round). Nothing here has
been submitted, published, purchased or provisioned. The repository stays private. Stratovell is not
development-complete; this document says what distribution would require, not that it is ready.

Sources: the official Anthropic and OpenAI pages listed in section 9, read on 27 Dec 2026. Where a fact could not be
read from an official page, it is marked **unverified**. Marketplace rules change often, so read them again before any submission.

## 1. Where Stratovell stands today

| Piece | State |
|---|---|
| Remote MCP connector | `https://stratovell.vercel.app/api/mcp`, Streamable HTTP. Eleven read tools plus `check_allocation` (preflight, saves nothing) and `propose_allocation` (one draft decision per shared update). Every tool lists `readOnlyHint`; `propose_allocation` is the only write |
| Authorization | OAuth 2.1 with dynamic client registration and PKCE S256. A 401 points to the protected-resource metadata. Redirect URIs are restricted to exactly `https://claude.ai/api/mcp/auth_callback` and `https://claude.com/api/mcp/auth_callback`; loopback only on a local check. There is an explicit origin allowlist of up to 4 exact https origins. Grants last 24 hours, cover one engagement, and the advisor consents on a Stratovell page that shows what is shared |
| Data | Fictional households only. Shares are masked (no names, account numbers or private notes). The advisor approves every proposal in Stratovell. The connector never places trades or moves money |
| Plugin | `stratovell` 0.1.3: one skill plus the connector. Zip upload is in `integrations/claude-plugin/upload/`; 0.1.2 is kept as the rollback package. It passes `claude plugin validate`, but `--profile directory --strict` fails on three listing gaps (section 2.4) |
| Call budget | 30 tool calls per shared update, measured in `ADVISOR_WORKFLOW_QUALITY.md` section 14. A realistic pass uses 11. The limit is unchanged |

The connector, its tools, the evidence model, the deterministic engines and the approval workflow are
provider-neutral. Only the OAuth callback allowlist, some consent and tool wording ("Claude"), and the plugin's skill are
specific to Claude.

## 2. Claude: connector directory and plugin directory (first priority)

### 2.1 Who can submit, and cost

- Submissions go through the developer portal at `claude.ai/directory/manage` ("Submit new" → "MCP connector", and
  separately "Plugin bundle").
- A Pro, Max, Ultra, Team or Enterprise plan is required: "Free accounts can't submit". On Team or Enterprise an Owner
  submits, or an Enterprise custom role with the Directory permission.
- No submission fee is documented. The cost is the paid plan of the account that submits.
- Users can install directory plugins in chat on every plan, including Free, and in Cowork on paid plans. A plugin's
  remote connector with a fixed URL loads in chat, Cowork and Claude Code.

### 2.2 Connector requirements against Stratovell

| Requirement (official) | Stratovell today | Gap |
|---|---|---|
| Remote MCP over https, Streamable HTTP | Yes | — |
| Each tool has a **title** and `readOnlyHint` or `destructiveHint`. Names up to 64 characters. Descriptions match behaviour and don't instruct Claude | `readOnlyHint` on every tool. No per-tool `title`. `propose_allocation` has no `destructiveHint` | Add a title per tool and `destructiveHint: false` on `propose_allocation` (additive; plugin unaffected). Review whether `CONNECTOR_INSTRUCTIONS` and the tool descriptions read as instructions to Claude |
| Actionable errors | Refusals name the problem and the advisor's next step | — |
| Proportionate token use; no extraneous conversation data (1E); no querying memory or chat history (1G) | Tools receive only their arguments; nothing from the conversation is stored | Confirm in the data-handling declaration |
| OAuth 2.0 for per-user access, recognized certificates. Hosted callback exactly `https://claude.ai/api/mcp/auth_callback`. PKCE S256. 401 with `WWW-Authenticate` `resource_metadata`. The resource matches the MCP URL. Form-encoded token endpoint. 10 s for discovery, registration and token; 30 s for refresh. Reachable from Anthropic's egress | All present (DCR client type `oauth_dcr`) | CIMD or Anthropic-held credentials are recommended for high traffic; DCR is accepted. The `claude.com` callback in our allowlist isn't in the docs; it is harmless but should be reviewed |
| Claude Code uses a loopback callback (`http://localhost/callback` or `127.0.0.1`, any port) | Refused in production by design | Directory users on claude.ai and Cowork are unaffected. Claude Code users can't connect. Allowing loopback widens the allowlist: **owner decision**, not proposed here |
| Privacy policy covering collection, use and retention (3A). "Missing or incomplete privacy policies result in immediate rejection" | None | **Blocking.** Write one for the public fictional-data service |
| Verified support or security contact (3B); documentation (3C) | None published | **Blocking.** A support address and a public documentation page |
| A test account with sample data (3D); at least three example prompts (3E) | The fictional Okafor and Harrow households, and "Try a sample proposal" | Ready in substance. Write the reviewer's steps (share from the sample, then the prompts) |
| Own or control the endpoints and domains (3F) | A Vercel subdomain on the owner's project | Acceptable as control. A custom domain is needed for Verified ("a proven domain") |
| Listing fields: name (100), one-liner (200), description (2,000), 1–5 categories, documentation URL, privacy policy URL, support contact, icon, permanent slug, company name and website, primary contact | None prepared | Draft them (section 2.5). The slug is permanent |
| Compliance acknowledgments, including financial transactions and conversation data collection; a data-handling declaration | — | Answerable from section 1 |

### 2.3 Financial-advice and oversight policy

- **High-risk use case.** The Software Directory Policy treats finance as a high-risk use case (1A). It requires
  human-in-the-loop measures and direct disclosure to consumers, as the Acceptable Use Policy describes (1B).
  - Stratovell's oversight is structural: Claude returns one draft, Stratovell checks it with its own engines, and only
    the advisor approves, in Stratovell.
  - The client PDF carries disclosures and the sample notice.
  - The AUP's high-risk requirements page was **not read** for this review. Read it before submission and map each
    requirement to a screen or document.
- **No money movement.** Connectors may not autonomously transfer money or financial assets (4A). Stratovell has no
  execution path.
- **No advertising or sponsored content** (4C). There is none.
- **Qualified human oversight.** The directory doesn't define who qualifies. For a pilot or commercial use with real
  clients, the advisor's own registration, supervision and recordkeeping duties apply. Stratovell must not assert any
  firm fact the advisor hasn't recorded (the executive-v2 client proposal keeps the firm-neutral disclosures).

### 2.4 Plugin bundle requirements against Stratovell

- **Separate submission.** A plugin bundle is submitted separately from the connector; the docs suggest two
  submissions from the same organization.
  - Each version gets an automated validation and security scan. The outcomes are pass, held for a reviewer, or doesn't
    pass.
  - Later passing versions publish automatically unless that is turned off.
  - Each organization may make 10 submissions per 24 hours.
- **Public repository.** The repository may be private while validating and submitting, but "must be public before
  the listing goes live". **The owner has said the repository stays private.** The options are:
  - **(a)** List the connector only. Claude then works from the connector's own instructions and tool descriptions,
    without the skill.
  - **(b)** Later, publish the plugin folder alone from a separate public repository. This is an owner decision.
  - Recommendation: (a) first.
- **`claude plugin validate --profile directory --strict` on 0.1.3** (evidence:
  `docs/advisor-workflow-pr3-2026-12-27/plugin-0.1.3-validate.txt`) reports:
  - **Refused: no licence.** There is no LICENSE file and no `license` field. `LICENSING.md` reserves rights and grants
    no licence, so which licence (if any) the plugin carries is an **owner and legal decision**. This review doesn't
    pick one.
  - **Warnings:** no icon (a square PNG, 512–2048 px; it becomes the listing icon only the first time the plugin is
    saved), and no `privacyPolicyUrl`.
- **Version updates.** Raise `version` with every release. A listing keeps serving the last published version until a
  new one passes. No publisher rollback to an earlier version is documented. Delisting stops updates, and relisting can
  be declined.
  - For a directory listing, rollback therefore means publishing a new version with the earlier content. For zip
  uploads, the user removes the plugin and uploads `stratovell-plugin-0.1.2.zip` again.
- **Components that load on claude.ai.** Skills, and remote MCP with a fixed URL (shown under Connectors, working once
  connected). Hooks and agents are ignored in chat, and a top-level `bin/` is rejected. The package's layout check
  already refuses all of those.

### 2.5 Draft listing text (for review; not submitted)

- **Name:** Stratovell.
- **One-liner:** Prepare an evidence-based allocation proposal from a household an advisor shares, for the advisor to
  review and approve.
- **Description (outline):**
  - What is shared, and that the advisor consents for one engagement for 24 hours.
  - Claude reads only reviewed evidence and returns one draft.
  - Stratovell's own engines calculate every figure.
  - The advisor approves; nothing is executed.
  - Fictional data only in the public service.
- **Categories:** finance and productivity, to match the portal's list.
- **Example prompts:**
  - "Prepare an allocation proposal for the household I shared from Stratovell."
  - "Check whether the shared household's planned withdrawal is funded, and say what I need to resolve."
  - "Revise the proposal: keep Microsoft and stay within the 60/35/5 target."

### 2.6 Installation and connection friction (measured on our own flow)

| Step | Advisor effort | Friction |
|---|---|---|
| Find and install the connector or plugin | Directory search, one install | Low once listed. Today it is a zip upload under Customize → Plugins |
| Connect | Connect → Stratovell's consent page → Share → back to Claude | Medium. Consent is per engagement and per browser, and a grant lasts 24 hours, so a repeat proposal the next day means sharing again. That is intended (least privilege); keep it |
| Use | One prompt; Claude reads, checks and returns one draft | Low. The 30-call budget covers the realistic pass about 2.7 times over |
| Review and approve | In Stratovell, same browser | The advisor must use the browser that holds the workspace. A cross-device advisor would need hosted workspaces (not in scope) |
| Team or Enterprise | An Owner may have to allow the directory plugin or connector, or upload a custom one | Depends on the organization; Owners can set a plugin to not available, available, installed by default, or required |

## 3. ChatGPT: the plugin directory (second)

OpenAI's developer documentation was read on 27 Dec 2026 (section 9). `developers.openai.com/apps-sdk` now redirects
to `/plugins`. One plugin package can hold skills, an MCP server, or both, and the directory serves ChatGPT and Codex.
"Claude marketplace listings and approvals don't transfer."

### 3.1 Requirements against Stratovell

| Requirement (official) | Stratovell today | Gap |
|---|---|---|
| **Not a demo.** "Trial or demo plugins will not be accepted" (guideline 1.2b) | The public service is a fictional-data demonstration | **Blocking for a public listing.** The public demo can only be tested in ChatGPT as a custom MCP server connection; a listing needs the pilot or commercial stage (section 4) |
| **Reviewer test account.** "a login and password for a fully featured demo account that includes sample data". Extra steps such as sign-up or 2FA are rejected (1.4) | No accounts. The advisor's workspace is in their browser, and the reviewer must load a sample and share it first | **Blocking.** Needs hosted accounts and workspaces, a material architecture decision |
| Verified individual or business publisher on the OpenAI Platform; organization owner or `api.apps.write`; not an EU-data-residency project (2.1, app review) | None | Owner decision: publisher identity |
| Support contact (2.2) and a published privacy policy covering categories, purposes, recipients, retention and controls (4.1) | None | Same as Claude (section 2.2). Write once, for both |
| Remote MCP over Streamable HTTP; OAuth 2.1 for private data; PKCE S256; protected-resource metadata; the `resource` parameter echoed | Yes | — |
| Registration: CIMD preferred, DCR supported, or a pre-registered client | DCR | None required. CIMD would be an addition, not a replacement |
| **Redirect URI.** `https://chatgpt.com/connector/oauth/{callback_id}`, specific to each connection and shown in the portal. If the server supports RFC 9207 issuer identification (`authorization_response_iss_parameter_supported: true` and `iss` on every authorization response), ChatGPT uses the stable `https://chatgpt.com/connector_platform_oauth_redirect` instead | Allowlist is exactly Claude's two callbacks | Add RFC 9207 `iss` to authorization responses, then add the **one stable URI** as an exact entry. No wildcard and no `{callback_id}` pattern, so the rule stays exact. Owner approval needed |
| Domain verification: a plain-text token at `/.well-known/openai-apps-challenge` | No such route | A small route serving a token from configuration |
| UserInfo endpoint with `email` and `email_verified: true`, and the `openid` and `email` scopes. Listed as a setup step for OAuth plugins; required for Enterprise workspace domain restrictions | No user identity or email exists. Grants are anonymous per browser and engagement | **Material privacy and product decision.** Collecting advisor emails would be new personal data. Confirm with OpenAI whether it is required when domain restrictions aren't used |
| All three annotations as explicit booleans: `readOnlyHint`, `destructiveHint`, `openWorldHint` (6.3) | `readOnlyHint` and `openWorldHint` explicit; `destructiveHint` missing | The same additive fix as Claude's (section 2.2): `destructiveHint: false` everywhere. `propose_allocation` saves one draft and doesn't overwrite or delete |
| No steering toward this plugin over others (3.4). Instructions mustn't override platform safeguards (3.3b) | The skill says "follow this skill instead" of other financial skills | Reword for a ChatGPT package: keep Stratovell's own rules, drop the comparison with other plugins |
| Minimal data in inputs and responses, with no session IDs, trace IDs or timestamps unless strictly required; no conversation history (6.4, security guide) | Inputs are tool arguments only. Responses carry the share revision and evidence refs, which the workflow needs | Review each response for timestamps before submission |
| No execution of money transfers or investment trades (5.2b); no ads (5.4); no in-plugin selling of digital services (5.1) | None of these | — |
| Usage policies: no "tailored advice that requires a license, without appropriate involvement by a licensed professional"; no "automation of high-stakes actions … without human review" in "financial activities" | Claude drafts and the advisor approves in Stratovell. Nothing is executed | Structural fit. In a pilot, the advisor must be the licensed professional, and the firm's supervision applies |
| Five positive and three negative test cases, a video walkthrough URL and release notes (submission) | Okafor and Harrow scenarios; refusal cases exist (stale revision, already decided, invalid weights) | Ready in substance. A video is an owner decision |
| No API keys, fixed bearer tokens or server headers on public remote MCP | OAuth only | — |
| Desktop and mobile in ChatGPT (1.2c) | Stratovell is checked on desktop and phone; ChatGPT's mobile client is untested | Test when a ChatGPT connection exists |
| A staged change to the MCP URL or auth makes OAuth users reconnect | The 24-hour grant already asks for a fresh share | Low impact |

**Not stated on the pages read:** which ChatGPT plans can install directory plugins or add custom MCP servers
("Account and workspace policies apply"), and any submission fee. Both are **unverified**. Check the help centre
before planning a pilot.

### 3.2 What the same backend already offers

- **One backend.** ChatGPT would use the same `/api/mcp` endpoint, tools, evidence references, deterministic engines,
  one-decision rule, call budget and advisor approval. **No second calculation engine and no ChatGPT-specific proposal
  path.**
- **Callback allowlist.** The OAuth change is one exact entry (the stable URI) plus RFC 9207 `iss`. That also hardens
  the Claude flow against mix-up attacks. Arbitrary, wildcard and per-connection callbacks stay refused.
- **Provider-neutral wording.** The consent page names Claude in about ten places, and the connector instructions and
  the share's "What Claude will receive" preview do too. OpenAI asks for "provider-neutral language, such as 'the
  model'" in skills. Use the registered client's name, or neutral wording. This changes wording, not a contract.
- **Skill.** The Claude skill can go into the same ZIP after the wording changes. OpenAI converts
  `.claude-plugin/plugin.json`, but `.mcp.json` must carry OpenAI's `extensions["com.openai"].auth` block. That makes
  it a **separate package**: the Claude 0.1.x line stays as it is.

### 3.3 Smallest viable ChatGPT integration

1. **Test first, without listing.** Use a ChatGPT custom MCP server connection to an isolated preview with fictional
   data. A preview behind Vercel protection can't be reached, so use an unprotected rehearsal deployment or the
   production service after a release, as for Claude. Then ChatGPT can act as an independent acceptance tester.
2. **Server changes, each behind a flag that defaults off:**
   - RFC 9207 `iss` in authorization responses;
   - ChatGPT's stable redirect URI as one exact allowlist entry;
   - `destructiveHint: false` and tool titles;
   - provider-neutral consent wording.
3. **No widget or custom UI.** Text tool results only.
4. **Listing.** Only after the pilot stage resolves the "no demo" rule, reviewer accounts and the UserInfo question.

## 4. Three stages of use

| Stage | Data | Who | What must be true first |
|---|---|---|---|
| **Public demonstration** | Fictional households only (Okafor, Harrow, the sample) | Anyone who installs the Claude listing. In ChatGPT, only as a custom MCP server connection: OpenAI refuses demo plugins in its directory | Everything in section 2.2 marked blocking: privacy policy, support contact, documentation, tool titles. Public mode stays scripted and synthetic for Stratovell's own AI; the assistant is the user's own |
| **Controlled advisor pilot** | Real client data only with the advisor's firm's agreement | Named advisors under a pilot agreement | Everything above, plus: terms of service and a data-processing agreement; a security review of the hosted database, credential keys and retention; data residency; incident response; deletion on request; the firm's supervision and recordkeeping for AI-assisted proposals; real firm disclosures recorded by the firm. The listing must not be the pilot's path in (use a separate, unlisted connection). A ChatGPT listing also needs hosted reviewer accounts (section 3.1) |
| **Commercial use** | Real client data | Firms | The pilot's findings, plus: commercial licence terms (`LICENSING.md`); an independent security assessment; support SLAs; billing (out of scope here); the marketplaces' rules for paid services at that time |

## 5. Discovery and adoption measurement (no client-sensitive data)

Use what each marketplace reports, and add only counts that Stratovell's existing tables already imply. Never use
engagement content, names, account numbers, figures or prompts.

| Funnel step | Source | Measure |
|---|---|---|
| Listing views, install clicks, installs | Claude plugin Usage tab (listing views, install clicks, installs, active accounts, retention by surface, version share, component use, MCP tool-call error rate and latency; 90 days; CSV) | As reported |
| Connector health and tool use | Claude connector dashboard (server health, usage by tool) | As reported |
| ChatGPT installs, use and retention (only once listed) | OpenAI plugin analytics: installs and uninstalls, weekly active users, week-1 retention, install-to-first-use funnel, retention in weeks 1, 2 and 4, tool calls with error rate and latency, by surface | As reported |
| Successful connections | `stratovell_connector_grants` rows per day and origin, split by registered client (Claude or ChatGPT) | Count only |
| First completed proposal | Grants whose draft was saved (`draft is not null`) | Count, plus the share of grants that reach a draft |
| Approval | Approvals happen in the advisor's browser, so the server can't see them | Not measured. Any future signal would need an explicit, opt-in, count-only event and an owner decision |
| Repeat usage | Distinct `owner_hash` with grants in two or more weeks | Count only. `owner_hash` is already a one-way hash; never join it to anything else |
| Friction | Refusals by kind (stale revision, already decided, call limit, invalid weights) from recorded calls | Counts by kind; never arguments |

Any query over these tables is a reporting task over existing data: no migration, new table or new service.

## 6. Recommended sequence (each step needs the owner's go-ahead)

1. Deploy the reviewed release candidate, then install plugin 0.1.3 (it needs `check_allocation`). Keep 0.1.2 as the
   rollback.
2. Close the blocking connector gaps:
   - tool titles and `destructiveHint`;
   - privacy policy;
   - support contact;
   - documentation page;
   - reviewer test steps and three prompts.
3. Owner decisions:
   - the publisher entity and contact;
   - a custom domain (needed for Verified);
   - whether the plugin gets a licence, and which;
   - connector-only listing first.
4. Read the unread Claude pages (section 9) and the AUP's high-risk requirements, then submit the **connector** from a
   paid account.
5. ChatGPT, in this order, only if the owner pursues it:
   - test the public demo as a ChatGPT custom MCP server connection;
   - then the flagged server changes in section 3.3;
   - a listing only at the pilot stage, after the "no demo" rule, reviewer accounts and the UserInfo question are
     settled.

## 7. What this review did not do

- It did not submit, publish, purchase or provision anything.
- It did not change the repository's visibility, and did not add a licence.
- It did not change OAuth restrictions or the call budget.
- It did not read OpenAI's help-centre pages on which ChatGPT plans can use plugins (not on the allowed hosts).
- It did not read these Claude pages:
  - `claude.com/docs/directory/submission-status`, `plugins/admin`, `plugins/org-rollout`,
    `connectors/building/managing-your-listing`;
  - the Software Directory Terms;
  - the AUP's high-risk requirements.

## 8. Owner decisions in one place

- **Publisher.** Which account and organization submits, and the paid plan.
- **Public pages.** The support contact, privacy policy and documentation pages (none exist).
- **Domain.** A custom domain, needed for Verified.
- **Plugin listing.** Connector-only listing first, or a public plugin repository.
- **Plugin licence.** None today.
- **Claude Code users.** Whether they should be able to connect (loopback callbacks).
- **ChatGPT.** Whether to pursue it, given that the public demo can't be listed there.
- **ChatGPT callback.** Adding RFC 9207 `iss` and the one stable ChatGPT redirect URI to the allowlist.
- **Advisor identity.** Whether Stratovell should ever hold advisor accounts or emails. A ChatGPT listing needs
  reviewer logins and, for Enterprise domain restrictions, a verified email.

## 9. Official pages read (27 Dec 2026)

- **Claude connectors:**
  - `claude.com/docs/connectors/building/submission`
  - `claude.com/docs/connectors/building/review-criteria`
  - `claude.com/docs/connectors/building/authentication`
  - `claude.com/docs/connectors/building/after-publishing`
  - `claude.com/docs/connectors/verification`
- **Claude directory and plugins:**
  - `claude.com/docs/directory/publish`
  - `claude.com/docs/plugins/submit`
  - `claude.com/docs/plugins/pre-submission-checklist`
  - `claude.com/docs/plugins/platform-support`
  - `claude.com/docs/plugins/org-sync`
- **Claude Code plugins:**
  - `code.claude.com/docs/en/plugins/publish`
  - `code.claude.com/docs/en/plugins/manifest-reference`
  - `code.claude.com/docs/en/plugins/measure`
- **Policy:** `support.claude.com/en/articles/13145358-anthropic-software-directory-policy`
- **Repository:** `github.com/anthropics/claude-plugins-official` (README: it doesn't take third-party submissions)
- **OpenAI plugins** (`developers.openai.com/apps-sdk` now redirects to `/plugins`):
  - `developers.openai.com/plugins`
  - `developers.openai.com/plugins/deploy/submission`
  - `developers.openai.com/plugins/plugin-guidelines`
  - `developers.openai.com/plugins/build/auth`
  - `developers.openai.com/plugins/guides/submit-claude-plugin`
  - `developers.openai.com/plugins/deploy/app-review`
  - `developers.openai.com/plugins/deploy/analytics`
  - `developers.openai.com/plugins/deploy/connect-chatgpt`
  - `developers.openai.com/plugins/guides/security-privacy`
  - `developers.openai.com/plugins/deploy/submission-errors`
  - `developers.openai.com/plugins/changelog`, `build/plugins`, `concepts/plugins` and `build/managed-authorization`
    (skimmed)
- **OpenAI policy:** `openai.com/policies/usage-policies`
