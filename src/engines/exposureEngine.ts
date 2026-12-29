// PR 4 (spec 7.3): one deterministic exposure path. A pure reading of the shared desk evaluator's result: it never
// values, converts or applies anything itself, so its totals are the desk's to the cent. Missing is never zero,
// direct and through-fund concentration are never summed, and a Claude suggestion is listed, never counted.
import { ASSET_CLASS_LABELS } from "@/domain/assetTaxonomy";
import type { FundExposure, IndustryClassification, SecurityClassification } from "@/domain/classification";
import type { AssetType, CurrencyCode, Holding, Recommendation } from "@/domain/types";
import type { DeskPosition, DeskResult } from "./allocationDesk";
import { canHaveFundExposure, canHaveIndustry, classificationKey, normalClassificationKey as normalKey, sicIndustry } from "./securityClassification";

export type ExposureDimension = "asset_class" | "industry" | "geography" | "currency";
export const EXPOSURE_DIMENSIONS: ExposureDimension[] = ["asset_class", "industry", "geography", "currency"];
/** Where an amount's bucket comes from. "recorded" is the holding's own record, the basis the desk uses. */
export type ExposureBasis = "verified" | "advisor_entered" | "recorded" | "not_available";
/** Each basis in words, as the Exposure section and the advisor record name it. */
export const EXPOSURE_BASIS_LABEL: Record<ExposureBasis, string> = {
  verified: "Verified source",
  advisor_entered: "Advisor-entered",
  recorded: "As recorded on the holding",
  not_available: "Not available",
};
/** "fund_level": a fund taken whole; "look_through": a fund spread by its sourced weights. */
export type ExposureVia = "direct" | "fund_level" | "look_through";
export type IndustryLevel = "division" | "major_group" | "industry";

export interface ExposurePart {
  basis: ExposureBasis;
  via: ExposureVia;
  current: number;
  proposed: number;
}
export interface ExposureBucket {
  id: string;
  label: string;
  /** "not_applicable": the dimension doesn't describe these holdings (cash has no issuer; a bond has no industry). */
  kind: "known" | "not_available" | "not_applicable";
  current: number;
  proposed: number;
  currentPct: number | null;
  proposedPct: number | null;
  deltaPts: number | null;
  parts: ExposurePart[];
}
/** A position whose field no source states: the classification review can fix it. */
export interface ExposureGap {
  positionId: string;
  key: string;
  name: string;
  current: number;
  proposed: number;
  reason: string;
}
/** A Claude suggestion, unverified: shown apart and never counted until the advisor accepts it. */
export interface ExposureSuggestion {
  positionId: string;
  key: string;
  name: string;
  label: string;
  current: number;
  proposed: number;
}
export interface DimensionExposure {
  dimension: ExposureDimension;
  buckets: ExposureBucket[];
  /** The share of the applicable value with a known bucket; null when nothing is applicable. */
  /** `untyped` (industry only): the base includes holdings with no recorded security type, any of which may be a single company. */
  coverage: { of: "portfolio" | "single_company"; current: number | null; proposed: number | null; untyped?: boolean };
  gaps: ExposureGap[];
  suggestions: ExposureSuggestion[];
}
interface Side {
  current: number;
  proposed: number;
  currentPct: number | null;
  proposedPct: number | null;
}
/** Direct and through-fund parts of one security, side by side: never added together here. */
export interface ConcentrationRow {
  key: string;
  name: string;
  direct: Side;
  throughFunds: Side & {
    via: { fund: string; asOf: string; pct: number }[];
    /**
     * Held funds, per side, that could hold this security but don't report it: no usable holdings list, or a list of
     * the largest holdings only that doesn't name it. Non-empty means the through-fund figure is a floor, not a total.
     */
    unreported: { current: string[]; proposed: string[] };
  };
}
/** How far through-fund figures see into each held fund. */
export interface LookThrough {
  fund: string;
  /** largest_only: a list of the fund's largest holdings (never the whole fund); not_available: no usable list. */
  holdings: "largest_only" | "not_available";
}
export interface ExposureResult {
  reportingCurrency: CurrencyCode;
  totals: { current: number; proposed: number };
  dimensions: Record<ExposureDimension, DimensionExposure>;
  concentration: ConcentrationRow[];
  /** Every held fund (either side), in desk order, and how far it is looked through. */
  lookThrough: LookThrough[];
  /** In-scope holdings with no usable value: in no bucket and no weight (never zero). */
  unvalued: { id: string; name: string }[];
  /** The sources behind the classifications used, oldest first. */
  sources: { label: string; asOf: string | null }[];
}

const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : null);
const NOT_AVAILABLE = "Not available";

type Valued = DeskPosition & { current: number; proposed: number };
interface Line {
  position: Valued;
  key: string;
  type: AssetType | undefined;
  currency: CurrencyCode | undefined;
  record: SecurityClassification | undefined;
}

/** A field's basis on a record: corrected by the advisor, else the record's status; null when no source states it. */
function fieldBasis(c: SecurityClassification | undefined, field: "industry" | "issuerCountry"): ExposureBasis | null {
  if (!c || c[field] === undefined) return null;
  if (c.corrections.some((k) => k.field === field)) return "advisor_entered";
  if (c.provenance.status === "verified") return "verified";
  if (c.provenance.status === "advisor_entered") return "advisor_entered";
  return null;
}
const recordBasis = (c: SecurityClassification): ExposureBasis | null =>
  c.provenance.status === "verified" ? "verified" : c.provenance.status === "advisor_entered" ? "advisor_entered" : null;

function industryBucket(i: IndustryClassification, level: IndustryLevel): { id: string; label: string } {
  if (i.scheme === "advisor_category") return { id: `category:${i.label}`, label: `${i.label} (advisor category)` };
  if (i.scheme === "licensed_vendor") return { id: `licensed:${i.label}`, label: `${i.label} (licensed provider)` };
  if (level === "division" && i.division) return { id: `sic-division:${i.division}`, label: i.division };
  if (level === "major_group" && i.majorGroup) return { id: `sic-major:${i.majorGroup}`, label: `SIC major group ${i.majorGroup}` };
  return { id: `sic:${i.code ?? i.label}`, label: `SIC ${i.code ? `${i.code} ` : ""}${i.label}` };
}

const isCash = (l: Line) => l.position.assetClass === "cash" || l.type === "cash" || l.type === "currency";
const isFund = (l: Line) => !!l.type && canHaveFundExposure(l.type);
const fundOf = (l: Line): FundExposure | undefined => (isFund(l) ? l.record?.fund : undefined);

class Buckets {
  private map = new Map<string, { label: string; kind: ExposureBucket["kind"]; parts: Map<string, ExposurePart> }>();
  add(id: string, label: string, kind: ExposureBucket["kind"], basis: ExposureBasis, via: ExposureVia, current: number, proposed: number) {
    const b = this.map.get(id) ?? (this.map.set(id, { label, kind, parts: new Map() }), this.map.get(id)!);
    const k = `${basis}|${via}`;
    const p = b.parts.get(k) ?? (b.parts.set(k, { basis, via, current: 0, proposed: 0 }), b.parts.get(k)!);
    p.current += current;
    p.proposed += proposed;
  }
  notAvailable(via: ExposureVia, current: number, proposed: number) {
    this.add("na", NOT_AVAILABLE, "not_available", "not_available", via, current, proposed);
  }
  done(totals: { current: number; proposed: number }): ExposureBucket[] {
    const order = { known: 0, not_applicable: 1, not_available: 2 } as const;
    return [...this.map]
      .map(([id, b]) => {
        const parts = [...b.parts.values()];
        const current = parts.reduce((a, p) => a + p.current, 0);
        const proposed = parts.reduce((a, p) => a + p.proposed, 0);
        const currentPct = pct(current, totals.current);
        const proposedPct = pct(proposed, totals.proposed);
        return {
          id,
          label: b.label,
          kind: b.kind,
          current,
          proposed,
          currentPct,
          proposedPct,
          deltaPts: currentPct == null || proposedPct == null ? null : proposedPct - currentPct,
          parts,
        };
      })
      .sort((a, b) => order[a.kind] - order[b.kind] || b.current - a.current || b.proposed - a.proposed || a.label.localeCompare(b.label));
  }
  known(): { current: number; proposed: number } {
    let current = 0;
    let proposed = 0;
    for (const b of this.map.values()) {
      if (b.kind !== "known") continue;
      for (const p of b.parts.values()) {
        current += p.current;
        proposed += p.proposed;
      }
    }
    return { current, proposed };
  }
  sum(kind: ExposureBucket["kind"]): { current: number; proposed: number } {
    let current = 0;
    let proposed = 0;
    for (const b of this.map.values()) {
      if (b.kind !== kind) continue;
      for (const p of b.parts.values()) {
        current += p.current;
        proposed += p.proposed;
      }
    }
    return { current, proposed };
  }
}

const gap = (l: Line, reason: string): ExposureGap => ({ positionId: l.position.id, key: l.key, name: l.position.name, current: l.position.current, proposed: l.position.proposed, reason });

/** Spreads a fund by its weights in one dimension; the uncovered rest is Not available. */
function spread(b: Buckets, l: Line, f: FundExposure, dimension: "country" | "currency", basis: ExposureBasis) {
  const { current, proposed } = l.position;
  let covered = 0;
  for (const w of f.weights.filter((x) => x.dimension === dimension)) {
    covered += w.pct;
    b.add(`${dimension}:${w.bucket}`, w.bucket, "known", basis, "look_through", (current * w.pct) / 100, (proposed * w.pct) / 100);
  }
  const rest = 100 - covered;
  if (rest > 0) b.notAvailable("look_through", (current * rest) / 100, (proposed * rest) / 100);
}

function assetClassDimension(lines: Line[], totals: ExposureResult["totals"]): DimensionExposure {
  const b = new Buckets();
  for (const l of lines) {
    const c = l.position.assetClass;
    b.add(`class:${c}`, ASSET_CLASS_LABELS[c] ?? c, "known", "recorded", isFund(l) ? "fund_level" : "direct", l.position.current, l.position.proposed);
  }
  const known = b.known();
  return { dimension: "asset_class", buckets: b.done(totals), coverage: { of: "portfolio", current: pct(known.current, totals.current), proposed: pct(known.proposed, totals.proposed) }, gaps: [], suggestions: [] };
}

function industryDimension(lines: Line[], totals: ExposureResult["totals"], level: IndustryLevel): DimensionExposure {
  const b = new Buckets();
  const gaps: ExposureGap[] = [];
  const suggestions: ExposureSuggestion[] = [];
  let single = { current: 0, proposed: 0 };
  let untyped = false;
  for (const l of lines) {
    const { current, proposed } = l.position;
    if (!l.type) {
      // A holding with no recorded type may be a single company, so it counts in the coverage it lacks (PR 8).
      single = { current: single.current + current, proposed: single.proposed + proposed };
      if (current || proposed) untyped = true;
      b.notAvailable("direct", current, proposed);
      gaps.push(gap(l, "Security type not recorded"));
      continue;
    }
    if (isFund(l)) {
      b.add("fund", "Funds: industry not available", "not_available", "not_available", "fund_level", current, proposed);
      continue;
    }
    if (!canHaveIndustry(l.type)) {
      b.add("not-company", "Not a single company", "not_applicable", "recorded", "direct", current, proposed);
      continue;
    }
    single = { current: single.current + current, proposed: single.proposed + proposed };
    const basis = fieldBasis(l.record, "industry");
    if (basis && l.record?.industry) {
      const { id, label } = industryBucket(l.record.industry, level);
      b.add(id, label, "known", basis, "direct", current, proposed);
      continue;
    }
    b.notAvailable("direct", current, proposed);
    gaps.push(gap(l, "No industry recorded"));
    const s = l.record?.suggestion?.fields.industry;
    if (s) suggestions.push({ positionId: l.position.id, key: l.key, name: l.position.name, label: industryBucket(s, level).label, current, proposed });
  }
  const known = b.known();
  return {
    dimension: "industry",
    buckets: b.done(totals),
    coverage: { of: "single_company", current: pct(known.current, single.current), proposed: pct(known.proposed, single.proposed), untyped },
    gaps,
    suggestions,
  };
}

function geographyDimension(lines: Line[], totals: ExposureResult["totals"]): DimensionExposure {
  const b = new Buckets();
  const gaps: ExposureGap[] = [];
  const suggestions: ExposureSuggestion[] = [];
  for (const l of lines) {
    const { current, proposed } = l.position;
    if (isCash(l)) {
      b.add("cash", "Cash (no issuer)", "not_applicable", "recorded", "direct", current, proposed);
      continue;
    }
    if (isFund(l)) {
      const f = fundOf(l);
      const basis = l.record ? recordBasis(l.record) : null;
      if (f && basis && f.weights.some((w) => w.dimension === "country")) spread(b, l, f, "country", basis);
      else {
        b.notAvailable("fund_level", current, proposed);
        gaps.push(gap(l, "No fund country data recorded"));
      }
      continue;
    }
    // R2: only an issuer country a source states. `holding.country` is the household's, set at import.
    const basis = fieldBasis(l.record, "issuerCountry");
    if (basis && l.record?.issuerCountry) {
      b.add(`country:${l.record.issuerCountry}`, l.record.issuerCountry, "known", basis, "direct", current, proposed);
      continue;
    }
    b.notAvailable("direct", current, proposed);
    gaps.push(gap(l, "No issuer country recorded"));
    const s = l.record?.suggestion?.fields.issuerCountry;
    if (s) suggestions.push({ positionId: l.position.id, key: l.key, name: l.position.name, label: s, current, proposed });
  }
  const known = b.known();
  const na = b.sum("not_applicable");
  return {
    dimension: "geography",
    buckets: b.done(totals),
    coverage: { of: "portfolio", current: pct(known.current, totals.current - na.current), proposed: pct(known.proposed, totals.proposed - na.proposed) },
    gaps,
    suggestions,
  };
}

function currencyDimension(lines: Line[], totals: ExposureResult["totals"]): DimensionExposure {
  const b = new Buckets();
  const gaps: ExposureGap[] = [];
  for (const l of lines) {
    const { current, proposed } = l.position;
    const f = fundOf(l);
    const basis = l.record ? recordBasis(l.record) : null;
    if (f && basis && f.weights.some((w) => w.dimension === "currency")) {
      spread(b, l, f, "currency", basis);
      continue;
    }
    if (!l.currency) {
      b.notAvailable("direct", current, proposed);
      gaps.push(gap(l, "No currency recorded"));
      continue;
    }
    // A fund without currency weights: its denomination only.
    b.add(`currency:${l.currency}`, l.currency, "known", "recorded", isFund(l) ? "fund_level" : "direct", current, proposed);
  }
  const known = b.known();
  return { dimension: "currency", buckets: b.done(totals), coverage: { of: "portfolio", current: pct(known.current, totals.current), proposed: pct(known.proposed, totals.proposed) }, gaps, suggestions: [] };
}

/** What a registered fund can hold. A home, a private business, a policy or cash in hand never sits inside one. */
const FUND_HOLDABLE = new Set<AssetType>(["stock", "etf", "mutual_fund", "bond", "treasury", "municipal_bond", "corporate_bond", "sovereign_bond", "cd", "reit", "option", "future", "structured_note"]);

/** A fund's look-through list when its record is usable; undefined when the fund can't be looked through. */
const listOf = (l: Line) => {
  const f = fundOf(l);
  return f?.topHoldings?.length && l.record && recordBasis(l.record) ? { asOf: f.asOf, holdings: f.topHoldings } : undefined;
};

function lookThroughOf(lines: Line[]): LookThrough[] {
  return lines.filter((l) => isFund(l) && (l.position.current > 0 || l.position.proposed > 0)).map((l) => ({ fund: l.position.name, holdings: listOf(l) ? "largest_only" : "not_available" }));
}

function concentrationOf(lines: Line[], totals: ExposureResult["totals"]): ConcentrationRow[] {
  const rows = new Map<string, { name: string; type?: AssetType; direct: { current: number; proposed: number }; through: { current: number; proposed: number; via: ConcentrationRow["throughFunds"]["via"] } }>();
  const row = (key: string, name: string) =>
    rows.get(key) ?? (rows.set(key, { name, direct: { current: 0, proposed: 0 }, through: { current: 0, proposed: 0, via: [] } }), rows.get(key)!);
  for (const l of lines) {
    if (isCash(l) || l.position.synthetic) continue;
    const r = row(normalKey(l.key), l.position.name);
    r.type ??= l.type;
    r.direct.current += l.position.current;
    r.direct.proposed += l.position.proposed;
  }
  const funds = lines.filter(isFund);
  const named = new Map<Line, Set<string>>();
  for (const l of funds) {
    const list = listOf(l);
    if (!list) continue;
    named.set(l, new Set(list.holdings.map((t) => normalKey(t.key))));
    for (const t of list.holdings) {
      const r = row(normalKey(t.key), t.name);
      r.through.current += (l.position.current * t.pct) / 100;
      r.through.proposed += (l.position.proposed * t.pct) / 100;
      r.through.via.push({ fund: l.position.name, asOf: list.asOf, pct: t.pct });
    }
  }
  // A fund that doesn't name a security (or names nothing) leaves its exposure unknown, never zero.
  // A security known only from a fund's list has no type here: another fund could hold it too.
  const unreported = (key: string, type: AssetType | undefined, side: "current" | "proposed") =>
    type && !FUND_HOLDABLE.has(type) ? [] : funds.filter((l) => l.position[side] > 0 && normalKey(l.key) !== key && !named.get(l)?.has(key)).map((l) => l.position.name);
  const side = (s: { current: number; proposed: number }): Side => ({ current: s.current, proposed: s.proposed, currentPct: pct(s.current, totals.current), proposedPct: pct(s.proposed, totals.proposed) });
  return [...rows]
    .map(([key, r]) => ({
      key,
      name: r.name,
      direct: side(r.direct),
      throughFunds: { ...side(r.through), via: r.through.via, unreported: { current: unreported(key, r.type, "current"), proposed: unreported(key, r.type, "proposed") } },
    }))
    .sort((a, b) => Math.max(b.direct.current, b.throughFunds.current) - Math.max(a.direct.current, a.throughFunds.current) || a.key.localeCompare(b.key));
}

function sourcesOf(lines: Line[]): ExposureResult["sources"] {
  const seen = new Map<string, { label: string; asOf: string | null }>();
  for (const l of lines) {
    const c = l.record;
    if (!c || !recordBasis(c)) continue;
    const s =
      c.fund && isFund(l)
        ? { label: c.fund.source, asOf: c.fund.asOf }
        : c.provenance.source === "advisor"
          ? { label: "Advisor-entered", asOf: c.provenance.reviewedAt ?? null }
          : { label: c.provenance.sourceDetail ?? c.provenance.source, asOf: c.provenance.effectiveDate ?? c.provenance.retrievedAt ?? null };
    seen.set(`${s.label}|${s.asOf}`, s);
  }
  return [...seen.values()].sort((a, b) => (a.asOf ?? "9999").localeCompare(b.asOf ?? "9999") || a.label.localeCompare(b.label));
}

/**
 * Codex review of 7a98738 (P2): a reviewed candidate's classification as the record of its proposed-only position (keyed
 * by the destination's id, which is the position's). The advisor confirmed it, so it reads as their entry, or as
 * verified when SEC EDGAR was its source. An unreviewed candidate has none: Claude's suggested class never counts.
 */
function candidateRecords(recommendations: readonly Pick<Recommendation, "destination">[]): Map<string, SecurityClassification> {
  const out = new Map<string, SecurityClassification>();
  for (const r of recommendations) {
    const d = r.destination;
    const review = d?.candidate?.review;
    const c = review?.classification;
    if (!d || !review || !c) continue;
    const stated = c.industry ?? (c.advisorCategory?.trim() ? { scheme: "advisor_category" as const, label: c.advisorCategory.trim() } : undefined);
    const industry = stated?.scheme === "sec_sic" && stated.code ? (sicIndustry(stated.code, stated.label) ?? stated) : stated;
    out.set(d.id, {
      key: classificationKey({ id: d.id }),
      securityType: c.securityType,
      assetClass: c.assetClass,
      ...(industry ? { industry } : {}),
      provenance:
        c.source === "sec_edgar"
          ? { status: "verified", source: "sec_edgar", sourceDetail: "SEC EDGAR", reviewedBy: "advisor", reviewedAt: review.reviewedAt }
          : { status: "advisor_entered", source: "advisor", reviewedBy: "advisor", reviewedAt: review.reviewedAt },
      corrections: [],
    });
  }
  return out;
}

/**
 * Exposure for the desk's scope, current versus proposed. `desk` is the shared evaluator's result for the same inputs
 * the page shows; `holdings` are the workspace's current holdings (for identifiers, types and denominations).
 */
export function evaluateExposure(input: {
  desk: DeskResult;
  holdings: Holding[];
  classifications: SecurityClassification[];
  industryLevel?: IndustryLevel;
  /** The records behind the desk, for a reviewed candidate's classification (a proposed-only position has no holding). */
  recommendations?: readonly Pick<Recommendation, "destination">[];
}): ExposureResult {
  const { desk } = input;
  const holdings = new Map(input.holdings.map((h) => [h.id, h] as const));
  const records = new Map(input.classifications.map((c) => [normalKey(c.key), c] as const));
  const candidates = candidateRecords(input.recommendations ?? []);
  const unvaluedIds = new Set(desk.unvalued.map((u) => u.id));
  const lines: Line[] = [];
  for (const p of desk.positions) {
    if (unvaluedIds.has(p.id) || p.current == null || p.proposed == null) continue;
    const h = holdings.get(p.id);
    const key = classificationKey(h ?? { id: p.id });
    const record = records.get(normalKey(key)) ?? (h ? undefined : candidates.get(p.id));
    lines.push({
      position: p as Valued,
      key,
      type: record?.securityType ?? h?.assetType ?? (p.assetClass === "cash" ? "cash" : undefined),
      currency: h?.currency ?? p.proposedNative?.currency,
      record,
    });
  }
  const totals = { ...desk.totals };
  return {
    reportingCurrency: desk.reportingCurrency,
    totals,
    dimensions: {
      asset_class: assetClassDimension(lines, totals),
      industry: industryDimension(lines, totals, input.industryLevel ?? "division"),
      geography: geographyDimension(lines, totals),
      currency: currencyDimension(lines, totals),
    },
    concentration: concentrationOf(lines, totals),
    lookThrough: lookThroughOf(lines),
    unvalued: desk.unvalued.map((u) => ({ id: u.id, name: u.name })),
    sources: sourcesOf(lines),
  };
}

// ---------------------------------------------------------------------------
// ACCEPTANCE_CORRECTIONS.md finding 2: the proposal's concentration, in one place
// ---------------------------------------------------------------------------

/** One holding line (one position in one account), as a share of the investment scope. */
export interface HoldingShare {
  id: string;
  name: string;
  accountName: string;
  value: number;
  pct: number | null;
}

/** The combined exposure to one security, or to one recorded issuer, across the holdings that carry it. */
export interface ExposureShare {
  key: string;
  name: string;
  value: number;
  pct: number | null;
  /** Holding lines with a value on this side. */
  lines: number;
  /** "issuer": grouped by a recorded issuer (its CIK, else its published name); "security": the same security only. */
  basis: "issuer" | "security";
}

export interface ConcentrationSummary {
  reportingCurrency: CurrencyCode;
  /** The largest single holding before and after the whole proposal; never cash. */
  holding: { before: HoldingShare | null; after: HoldingShare | null; changed: boolean; formerAfterPct: number | null };
  /** The largest combined exposure to one security or issuer, before and after; never a fund's own family, never cash. */
  exposure: { before: ExposureShare | null; after: ExposureShare | null; changed: boolean; formerAfterPct: number | null };
  /**
   * Codex review of 6b97924: in-scope investments with no value. While any is listed the scope's total is unknown, so
   * the sentences state no share and no largest holding.
   */
  unvalued: { id: string; name: string }[];
}

/**
 * The proposal's concentration from the shared evaluator's desk: every action in the view counted together, whether
 * it stands alone or belongs to a linked group. A single holding is one line; the combined exposure adds the lines of
 * one security (and, where a record names the issuer of a single-issuer security, that issuer's other securities).
 * Through-fund holdings are never added in. Cash, synthetic lines and unvalued positions are left out.
 *
 * A new investment the proposal buys is a proposed-only line with no holding behind it. With the actions the desk
 * evaluated, its identity comes from its destination: the candidate's identifier (the advisor's confirmed one first)
 * and the advisor's reviewed security type. The same new security bought in two accounts is then one security, and a
 * new purchase of a security already held adds to it. Claude's suggested class never counts. Codex review of e1b96e7.
 */
export function concentrationSummary(input: {
  desk: DeskResult;
  holdings: Holding[];
  classifications: readonly SecurityClassification[];
  /** The actions the desk evaluated, for the identity of the new investments they buy. */
  recommendations?: readonly Recommendation[];
}): ConcentrationSummary {
  const { desk } = input;
  const holdings = new Map<string, Pick<Holding, "id" | "identifier" | "assetType" | "isLiability">>(input.holdings.map((h) => [h.id, h] as const));
  for (const r of input.recommendations ?? []) {
    const d = r.destination;
    if (!d || holdings.has(d.id)) continue;
    const identifier = d.candidate?.review?.identifier ?? d.candidate?.identifier;
    holdings.set(d.id, { id: d.id, identifier: identifier ? { type: identifier.type, value: identifier.value } : undefined, assetType: d.candidate?.review?.classification.securityType, isLiability: false });
  }
  const records = new Map(input.classifications.map((c) => [normalKey(c.key), c] as const));
  const unvalued = new Set(desk.unvalued.map((u) => u.id));
  type L = { p: DeskPosition; current: number; proposed: number; group: string; groupName: string; basis: "issuer" | "security" };
  const lines: L[] = [];
  for (const p of desk.positions) {
    if (unvalued.has(p.id) || p.current == null || p.proposed == null || p.synthetic || p.assetClass === "cash") continue;
    const h = holdings.get(p.id);
    if (h?.isLiability || p.assetClass === "liability") continue;
    const key = normalKey(classificationKey(h ?? { id: p.id }));
    const record = records.get(key);
    const type = record?.securityType ?? h?.assetType;
    if (type === "cash" || type === "currency") continue;
    const single = !!type && !canHaveFundExposure(type);
    const issuer = single ? record?.identifiers?.cik?.trim() || record?.issuerName?.trim().toUpperCase() : undefined;
    lines.push({
      p,
      current: p.current,
      proposed: p.proposed,
      group: issuer ? `issuer:${issuer}` : key,
      groupName: issuer ? record?.issuerName?.trim() || p.name : p.name,
      basis: issuer ? "issuer" : "security",
    });
  }
  const share = (v: number, side: "current" | "proposed") => pct(v, desk.totals[side]);
  const holdingOn = (side: "current" | "proposed"): HoldingShare | null => {
    const top = lines.filter((l) => l[side] > 0.005).sort((a, b) => b[side] - a[side] || a.p.id.localeCompare(b.p.id))[0];
    return top ? { id: top.p.id, name: top.p.name, accountName: top.p.accountName, value: top[side], pct: share(top[side], side) } : null;
  };
  const exposureOn = (side: "current" | "proposed"): (ExposureShare & { group: string }) | null => {
    const groups = new Map<string, { name: string; value: number; lines: number; basis: "issuer" | "security"; top: number }>();
    for (const l of lines) {
      if (l[side] <= 0.005) continue;
      const g = groups.get(l.group) ?? { name: l.groupName, value: 0, lines: 0, basis: l.basis, top: 0 };
      g.value += l[side];
      g.lines += 1;
      // A security's own name is its largest line's.
      if (l.basis === "security" && l[side] > g.top) {
        g.name = l.p.name;
        g.top = l[side];
      }
      groups.set(l.group, g);
    }
    const [group, g] = [...groups].sort((a, b) => b[1].value - a[1].value || a[0].localeCompare(b[0]))[0] ?? [];
    return g && group ? { group, key: group, name: g.name, value: g.value, pct: share(g.value, side), lines: g.lines, basis: g.basis } : null;
  };
  const hb = holdingOn("current");
  const ha = holdingOn("proposed");
  const eb = exposureOn("current");
  const ea = exposureOn("proposed");
  const formerHolding = hb ? lines.find((l) => l.p.id === hb.id) : undefined;
  const formerExposure = eb ? lines.filter((l) => l.group === eb.group).reduce((s, l) => s + Math.max(0, l.proposed), 0) : null;
  const strip = (e: typeof eb): ExposureShare | null => (e ? { key: e.key, name: e.name, value: e.value, pct: e.pct, lines: e.lines, basis: e.basis } : null);
  return {
    reportingCurrency: desk.reportingCurrency,
    unvalued: desk.unvalued.map((u) => ({ id: u.id, name: u.name })),
    holding: { before: hb, after: ha, changed: (hb?.id ?? null) !== (ha?.id ?? null), formerAfterPct: formerHolding ? share(Math.max(0, formerHolding.proposed), "proposed") : null },
    exposure: { before: strip(eb), after: strip(ea), changed: (eb?.group ?? null) !== (ea?.group ?? null), formerAfterPct: formerExposure == null ? null : share(formerExposure, "proposed") },
  };
}

const pctText = (n: number | null) => (n == null ? "not available" : `${n.toFixed(1)}%`);

/**
 * The concentration in words, for the advisor's review, the client proposal and the meeting view alike. The largest
 * single holding first; the combined exposure only where it adds several holdings or a recorded issuer's securities.
 */
export function concentrationSentences(s: ConcentrationSummary, opts: { grammar?: "v1" | "v2" } = {}): string[] {
  // Codex review of 6b97924: a share of a partly valued scope is not its share of the scope; withhold it.
  if (s.unvalued?.length) {
    const names = s.unvalued.map((u) => u.name);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return [`Not available until every investment in the scope has a value: ${list} ${names.length === 1 ? "has" : "have"} none in ${s.reportingCurrency} yet, so the scope's total, its largest holding and their shares aren't known.`];
  }
  const out: string[] = [];
  const { before: hb, after: ha } = s.holding;
  if (hb && !s.holding.changed) out.push(`The largest single holding, ${hb.name}, is ${pctText(hb.pct)} of the investment scope now and ${pctText(ha?.pct ?? null)} after the proposed changes.`);
  else if (hb && ha)
    out.push(`The largest single holding is ${hb.name} at ${pctText(hb.pct)} of the investment scope now. After the proposed changes it is ${pctText(s.holding.formerAfterPct)}, and ${ha.name} (${ha.accountName}) becomes the largest single holding at ${pctText(ha.pct)}.`);
  else if (hb) out.push(`The largest single holding, ${hb.name}, is ${pctText(hb.pct)} of the investment scope now; after the proposed changes no investment other than cash remains.`);
  else if (ha) out.push(`After the proposed changes the largest single holding is ${ha.name} at ${pctText(ha.pct)} of the investment scope.`);
  const { before: eb, after: ea } = s.exposure;
  const combined = (e: ExposureShare | null) => !!e && (e.lines > 1 || e.basis === "issuer");
  // COMPACT_CLIENT_PROPOSAL.md (executive-v4): a single holding is never called a combined figure or "held in 1
  // holdings"; it is already stated in the largest-holding sentence. The default keeps the wording earlier versions print.
  if (opts.grammar === "v2") {
    out.push(...combinedExposureV2(s.exposure, combined));
    return out;
  }
  if (combined(eb) || combined(ea)) {
    const what = (e: ExposureShare) => (e.basis === "issuer" ? `Securities of ${e.name}, held in ${e.lines} holding${e.lines === 1 ? "" : "s"},` : `${e.name}, held in ${e.lines} holdings,`);
    if (eb && !s.exposure.changed) out.push(`${what(eb)} together come to ${pctText(eb.pct)} of the investment scope now and ${pctText(ea?.pct ?? null)} after the proposed changes. This combined figure is not a single holding.`);
    else if (eb && ea) out.push(`${what(eb)} together come to ${pctText(eb.pct)} of the investment scope now and ${pctText(s.exposure.formerAfterPct)} after the proposed changes, when ${ea.name} is the largest combined exposure at ${pctText(ea.pct)}. These combined figures are not single holdings.`);
    else if (ea) out.push(`After the proposed changes ${ea.name} is the largest combined exposure, at ${pctText(ea.pct)} of the investment scope across ${ea.lines} holding${ea.lines === 1 ? "" : "s"}.`);
  }
  return out;
}

function combinedExposureV2(x: ConcentrationSummary["exposure"], combined: (e: ExposureShare | null) => boolean): string[] {
  const { before: eb, after: ea } = x;
  const holdingsText = (n: number) => `${n} holding${n === 1 ? "" : "s"}`;
  // A figure over several holdings is not a single holding; one issuer's securities in one holding is.
  const several = (e: ExposureShare | null) => !!e && e.lines > 1;
  const subject = (e: ExposureShare) => (e.basis === "issuer" ? `Securities of ${e.name}, held in ${holdingsText(e.lines)},` : `${e.name}, held in ${holdingsText(e.lines)},`);
  const verb = (e: ExposureShare) => (e.lines > 1 ? "together come to" : "come to");
  const caveat = (n: number) => (n === 0 ? "" : n === 1 ? " This combined figure is not a single holding." : " These combined figures are not single holdings.");
  const largestAfter = (e: ExposureShare) =>
    `After the proposed changes the largest combined exposure is ${e.basis === "issuer" ? `securities of ${e.name}` : e.name}, at ${pctText(e.pct)} of the investment scope across ${holdingsText(e.lines)}.${caveat(several(e) ? 1 : 0)}`;
  if (eb && combined(eb)) {
    if (!x.changed) return [`${subject(eb)} ${verb(eb)} ${pctText(eb.pct)} of the investment scope now and ${pctText(ea?.pct ?? null)} after the proposed changes.${caveat(several(eb) ? 1 : 0)}`];
    if (ea) {
      const after = combined(ea) ? `${ea.basis === "issuer" ? `securities of ${ea.name}` : ea.name} is the largest combined exposure` : `${ea.name} is the largest exposure`;
      return [`${subject(eb)} ${verb(eb)} ${pctText(eb.pct)} of the investment scope now and ${pctText(x.formerAfterPct)} after the proposed changes, when ${after} at ${pctText(ea.pct)}.${caveat([eb, ea].filter((e) => combined(e) && several(e)).length)}`];
    }
    return [];
  }
  return ea && combined(ea) ? [largestAfter(ea)] : [];
}
