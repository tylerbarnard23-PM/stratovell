import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { Recommendation } from "@/domain/types";
import { EQUITY, load, portfolio, store, type M } from "../support/allocationFixture";

// ACCEPTANCE_CORRECTIONS.md finding 2: Before you approve reports the largest holding for the whole draft, including a
// draft of the advisor's own standalone recommendations with no trade group, and names a holding that becomes the
// largest. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

// ACCEPTANCE_CORRECTIONS.md finding 9: once the advisor builds the proposal by hand (recommendations of their own in
// it, nothing shared with Claude and nothing Claude drafted), the Claude workspace folds away behind one line so
// Review is next; it stays one click away. The connector instructions name the plugins this release supports.
// Fictional data only.
let m: M & { Stage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  m = { ...(await load()), Stage: (await import("@/components/proposal/ProposalStage")).default };
});
afterEach(() => vi.useRealTimers());

const T = "2026-12-22T12:00:00Z";
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ id: "r_own", type: "reduce", title: "Trim the equity fund", rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, relatedHoldingId: EQUITY, actionAmount: 100_000, ...over }) as Recommendation;
const page = () => {
  m.useAtlasStore.setState({ hasHydrated: true });
  return m.renderToStaticMarkup(React.createElement(m.Stage));
};

describe("finding 9: the manual proposal path", () => {
  it("with the advisor's own recommendations and no Claude work, Prepare with Claude folds to one optional line", () => {
    portfolio(m, "growth");
    const r = rec({});
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    const html = page();
    expect(html).toMatch(/<details[^>]*data-testid="claude-optional"(?![^>]*\sopen)/);
    expect(html).toContain("Prepare with Claude instead (optional)");
  });

  it("before anything is written, and once Claude drafted, the Claude workspace stays open as before", () => {
    portfolio(m, "growth");
    expect(page()).not.toContain('data-testid="claude-optional"');
    const r = rec({ origin: { kind: "connector" } as Recommendation["origin"] });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    expect(page()).not.toContain('data-testid="claude-optional"');
  });

  it("the duplicate-entry note names both plugins on the primary address", async () => {
    const { CONNECTOR_ADDRESSES } = await import("@/components/connector/connectorAddresses");
    const { DuplicateEntries } = await import("@/components/connector/DuplicateEntries");
    const html = m.renderToStaticMarkup(React.createElement(DuplicateEntries, { address: CONNECTOR_ADDRESSES.primary }));
    expect(html).toContain("plugin 0.1.3 or 0.1.2");
  });
});
