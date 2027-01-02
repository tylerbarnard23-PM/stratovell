import { describe, expect, it } from "vitest";
import { runDemoCopilot } from "@/copilot/demo";
import { draftClaimTexts, parseFigures } from "@/copilot/evidence";
import type { CopilotSnapshot } from "@/copilot/snapshot";
import { SEED_HOLDINGS } from "@/data/seedHoldings";
import { SEED_FX_RATES } from "@/data/seedFxRates";
import { SEED_ACCOUNTS } from "@/data/seedAccounts";
import { SEED_ADVISOR, SEED_CLIENT } from "@/data/seedClient";
import { SEED_RECOMMENDATIONS } from "@/data/seedRecommendations";
import { DISCLOSURE_LIBRARY } from "@/domain/disclosureLibrary";
import { newWorkingDraft } from "@/engines/allocationDesk";
import { generateInsights } from "@/engines/insightEngine";
import { normalizeHoldings } from "@/engines/normalizationEngine";
import type { Holding, Recommendation } from "@/domain/types";

// #216 A3 (docs/roadmap/POST_215_CORRECTIONS.md, claim inventory): scripted and sample recommendation text states only
// what the recorded data supports. Each expectation below is read from the raw fixture (a holding's cost basis, an
// account's recorded tax treatment, a holding's asset class, whether the record states a size), never from the wording
// under test.

const text = (r: Recommendation) =>
  [r.title, r.rationale, r.clientBenefit, r.riskTradeoff, r.taxNote, r.implementationStep, r.complianceNote].filter(Boolean).join(" ");
const holding = (id?: string) => SEED_HOLDINGS.find((h) => h.id === id);
const account = (id?: string) => SEED_ACCOUNTS.find((a) => a.id === id);
// A size is stated by an action amount or by a proposed value that differs from the current one.
const stated = (r: Recommendation) => r.actionAmount != null || r.proposedValue !== r.currentValue;

describe("the sample recommendations claim only what the records support", () => {
  it("no saving, benchmark or tracking figure is claimed without the data behind it", () => {
    for (const r of SEED_RECOMMENDATIONS) {
      const t = text(r);
      // No fee saving is stated: no replacement fund or size is recorded on any sample.
      expect(t, r.id).not.toMatch(/sav(e|es|ing)[^.]*\$|\$[\d,.]+[^.]*\/\s*yr/i);
      expect(t, r.id).not.toMatch(/benchmark|tracking error/i);
      expect(t, r.id).not.toMatch(/\bmodel(l)?ing\b|municipal yield/i);
    }
  });

  it("a gain or loss is mentioned only where the holding's cost basis is recorded, and never its holding period", () => {
    for (const r of SEED_RECOMMENDATIONS) {
      const t = text(r);
      const h = holding(r.relatedHoldingId);
      if (h?.costBasis == null) expect(t, r.id).not.toMatch(/\bgains?\b|\blosses\b|built-in/i);
      // No acquisition date or lot is recorded for any sample holding.
      expect(t, r.id).not.toMatch(/long-term|short-term|long-held/i);
    }
  });

  it("no tax effect is inferred from an account's type", () => {
    for (const r of SEED_RECOMMENDATIONS) {
      const a = account(holding(r.relatedHoldingId)?.accountId);
      if (!a || a.taxTreatment == null) expect(text(r), r.id).not.toMatch(/tax-deferred|no current tax|taxable account|tax-free/i);
    }
  });

  it("an unsized recommendation states no target size and no freed-up funding", () => {
    for (const r of SEED_RECOMMENDATIONS.filter((x) => !stated(x))) {
      expect(text(r), r.id).not.toMatch(/\bto (a target )?~?\d+(\.\d+)?%/i);
      expect(text(r), r.id).not.toMatch(/freed capital|frees up|available for/i);
    }
  });

  it("a concentration claim agrees with the engine's review level", () => {
    const holdings = normalizeHoldings(SEED_HOLDINGS, SEED_FX_RATES, "USD");
    const flagged = new Set(
      generateInsights({ holdings, reportingCurrency: "USD" })
        .filter((i) => i.category === "concentration")
        .flatMap((i) => i.relatedHoldingIds)
    );
    for (const r of SEED_RECOMMENDATIONS) {
      if (!flagged.has(r.relatedHoldingId ?? "")) expect(text(r), r.id).not.toMatch(/exceeds[^.]*(threshold|review level)/i);
    }
  });

  it("a holding is described by its recorded asset class", () => {
    for (const r of SEED_RECOMMENDATIONS) {
      const h = holding(r.relatedHoldingId);
      if (h && h.assetClass !== "cash") expect(r.title, r.id).not.toMatch(/\bcash\b/i);
    }
  });

  it("no sample describes a proposal as carried out", () => {
    for (const r of SEED_RECOMMENDATIONS) expect(text(r), r.id).not.toMatch(/\b(was|were|has been|have been) (sold|bought|executed|placed|replaced|trimmed)\b/i);
  });
});

// The scripted demo drafts a trim of a tradeable concentrated position. A small household of three holdings in the US
// brokerage account makes Apple concentrated; its cost basis decides what the draft may say about the gain.
const household = (aapl: Partial<Holding>): CopilotSnapshot => {
  const ids = new Set(["h_aapl", "h_msft", "h_vti"]);
  const holdings = SEED_HOLDINGS.filter((h) => ids.has(h.id)).map((h) => (h.id === "h_aapl" ? { ...h, ...aapl } : h));
  return {
    client: SEED_CLIENT,
    advisor: SEED_ADVISOR,
    accounts: SEED_ACCOUNTS.filter((a) => a.id === "acc_brokerage_us"),
    holdings,
    fxRates: SEED_FX_RATES,
    recommendations: [],
    disclosures: DISCLOSURE_LIBRARY,
    workingDraft: newWorkingDraft("2026-10-01T00:00:00.000Z"),
  };
};
const trimOf = (snap: CopilotSnapshot) => {
  const out = runDemoCopilot(snap, "Draft recommendations");
  const d = out.drafts.find((x) => x.relatedHoldingId === "h_aapl");
  expect(d, out.answer).toBeDefined();
  return d!;
};

describe("the scripted demo's trim says what the cost basis supports", () => {
  it("a recorded basis below the value: the sale realizes part of a gain, with no holding period claimed", () => {
    const d = trimOf(household({})); // cost basis 412,000 against 4,200 × 224.18 = 941,556
    expect(d.riskTradeoff).toMatch(/gain/i);
    expect(d.riskTradeoff).not.toMatch(/long-held|long-term/i);
  });

  it("a recorded basis above the value: the sale realizes part of a loss", () => {
    const d = trimOf(household({ costBasis: 1_200_000 }));
    expect(d.riskTradeoff).toMatch(/loss/i);
    expect(d.riskTradeoff).not.toMatch(/\bgains?\b/i);
  });

  it("no basis recorded: neither a gain nor a loss is claimed", () => {
    const d = trimOf(household({ costBasis: undefined }));
    expect(d.riskTradeoff).not.toMatch(/realizes? (a |part of )?(the )?(gain|loss)/i);
    expect(d.riskTradeoff).toMatch(/cost basis isn't recorded/i);
    // The trim is already sized by the engine; the note doesn't ask for it to be sized again.
    expect(d.taxNote).not.toMatch(/before sizing/i);
  });
});

describe("the scripted demo's fee review states no saving before a replacement is chosen", () => {
  it("the client benefit depends on the fund chosen", () => {
    const out = runDemoCopilot(
      { client: SEED_CLIENT, advisor: SEED_ADVISOR, accounts: SEED_ACCOUNTS, holdings: SEED_HOLDINGS, fxRates: SEED_FX_RATES, recommendations: [], disclosures: DISCLOSURE_LIBRARY, workingDraft: newWorkingDraft("2026-10-01T00:00:00.000Z") },
      "Draft recommendations"
    );
    const d = out.drafts.find((x) => x.type === "replace_high_fee_fund");
    expect(d, out.answer).toBeDefined();
    expect(d!.clientBenefit).not.toMatch(/same exposure/i);
    expect(d!.clientBenefit).toMatch(/depends on the (fund|replacement) chosen/i);
  });
});

describe("the scripted demo's figures are checked as Claude's are", () => {
  it("every figure in a draft's client-visible words is checked against the engine, not only the rationale", () => {
    const out = runDemoCopilot(household({}), "Draft recommendations");
    const inDrafts = draftClaimTexts(out.drafts).reduce((n, t) => n + parseFigures(t).length, 0);
    const inAnswer = parseFigures(out.answer).length;
    // The trim's tax note states the recorded cost basis ($412,000, printed compact); it is checked with the rest.
    expect(out.drafts.some((d) => /\$412(\.0)?(K|,000)/.test(d.taxNote ?? ""))).toBe(true);
    expect(out.figures.claims).toBeGreaterThanOrEqual(inDrafts + inAnswer);
    expect(out.figures.unsupported).toEqual([]);
  });
});
