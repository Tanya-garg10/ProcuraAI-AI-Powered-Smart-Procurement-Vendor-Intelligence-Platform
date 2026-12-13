import type {
  QuoteBadge,
  Quotation,
  RankedVendorResult,
  ScoringWeights,
  Vendor,
  WhatIfOverride,
} from './types.ts';

export const DEFAULT_WEIGHTS: ScoringWeights = {
  price: 30,
  quality: 25,
  delivery: 20,
  history: 15,
  compliance: 10,
};

export function normalizeWeights(weights: ScoringWeights): ScoringWeights {
  const sum =
    Math.max(0, weights.price) +
    Math.max(0, weights.quality) +
    Math.max(0, weights.delivery) +
    Math.max(0, weights.history) +
    Math.max(0, weights.compliance);
  if (sum <= 0) return { ...DEFAULT_WEIGHTS };
  return {
    price: Number(((Math.max(0, weights.price) / sum) * 100).toFixed(1)),
    quality: Number(((Math.max(0, weights.quality) / sum) * 100).toFixed(1)),
    delivery: Number(((Math.max(0, weights.delivery) / sum) * 100).toFixed(1)),
    history: Number(((Math.max(0, weights.history) / sum) * 100).toFixed(1)),
    compliance: Number(((Math.max(0, weights.compliance) / sum) * 100).toFixed(1)),
  };
}

function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function computeQuotationTotal(
  quantity: number,
  unitPrice: number,
  taxPercent: number,
  additionalCharges: number
): { taxAmount: number; totalValue: number } {
  const subtotal = Math.max(0, quantity) * Math.max(0, unitPrice);
  const taxAmount = Math.round(subtotal * (Math.max(0, taxPercent) / 100));
  const totalValue = Math.round(subtotal + taxAmount + Math.max(0, additionalCharges));
  return { taxAmount, totalValue };
}

/**
 * Deterministic, transparent procurement scoring engine.
 * Evaluates vendors on price competitiveness, quality, delivery reliability,
 * historical order completion/consistency, and compliance/risk.
 * AI explains these outputs; it never invents vendor scores.
 */
export function evaluateQuotations(
  quotations: Quotation[],
  vendors: Vendor[],
  rawWeights: ScoringWeights,
  overrides: Record<string, WhatIfOverride> = {}
): RankedVendorResult[] {
  if (quotations.length === 0) return [];

  const weights = normalizeWeights(rawWeights);
  const vendorMap = new Map<string, Vendor>(vendors.map((v) => [v.id, v]));

  const enriched = quotations.map((quote) => {
    const vendor = vendorMap.get(quote.vendorId);
    const ov = overrides[quote.id] || overrides[quote.vendorId] || {};

    const unitPrice = ov.unitPrice !== undefined ? Math.max(1, ov.unitPrice) : quote.unitPrice;
    const { totalValue } = computeQuotationTotal(
      quote.quantity,
      unitPrice,
      quote.taxPercent,
      quote.additionalCharges
    );
    const deliveryDays =
      ov.deliveryDays !== undefined ? Math.max(1, ov.deliveryDays) : quote.deliveryDays;
    const qualityRating = clamp(
      ov.qualityRating !== undefined ? ov.qualityRating : vendor?.qualityRating ?? 70
    );
    const deliveryReliability = clamp(
      ov.deliveryReliability !== undefined
        ? ov.deliveryReliability
        : vendor?.deliveryReliability ?? 75
    );
    const orderCompletionRate = clamp(vendor?.orderCompletionRate ?? 80);
    const priceConsistency = clamp(vendor?.priceConsistency ?? 78);
    const complianceScore = clamp(vendor?.complianceScore ?? 72);
    const defectRate = vendor?.defectRate ?? 2.5;

    const missingFields = [...quote.missingFields];
    if (!vendor) missingFields.push('Vendor historical profile missing (estimated)');

    return {
      quote,
      vendor,
      unitPrice,
      totalValue,
      deliveryDays,
      qualityRating,
      deliveryReliability,
      orderCompletionRate,
      priceConsistency,
      complianceScore,
      defectRate,
      missingFields,
      dataQuality: vendor?.dataQuality ?? 'Estimated',
    };
  });

  const totals = enriched.map((e) => e.totalValue);
  const minTotal = Math.min(...totals);
  const maxTotal = Math.max(...totals);
  const avgTotal = totals.reduce((a, b) => a + b, 0) / totals.length;
  const priceSpan = maxTotal - minTotal;

  const minDays = Math.min(...enriched.map((e) => e.deliveryDays));
  const maxDays = Math.max(...enriched.map((e) => e.deliveryDays));
  const daySpan = maxDays - minDays;

  const maxQuality = Math.max(...enriched.map((e) => e.qualityRating));

  const scored: RankedVendorResult[] = enriched.map((item) => {
    // Price competitiveness: cheapest = 100; proportional drop relative to min/max spread
    const relativeGapScore =
      priceSpan > 0 ? 100 - ((item.totalValue - minTotal) / priceSpan) * 35 : 92;
    const ratioPenalty = (minTotal / Math.max(1, item.totalValue)) * 100;
    const priceScore = Number(clamp(relativeGapScore * 0.45 + ratioPenalty * 0.55).toFixed(1));

    // Delivery score blends historical delivery reliability (70%) + quote speed (30%)
    const speedScore = daySpan > 0 ? 100 - ((item.deliveryDays - minDays) / daySpan) * 32 : 92;
    const deliveryScore = Number(
      clamp(item.deliveryReliability * 0.7 + speedScore * 0.3).toFixed(1)
    );

    // Quality score accounts for slight defect rate adjustment
    const defectPenalty = Math.max(0, item.defectRate - 1.0) * 1.6;
    const qualityScore = Number(clamp(item.qualityRating - defectPenalty).toFixed(1));

    // Historical performance blends completion rate (65%) + price consistency (35%)
    const historyScore = Number(
      clamp(item.orderCompletionRate * 0.65 + item.priceConsistency * 0.35).toFixed(1)
    );

    // Compliance & risk score
    const complianceScore = Number(clamp(item.complianceScore).toFixed(1));

    const totalScore = Number(
      clamp(
        (priceScore * weights.price +
          qualityScore * weights.quality +
          deliveryScore * weights.delivery +
          historyScore * weights.history +
          complianceScore * weights.compliance) /
          100
      ).toFixed(1)
    );

    const riskLevel: 'Low' | 'Moderate' | 'High' =
      complianceScore >= 84 && item.deliveryReliability >= 86
        ? 'Low'
        : complianceScore >= 70 && item.deliveryReliability >= 72
          ? 'Moderate'
          : 'High';

    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const riskIndicators: string[] = [];

    if (item.totalValue === minTotal) strengths.push('Lowest total landed quotation');
    else if (item.totalValue <= avgTotal) strengths.push('Below-average landed cost');
    else weaknesses.push(`Quoted ${Math.round(((item.totalValue - minTotal) / minTotal) * 100)}% above lowest bid`);

    if (item.qualityRating >= 90) strengths.push(`Strong quality benchmark (${item.qualityRating}/100)`);
    else if (item.qualityRating < 78) weaknesses.push(`Lower quality score (${item.qualityRating}/100)`);

    if (item.deliveryDays === minDays) strengths.push(`Fastest lead time (${item.deliveryDays} days)`);
    if (item.deliveryReliability >= 92) strengths.push(`Reliable on-time track record (${item.deliveryReliability}%)`);
    else if (item.deliveryReliability < 80) {
      weaknesses.push(`Inconsistent delivery history (${item.deliveryReliability}%)`);
      riskIndicators.push('Elevated schedule slippage risk');
    }

    if (item.defectRate > 2.8) riskIndicators.push(`Higher defect rate (${item.defectRate}%)`);
    if (complianceScore < 75) riskIndicators.push('Compliance documentation incomplete or expiring');
    if (item.missingFields.length > 0) riskIndicators.push(`Missing quote fields: ${item.missingFields.join(', ')}`);
    if (item.quote.warrantyMonths >= 24) strengths.push(`Extended ${item.quote.warrantyMonths}-month warranty coverage`);
    else if (item.quote.warrantyMonths < 12) weaknesses.push(`Short warranty period (${item.quote.warrantyMonths} months)`);

    const highlights: QuoteBadge[] = [];
    if (item.totalValue === minTotal) highlights.push('Lowest Quotation');
    if (item.deliveryDays === minDays) highlights.push('Fastest Delivery');
    if (item.qualityRating === maxQuality) highlights.push('Best Quality');

    return {
      vendorId: item.quote.vendorId,
      vendorName: item.quote.vendorName,
      quotationId: item.quote.id,
      category: item.vendor?.category ?? 'General',
      rank: 0,
      totalValue: item.totalValue,
      unitPrice: item.unitPrice,
      deliveryDays: item.deliveryDays,
      warrantyMonths: item.quote.warrantyMonths,
      paymentTerms: item.quote.paymentTerms,
      qualityRating: item.qualityRating,
      deliveryReliability: item.deliveryReliability,
      orderCompletionRate: item.orderCompletionRate,
      complianceScore,
      riskLevel,
      breakdown: {
        priceScore,
        qualityScore,
        deliveryScore,
        historyScore,
        complianceScore,
        totalScore,
      },
      highlights,
      savingsVsHighest: Math.max(0, Math.round(maxTotal - item.totalValue)),
      savingsVsAverage: Math.round(avgTotal - item.totalValue),
      dataQuality: item.dataQuality,
      missingFields: item.missingFields,
      strengths: strengths.slice(0, 4),
      weaknesses: weaknesses.slice(0, 3),
      riskIndicators,
    };
  });

  scored.sort((a, b) => b.breakdown.totalScore - a.breakdown.totalScore);
  scored.forEach((item, idx) => {
    item.rank = idx + 1;
    if (idx === 0) {
      item.highlights = ['Best Overall Value', ...item.highlights];
    }
  });

  return scored;
}

export function formatCurrency(value: number, currency: 'INR' | 'USD' | 'EUR' = 'INR'): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(safe);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactCurrency(
  value: number,
  currency: 'INR' | 'USD' | 'EUR' = 'INR'
): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (currency === 'INR') {
    if (Math.abs(safe) >= 10000000) return `₹${(safe / 10000000).toFixed(2)}Cr`;
    if (Math.abs(safe) >= 100000) return `₹${(safe / 100000).toFixed(1)}L`;
    if (Math.abs(safe) >= 1000) return `₹${(safe / 1000).toFixed(1)}K`;
    return `₹${Math.round(safe)}`;
  }
  const symbol = currency === 'EUR' ? '€' : '$';
  if (Math.abs(safe) >= 1000000) return `${symbol}${(safe / 1000000).toFixed(2)}M`;
  if (Math.abs(safe) >= 1000) return `${symbol}${(safe / 1000).toFixed(1)}K`;
  return `${symbol}${Math.round(safe)}`;
}
