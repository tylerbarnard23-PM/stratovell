// The screen presentation renders the approved version's meeting content, and nothing else: the figures exactly as the
// meeting proposal prints them, the version indicator and the read-only statement, the limitations of a stale input,
// and no store write. Expected strings are the hand-checked values in docs/roadmap/CLIENT_PRESENTATION.md §3.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot } from "@/domain/types";
import { NOW, load, textOf, type M } from "../support/allocationFixture";
import { contentOf, lindqvist, meetingProposalText, okafor } from "../support/presentationFixtures";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});


let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  m = await load();
});
afterEach(() => vi.useRealTimers());

const noop = () => {};
async function markup(v: ApprovedSnapshot, section: string, at?: string) {
  (globalThis as unknown as { window: { location: { hash: string } } }).window.location.hash = `#${section}`;
  const { content } = await contentOf(v, { at });
  const { meetingExplanation } = await import("@/engines/meetingExplanation");
  const { ClientPresentation } = await import("@/components/presentation/ClientPresentation");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const html = renderToStaticMarkup(
    React.createElement(ClientPresentation, { content: content!, explanation: meetingExplanation(v), documents: { download: noop, busy: null, message: null }, onShowDocument: noop, backHref: "/engagement/deliver" })
  );
  return { html, content: content! };
}
async function screen(v: ApprovedSnapshot, section: string, at?: string) {
  return textOf((await markup(v, section, at)).html);
}
/** The text of the element with this test id, and its tag, from static markup. */
function part(html: string, testId: string): string {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) return "";
  const open = html.lastIndexOf("<", at);
  const tag = html.slice(open + 1).match(/^[a-z]+/)![0];
  let depth = 0;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
  re.lastIndex = open;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(open, re.lastIndex);
  }
  return html.slice(open);
}
const persisted = () => JSON.stringify((m.useAtlasStore.getState() as unknown as Record<string, unknown>));

describe("the screen presentation of an approved version", () => {
  it("names the approved version and says it is a read-only view, on every section", async () => {
    const v = await okafor(m);
    for (const s of ["overview", "portfolio", "changes", "considerations", "next-steps"]) {
      const t = await screen(v, s);
      expect(t, s).toContain("Approved version 1");
      expect(t, s).toMatch(/Read-only view ?: not an issued document, a signed agreement or a trading authorization/);
      expect(t, s).toContain(`Fingerprint ${v.fingerprint}.`);
    }
  });

  it("Okafor: shows the comparison and the proposed transactions exactly as the meeting proposal prints them", async () => {
    const v = await okafor(m);
    const pdf = await meetingProposalText(v);
    const t = await screen(v, "portfolio");
    for (const s of ["87.2%", "70.5%", "−16.6 points", "10.0%", "26.0%", "+15.9 points", "2.8%", "3.5%", "+0.7 points"]) expect(t, s).toContain(s);
    for (const s of ["$3,011,385", "$2,436,385", "$346,350", "$896,350", "$96,400", "$121,400"]) expect(t, s).toContain(s);
    expect(t).toContain("Proposed purchases $550,000");
    expect(t).toContain("Proposed sales $575,000");
    expect(t).toContain("Net change in cash (proposed) +$25,000");
    expect(t).toContain("Proposed, not executed: no trade has been placed.");
    expect(t).not.toMatch(/\b(Bought|Sold)\b/);
    for (const s of ["Equity 87.2% 70.5%", "$550,000", "$575,000", "+$25,000"]) expect(pdf, s).toContain(s);
  });

  it("Okafor: each change is labelled proposed, never as a completed trade", async () => {
    const v = await okafor(m);
    const t = await screen(v, "changes");
    expect(t).toContain("Apple Inc.");
    expect(t).toContain("Proposed reduction");
    expect(t).toContain("Proposed increase");
    expect(t).toContain("−$300,000");
    expect(t).toContain("+$550,000");
    expect(t).not.toMatch(/\b(was|were|has been|have been) (sold|bought|executed|completed)\b/i);
    expect(t).not.toMatch(/\b(Bought|Sold)\b/);
  });

  it("Lindqvist-Adeyemi: the reserve earmarked for the withdrawal is shown apart from the account's own reserve", async () => {
    const v = await lindqvist(m);
    const t = await screen(v, "considerations", v.approvedAt);
    expect(t).toContain("Planned withdrawal: USD 100,000, within 1 year.");
    expect(t).toContain("Kept in cash $115,000");
    expect(t).toContain("Earmarked for the planned withdrawal $100,000");
    expect(t).toContain("The account's own reserve $15,000");
    expect(t).toContain("Eligible cash after the proposed changes $400,000");
    expect(t).toContain("The withdrawal is set aside in full in the accounts this proposal covers.");
  });

  it("Lindqvist-Adeyemi weeks later: the stale rate is named, the check time is formatted, the frozen figures are unchanged", async () => {
    const v = await lindqvist(m);
    const atApproval = await screen(v, "portfolio", v.approvedAt);
    const later = await screen(v, "portfolio", "2026-12-30T09:00:00.000Z");
    expect(atApproval).not.toContain("final documents can't be issued");
    expect(later).toContain("These figures are frozen as approved on");
    expect(later).toContain("As of Dec 30, 2026, 9:00 AM, final documents can't be issued from this version");
    expect(later).toMatch(/Exchange rates current/);
    expect(later).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
    const figures = (t: string) => t.slice(t.indexOf("2 of 5"));
    expect(figures(later)).toBe(figures(atApproval));
  });

  it("keeps a SAMPLE / DEMONSTRATION ONLY label in the fixed footer on every section", async () => {
    const v = await okafor(m);
    for (const s of ["overview", "portfolio", "changes", "considerations", "next-steps"]) {
      const { html } = await markup(v, s);
      expect(textOf(part(part(html, "presentation-footer"), "presentation-sample")).trim(), s).toBe("SAMPLE / DEMONSTRATION ONLY");
    }
  });

  it("says the figures are frozen as approved, apart from anything checked today", async () => {
    const v = await okafor(m);
    const { html, content } = await markup(v, "overview");
    expect(textOf(part(html, "presentation-version"))).toContain(`Figures as approved on ${content.version!.approvedAt}.`);
  });

  it("a known issuance blocker: frozen figures, a new version as the remedy, and a route to Deliver instead of downloads", async () => {
    const v = await lindqvist(m);
    const later = "2026-12-30T09:00:00.000Z";
    const { html, content } = await markup(v, "next-steps", later);
    const note = textOf(part(html, "presentation-blocked"));
    expect(note).toContain(`These figures are frozen as approved on ${content.version!.approvedAt} and don't reflect later changes in the workspace.`);
    expect(note).toContain("As of Dec 30, 2026, 9:00 AM, final documents can't be issued from this version:");
    expect(note).toContain("To issue documents, resolve this in the workspace and approve a new version. Refreshing data doesn't update or restore this version, which stays as approved.");
    expect(part(html, "presentation-blocked")).toMatch(/<a [^>]*href="\/engagement\/deliver"[^>]*data-testid="presentation-blocked-deliver"/);
    const docs = part(html, "presentation-documents");
    expect(docs).not.toContain("presentation-download-");
    expect(textOf(docs)).toContain("Final documents can't be issued from approved version 1 as of Dec 30, 2026, 9:00 AM.");
    expect(docs).toMatch(/<a [^>]*href="\/engagement\/deliver"[^>]*data-testid="presentation-documents-deliver"/);
    // Without a blocker the downloads are offered as before.
    const fresh = await markup(v, "next-steps", v.approvedAt);
    expect(part(fresh.html, "presentation-documents")).toContain("presentation-download-meeting_proposal");
    expect(fresh.html).not.toContain("presentation-blocked");
  });

  it("rendering every section writes nothing to the store: versions, fingerprints and PDF history are unchanged", async () => {
    const v = await lindqvist(m);
    const before = persisted();
    for (const s of ["overview", "portfolio", "changes", "considerations", "next-steps"]) await screen(v, s);
    expect(persisted()).toBe(before);
  });
});
