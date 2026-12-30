"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useAtlasStore } from "@/store/useStore";
import { useNormalizedHoldings } from "@/hooks/useNormalizedHoldings";
import { useFxNow } from "@/hooks/useFxNow";
import { presentedClientBrief, presentedRiskAssessment, requiredDiscoveryCount } from "@/engines/clientDiscovery";
import { discoveryFactsOfNormalized } from "@/engines/complianceEngine";
import { ACCOUNT_WORDING } from "@/domain/accountTaxonomy";
import { CLIENT_SECTIONS } from "@/domain/clientSections";
import { CLIENT_WORDING } from "@/domain/clientWording";
import { CLIENT_PROPOSAL } from "@/domain/clientProposal";
import { DELIVERY_LAYOUT } from "@/domain/deliveryLayout";
import { HOLDING_CURRENCY_LABELS } from "@/domain/holdingCurrencyLabels";
import { RECORD_LAYOUT } from "@/domain/recordLayout";
import { ProposalPdfTemplate } from "@/pdf/templates/ProposalPdfTemplate";
import { ClientOnly } from "@/components/layout/ClientOnly";
import { documentDraftInputs, reviewedAlternative } from "@/engines/approvedSnapshot";

// Live preview that mirrors the print template using the in-browser store.
// Used inside the PDF Preview iframe. Server-side Puppeteer renders use /proposal-print/[jobId].

export default function ProposalPdfPage() {
  return (
    <ClientOnly fallback={<div style={{ padding: 24, fontFamily: "ui-sans-serif" }}>Loading proposal preview…</div>}>
      <Inner />
    </ClientOnly>
  );
}

function Inner() {
  const params = useSearchParams();
  const variant = (params?.get("variant") as "draft" | "final") ?? "draft";
  // COMPACT_CLIENT_PROPOSAL.md §2: the PDF Preview asks for the meeting proposal; any other link keeps the full one.
  const layout = params?.get("layout") === "meeting" ? "meeting" : "full";
  const client = useAtlasStore((s) => s.client);
  const advisor = useAtlasStore((s) => s.advisor);
  const accounts = useAtlasStore((s) => s.accounts);
  const recommendations = useAtlasStore((s) => s.recommendations);
  const proposal = useAtlasStore((s) => s.proposal);
  const sections = useAtlasStore((s) => s.proposalSections);
  const disclosures = useAtlasStore((s) => s.disclosures);
  const fxRates = useAtlasStore((s) => s.fxRates);
  const fxConfirmation = useAtlasStore((s) => s.fxConfirmation);
  const strategies = useAtlasStore((s) => s.strategies);
  const models = useAtlasStore((s) => s.models);
  const recs = useAtlasStore((s) => s.recommendations);
  const workingDraft = useAtlasStore((s) => s.workingDraft);
  const alternatives = useAtlasStore((s) => s.alternatives);
  // Final usability task 8a: the records the concise rule reads for each holding's currency and country.
  const classifications = useAtlasStore((s) => s.classifications);
  // D2a: the pin of the alternative whose approved actions the document shows.
  const modelPin = React.useMemo(() => reviewedAlternative({ recommendations: recs, workingDraft, alternatives }).model ?? null, [recs, workingDraft, alternatives]);
  const now = useFxNow();
  const { holdings } = useNormalizedHoldings();
  // ADVISOR_WORKFLOW_QUALITY.md PR 5: the required discovery count, by the rule readiness uses.
  const requiredDiscovery = React.useMemo(() => requiredDiscoveryCount(client, discoveryFactsOfNormalized(holdings, classifications)), [client, holdings, classifications]);
  // Codex on 881aa49: the reserve confirmed for the planned withdrawal (only that part is set aside for it).
  // Codex on c1d105f: with the targets, from the reviewed alternative (the one whose approved actions it shows).
  const { allocationTargets, withdrawalReserve, scopeAccountIds: draftScopeAccountIds } = React.useMemo(
    () => documentDraftInputs({ client, accounts, holdings, recommendations: recs, workingDraft, alternatives }),
    [client, accounts, holdings, recs, workingDraft, alternatives]
  );

  return (
    <ProposalPdfTemplate
      client={client}
      advisor={advisor}
      accounts={accounts}
      holdings={holdings}
      recommendations={recommendations}
      proposal={proposal}
      sections={sections}
      disclosures={disclosures.filter((d) => proposal.disclosureIds.includes(d.id) || d.required)}
      fxRates={fxRates}
      fxConfirmation={fxConfirmation}
      strategies={strategies}
      models={models}
      modelPin={modelPin}
      clientBrief={presentedClientBrief(client)}
      riskAssessment={presentedRiskAssessment(client)}
      accountWording={ACCOUNT_WORDING}
      deliveryLayout={DELIVERY_LAYOUT}
      holdingCurrencyLabels={HOLDING_CURRENCY_LABELS}
      recordLayout={RECORD_LAYOUT}
      clientSections={CLIENT_SECTIONS}
      clientWording={CLIENT_WORDING}
      clientProposal={CLIENT_PROPOSAL}
      requiredDiscovery={requiredDiscovery}
      allocationTargets={allocationTargets}
      withdrawalReserve={withdrawalReserve}
      draftScopeAccountIds={draftScopeAccountIds}
      classifications={classifications}
      now={now.toISOString()}
      variant={variant}
      layout={layout}
    />
  );
}
