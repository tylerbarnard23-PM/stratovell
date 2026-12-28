import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { Recommendation } from "@/domain/types";
import { BONDS, EQUITY, load, portfolio, store, type M } from "../support/allocationFixture";

// ACCEPTANCE_CORRECTIONS.md finding 2: Before you approve reports the largest holding for the whole draft, including a
// draft of the advisor's own standalone recommendations with no trade group, and names a holding that becomes the
// largest. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/recommendations", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

let m: M & { RecommendationsPage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  m = { ...(await load()), RecommendationsPage: (await import("@/app/recommendations/page")).default };
});
afterEach(() => vi.useRealTimers());

const T = "2026-12-22T12:00:00Z";
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ id: "r_trim", type: "reduce", title: "Trim the equity fund", rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, ...over }) as Recommendation;

describe("Before you approve: concentration for a standalone draft", () => {
  it("shows the panel without any trade group and names the holding that becomes the largest", () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000 });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
    m.useAtlasStore.setState({ hasHydrated: true });
    const html = m.renderToStaticMarkup(React.createElement(m.RecommendationsPage));
    const block = html.split('data-testid="review-checks-concentration"')[1]?.split("</p>")[0] ?? "";
    expect(block).toContain("Fictional Equity Fund at 70.0% of the investment scope now");
    expect(block).toContain("Fictional Core Bond Fund (Fictional Taxable Account) becomes the largest single holding at 25.0%");
    expect(block).not.toMatch(/Cash/);
    expect(BONDS).toBeTruthy();
  });
});
