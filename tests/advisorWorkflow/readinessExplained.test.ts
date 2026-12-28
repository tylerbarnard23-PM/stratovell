import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, store, textOf, type M } from "../support/allocationFixture";
import { addToProposal, decide, household } from "../support/okaforTwoAccounts";
import { call, connect, harness } from "../support/connectorHarness";
import { randomBytes } from "node:crypto";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md §12, correction C3 (item 4): Claude can't verify the advisor profile and the
// required disclosures because the share withholds them. It must say why, without exposing them, and Stratovell's
// readiness decides, so Claude's "ready" and Stratovell's own readiness never read as contradictory. Fictional data.

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M & Awaited<ReturnType<typeof extra>>;
async function extra() {
  return { ...(await import("@/engines/complianceEngine")), ...(await import("@/copilot/connectorInputs")), ...(await import("@/components/connector/shareBuild")) };
}
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = { ...(await load()), ...(await extra()) };
});
afterEach(() => vi.useRealTimers());

type Readiness = { ready: boolean; checks: { check: string; passed: boolean | null; detail: string | null }[]; not_shared?: string; stratovell_decides?: string[]; explanation?: string };
async function throughConnector(): Promise<{ parsed: Readiness; raw: string }> {
  const h = await harness(T0);
  try {
    const { token } = await connect(h, m, randomBytes(32).toString("base64url"));
    const raw = (await call(h, token, "check_proposal_readiness")).first;
    return { parsed: JSON.parse(raw) as Readiness, raw };
  } finally {
    await h.close();
  }
}

describe("C3: Claude's readiness names what Stratovell decides, and why, without the withheld facts", () => {
  it("lists the two withheld checks Stratovell decides and explains why Claude can't see them", async () => {
    household(m);
    addToProposal(m, await decide(m));
    const app = m.workspaceReadiness(store(m), T0);
    const withheld = app.filter((c) => c.code === "advisor_profile" || c.code === "disclosures_included").map((c) => c.label);
    expect(withheld).toHaveLength(2);
    const { parsed, raw } = await throughConnector();
    expect(parsed.stratovell_decides).toEqual(withheld);
    expect(parsed.explanation).toContain(m.WITHHELD_READINESS_REASON);
    expect(parsed.explanation).toMatch(/"ready" covers only the checks shared with you/);
    expect(parsed.explanation).toMatch(/Stratovell decides whether the proposal is ready/);
    // `ready` and `checks` keep their shapes (plugin 0.1.2 reads them as before).
    expect(typeof parsed.ready).toBe("boolean");
    expect(parsed.not_shared).toMatch(/advisor profile and the required disclosures/);
    // Nothing the share withholds is in the answer: the advisor's identity and the disclosure texts.
    const s = store(m);
    for (const v of [s.advisor.name, s.advisor.firmName, s.advisor.email, s.advisor.phone, ...(s.advisor.licenseNumbers ?? [])].filter((x): x is string => typeof x === "string" && x.length > 3)) expect(raw).not.toContain(v);
    for (const d of s.disclosures) if (d.body && d.body.length > 20) expect(raw).not.toContain(d.body.slice(0, 40));
  });

  it("Stratovell's share preview says the same thing in the same words", async () => {
    household(m);
    addToProposal(m, await decide(m));
    const { SharePreview } = await import("@/components/connector/SharePreview");
    const build = m.buildShare(store(m), "0123456789abcdef0123456789abcdef", false);
    const html = m.renderToStaticMarkup(React.createElement(SharePreview, { build, recipient: "Claude", grantHours: 24 }));
    const line = html.match(/data-testid="connector-readiness-scope"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "";
    expect(textOf(line)).toContain(m.WITHHELD_READINESS_REASON);
    expect(textOf(line)).toMatch(/Claude reports them as checked by Stratovell, not as passing or failing\. Stratovell's readiness, on Proposal, decides\./);
  });
});
