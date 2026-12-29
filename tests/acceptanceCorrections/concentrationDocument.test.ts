import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, type M } from "../support/allocationFixture";
import { draftDocument, section, standaloneTrim } from "./support";

// ACCEPTANCE_CORRECTIONS.md finding 2, in the client proposal: a newly generated document (executive-v3) names the
// holding that becomes the largest; a document under executive-v2 keeps its sentence. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});
const NOW = "2026-12-22T12:00:00Z";
let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  m = await load();
});
afterEach(() => vi.useRealTimers());

describe("client proposal concentration", () => {
  it("executive-v3 names the holding that becomes the largest", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    const story = section(await draftDocument(m, "executive-v3", NOW), "your-proposal");
    expect(story).toContain("The largest single holding is Fictional Equity Fund at 70.0% of the investment scope now. After the proposed changes it is 10.0%, and Fictional Core Bond Fund (Fictional Taxable Account) becomes the largest single holding at 25.0%.");
  });

  it("executive-v2 keeps the sentence it was approved with", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    const story = section(await draftDocument(m, "executive-v2", NOW), "your-proposal");
    expect(story).toContain("The largest single holding, Fictional Equity Fund, is 70.0% of the investment scope now and 10.0% after the proposed changes.");
  });
});
