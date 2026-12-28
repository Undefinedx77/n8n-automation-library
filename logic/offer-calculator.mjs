// offer-calculator.mjs — maximum allowable offer (MAO) math for wholesale deals.
// Formula (unchanged from the June design):
//   MAO             = ARV × 0.70 − estimated repairs − assignment fee
//   Suggested offer = MAO × 0.95, rounded down
//   Never offer above MAO.
// Every input that was estimated (not provided) is labeled, so nobody mistakes a proxy for a comp.

import { findTerms, roundDownTo } from './shared.mjs';

export const OFFER_CONFIG = {
  arvMultiplier: 0.7,
  offerDiscount: 0.95,
  defaultAssignmentFee: 10000,
  defaultSqft: 1500,
  repairPerSqft: { light: 15, medium: 30, heavy: 55 },
  repairTerms: {
    heavy: ['fire damage', 'foundation issues', 'foundation repair', 'gut', 'tear down', 'teardown', 'mold', 'roof needs replacement', 'major repairs', 'water damage', 'structural issues', 'structural damage'],
    medium: ['fixer', 'fixer upper', 'tlc', 'needs work', 'handyman', 'dated', 'original condition', 'investor special', 'contractor special'],
  },
  roundOffersTo: 500,
  negotiateBand: 0.15,
};

/**
 * Estimate after-repair value. Order of preference: provided ARV → comps × sqft → neighborhood median.
 * @param {import('./deal-scoring.mjs').Deal} deal normalized deal
 * @returns {{ arv: number, source: 'provided' | 'comps' | 'neighborhood_median' | 'none', confidence: 'high' | 'medium' | 'low' }}
 */
export function estimateArv(deal) {
  if (deal.arv > 0) return { arv: deal.arv, source: 'provided', confidence: 'high' };
  if (deal.comp_price_per_sqft > 0 && deal.sqft > 0) {
    return { arv: Math.round(deal.comp_price_per_sqft * deal.sqft), source: 'comps', confidence: 'medium' };
  }
  if (deal.neighborhood_median_price > 0) {
    return { arv: deal.neighborhood_median_price, source: 'neighborhood_median', confidence: 'low' };
  }
  return { arv: 0, source: 'none', confidence: 'low' };
}

/**
 * Classify repair scope from listing language.
 * @param {string} description
 * @param {typeof OFFER_CONFIG} [config]
 * @returns {{ level: 'light' | 'medium' | 'heavy', matched: string[] }}
 */
export function estimateRepairLevel(description, config = OFFER_CONFIG) {
  const heavy = findTerms(description || '', config.repairTerms.heavy);
  if (heavy.length) return { level: 'heavy', matched: heavy };
  const medium = findTerms(description || '', config.repairTerms.medium);
  if (medium.length) return { level: 'medium', matched: medium };
  return { level: 'light', matched: [] };
}

/**
 * Full offer calculation for a normalized deal.
 * @param {import('./deal-scoring.mjs').Deal} deal normalized deal (see deal-scoring.mjs → normalizeDeal)
 * @param {typeof OFFER_CONFIG} [config]
 */
export function calculateOffer(deal, config = OFFER_CONFIG) {
  const arvEstimate = estimateArv(deal);
  const repair = estimateRepairLevel(deal.listing_description, config);
  const sqftUsed = deal.sqft > 0 ? deal.sqft : config.defaultSqft;
  const repairs = deal.repair_estimate > 0 ? deal.repair_estimate : config.repairPerSqft[repair.level] * sqftUsed;
  const assignmentFee = deal.assignment_fee > 0 ? deal.assignment_fee : config.defaultAssignmentFee;

  const rawMao = arvEstimate.arv * config.arvMultiplier - repairs - assignmentFee;
  const mao = Math.max(0, roundDownTo(rawMao, 100));
  const suggestedOffer = Math.min(mao, roundDownTo(mao * config.offerDiscount, config.roundOffersTo));
  const viable = rawMao > 0 && arvEstimate.arv > 0;

  /** @type {string} */
  let recommendation;
  if (!viable) {
    recommendation = 'PASS — the numbers do not work at any price';
  } else if (deal.listed_price > 0 && deal.listed_price <= suggestedOffer) {
    recommendation = 'STRONG — list price is at or below the suggested offer';
  } else if (deal.listed_price > 0 && deal.listed_price <= mao) {
    recommendation = 'WORKABLE — list price is within MAO';
  } else if (deal.listed_price > 0 && (deal.listed_price - mao) / deal.listed_price <= config.negotiateBand) {
    recommendation = 'NEGOTIATE — list price is within 15% of MAO';
  } else {
    recommendation = 'LONG SHOT — list price is far above MAO; offer only if the seller is highly motivated';
  }

  /** @type {string[]} */
  const warnings = [];
  if (arvEstimate.confidence === 'low') warnings.push('ARV is a neighborhood-median proxy — pull real comps before making any offer');
  if (deal.repair_estimate <= 0) warnings.push(`repairs estimated from listing language (${repair.level}) — confirm with a walkthrough`);
  if (deal.sqft <= 0) warnings.push(`sqft missing — repairs assume ${config.defaultSqft} sqft`);

  return {
    arv: arvEstimate.arv,
    arv_source: arvEstimate.source,
    arv_confidence: arvEstimate.confidence,
    repair_level: repair.level,
    repair_terms_matched: repair.matched,
    repairs,
    assignment_fee: assignmentFee,
    mao,
    suggested_offer: suggestedOffer,
    max_offer: mao,
    buyer_price: suggestedOffer + assignmentFee,
    listed_price: deal.listed_price,
    gap_to_list: deal.listed_price - suggestedOffer,
    viable,
    recommendation,
    warnings,
  };
}
