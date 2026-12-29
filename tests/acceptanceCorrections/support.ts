import * as React from "react";
import type { Recommendation } from "@/domain/types";
import { EQUITY, portfolio, store, type M } from "../support/allocationFixture";

// ACCEPTANCE_CORRECTIONS.md: shared fictional setups for the document checks (the allocation fixture's USD 500,000
// account: equity fund 350,000, core bond fund 125,000, cash 25,000).

const T = "2026-12-22T12:00:00Z";
export const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ id: "r_trim", type: "reduce", title: "Trim the equity fund", rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, ...over }) as Recommendation;

/** A draft of one standalone recommendation (no trade group): trim the equity fund by 300,000. */
export function standaloneTrim(m: M, over: Partial<Recommendation> = {}, brief: "growth" | "cash_and_caution" = "growth") {
  portfolio(m, brief);
  const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000, ...over });
  m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] } });
  return r;
}

/** The in-app draft preview: the template with the inputs proposal-pdf/[id]/page.tsx gives it, under a chosen layout. */
export async function draftDocument(m: M, clientProposal: string | undefined, now: string, variant: "draft" | "final" = "draft", layout?: "full" | "meeting") {
  const s = store(m);
  const holdings = m.normalizeHoldings(s.holdings, s.fxRates, s.client.proposalOutputCurrency);
  const inputs = m.documentDraftInputs({ client: s.client, accounts: s.accounts, holdings, recommendations: s.recommendations, workingDraft: s.workingDraft, alternatives: s.alternatives } as never);
  const d = await import("@/engines/clientDiscovery");
  const c = await import("@/engines/complianceEngine");
  const props = {
    client: s.client, advisor: s.advisor, accounts: s.accounts, holdings, recommendations: s.recommendations, proposal: s.proposal,
    sections: s.proposalSections, disclosures: s.disclosures.filter((x) => s.proposal.disclosureIds.includes(x.id) || x.required),
    fxRates: s.fxRates, fxConfirmation: s.fxConfirmation, strategies: s.strategies, models: s.models, modelPin: null,
    clientBrief: d.presentedClientBrief(s.client), riskAssessment: d.presentedRiskAssessment(s.client),
    accountWording: (await import("@/domain/accountTaxonomy")).ACCOUNT_WORDING, deliveryLayout: (await import("@/domain/deliveryLayout")).DELIVERY_LAYOUT,
    holdingCurrencyLabels: (await import("@/domain/holdingCurrencyLabels")).HOLDING_CURRENCY_LABELS, recordLayout: (await import("@/domain/recordLayout")).RECORD_LAYOUT,
    clientSections: (await import("@/domain/clientSections")).CLIENT_SECTIONS, clientWording: (await import("@/domain/clientWording")).CLIENT_WORDING,
    clientProposal,
    requiredDiscovery: d.requiredDiscoveryCount(s.client, c.discoveryFactsOfNormalized(holdings, s.classifications)),
    allocationTargets: inputs.allocationTargets, withdrawalReserve: inputs.withdrawalReserve, draftScopeAccountIds: inputs.scopeAccountIds,
    classifications: s.classifications, now, variant,
    ...(layout ? { layout } : {}),
  };
  return m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, props as never));
}

/** Visible text of rendered markup, tags removed and whitespace collapsed. */
export const textOf = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
/** One `data-section` block's text. */
export const section = (markup: string, name: string) => {
  const at = markup.indexOf(`data-section="${name}"`);
  if (at < 0) return "";
  const next = markup.indexOf("data-section=", at + 10);
  return textOf(markup.slice(at, next < 0 ? undefined : next));
};
