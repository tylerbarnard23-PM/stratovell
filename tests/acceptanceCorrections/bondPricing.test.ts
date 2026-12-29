import { describe, expect, it } from "vitest";
import type { Holding } from "@/domain/types";
import { valueFlags } from "@/engines/valueReview";
import { enteredMarketValue } from "@/engines/quantityPrice";

// ACCEPTANCE_CORRECTIONS.md finding 5, bonds priced per 100 of face value: the Holdings review accepts quantity × price
// ÷ 100 only for an instrument that is quoted that way (the rule the data-quality check already uses), and a manually
// entered fixed-income holding isn't valued from quantity × price until the advisor says how its price is quoted.
// Fictional data only.

const base = (over: Partial<Holding>): Holding =>
  ({
    id: "h_fict",
    accountId: "acc_fict",
    assetName: "Fictional holding",
    assetClass: "equity",
    country: "US",
    currency: "USD",
    nativeMarketValue: 15_000,
    valuationDate: "2026-12-01",
    valuationSource: { kind: "statement", asOf: "2026-12-01", confidence: "high" },
    quoteType: "statement",
    priceFreshness: "fresh",
    advisorVerification: "unverified",
    dataQuality: [],
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    ...over,
  }) as Holding;
const mismatch = (h: Holding) => valueFlags(h).some((f) => f.label === "Qty × price ≠ value");

describe("finding 5: quantity × price for bonds quoted per 100", () => {
  it("flags a share whose quantity × price matches its value only after dividing by 100", () => {
    expect(mismatch(base({ identifier: { type: "ticker", value: "FICT" }, quantity: 100, price: 15_000, nativeMarketValue: 15_000 }))).toBe(true);
    expect(mismatch(base({ assetClass: "fixed_income", assetType: "etf", identifier: { type: "ticker", value: "FBND" }, quantity: 1_000, price: 1_500, nativeMarketValue: 15_000 }))).toBe(true);
  });

  it("accepts a bond identified by CUSIP at 250,000 face and 100.42", () => {
    expect(mismatch(base({ assetClass: "fixed_income", identifier: { type: "cusip", value: "000000AA0" }, quantity: 250_000, price: 100.42, nativeMarketValue: 251_050 }))).toBe(false);
    expect(mismatch(base({ identifier: { type: "ticker", value: "FICT" }, quantity: 100, price: 150, nativeMarketValue: 15_000 }))).toBe(false);
  });

  it("asks how a manually entered fixed-income price is quoted before valuing it from quantity × price", () => {
    expect(enteredMarketValue({ quantity: 250_000, price: 100.42, assetClass: "fixed_income" })).toEqual({ error: "price_basis_required" });
    expect(enteredMarketValue({ quantity: 250_000, price: 100.42, assetClass: "fixed_income", priceBasis: "per_100" })).toEqual({ value: 251_050 });
    expect(enteredMarketValue({ quantity: 1_000, price: 15, assetClass: "fixed_income", priceBasis: "per_unit" })).toEqual({ value: 15_000 });
    expect(enteredMarketValue({ quantity: 250_000, price: 100.42, marketValue: 251_050, assetClass: "fixed_income" })).toEqual({ value: 251_050 });
    expect(enteredMarketValue({ quantity: 100, price: 150, assetClass: "equity" })).toEqual({ value: 15_000 });
    expect(enteredMarketValue({ assetClass: "real_estate" })).toEqual({ value: 0 });
  });
});
