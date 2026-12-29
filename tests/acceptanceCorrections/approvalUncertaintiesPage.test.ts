import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { EQUITY, load, store, type M } from "../support/allocationFixture";
import { standaloneTrim } from "./support";

// ACCEPTANCE_CORRECTIONS.md finding 4: the Deliver approval card shows the open points the version would carry, and
// says readiness is technical, before the advisor approves. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/deliver/review", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

let m: M & { ReviewPage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  m = { ...(await load()), ReviewPage: (await import("@/app/review/page")).default };
});
afterEach(() => vi.useRealTimers());

describe("finding 4: the Deliver approval card", () => {
  it("lists the open points and separates readiness from suitability", () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === EQUITY ? { ...h, assetName: "Fictional Industrial Co.", assetType: "stock" } : h)) as never, hasHydrated: true });
    const html = m.renderToStaticMarkup(React.createElement(m.ReviewPage));
    const card = html.split('id="approve-version"')[1] ?? "";
    expect(card).toContain('data-testid="approval-uncertainties"');
    expect(card).toMatch(/data-kind="tax"[\s\S]*Fictional Industrial Co\.&#x27;s cost basis isn&#x27;t recorded/);
    expect(card).toMatch(/data-kind="concentration"[\s\S]*Fictional Industrial Co\. is still 10\.0% of the investment scope after the proposal/);
    expect(card).toMatch(/data-kind="valuation"/);
    expect(card).toContain("doesn&#x27;t establish that the proposal is suitable for the client or complete");
  });
});
