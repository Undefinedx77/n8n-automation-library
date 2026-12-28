// deal-scoring.mjs — real estate distress scoring (0–15).
// Reconstructed from the June 2026 design rubric. Deterministic on purpose: the score is
// computed in code, not by an LLM, so it is free, repeatable and unit-testable.
//
// Changes from the June rubric (see README → "What changed"):
//  - distress keywords are grouped (one point per group, up to 6) instead of four single words
//  - price vs. neighborhood median is graduated: any discount +1, 20%+ discount +2
//  - together these make the documented 15-point maximum reachable (the June list topped out at 12)

import { toNumber, cleanString, findTerms, hasTerm } from './shared.mjs';

export const DEAL_SCORING_CONFIG = {
  maxScore: 15,
  tiers: { priority: 8, watch: 5 }, // 8+ PRIORITY, 5–7 WATCH, 0–4 PASS
  domBands: [
    { min: 180, points: 3 },
    { min: 120, points: 2 },
    { min: 60, points: 1 },
  ],
  reductionCap: 3,
  keywordGroups: {
    motivated: ['motivated', 'must sell', 'bring all offers', 'bring offers', 'priced to sell'],
    as_is: ['as-is', 'sold as-is', 'no repairs will be made'],
    estate: ['estate sale', 'probate', 'trust sale', 'inherited', 'court approval'],
    relocation: ['relocation', 'relocating', 'job transfer', 'moving out of state'],
    condition: ['fixer', 'fixer upper', 'tlc', 'handyman', 'needs work', 'investor special', 'contractor special'],
    cash_only: ['cash only', 'cash offers only', 'will not qualify for financing'],
  },
  keywordCap: 6,
  vacantTerms: ['vacant', 'unoccupied', 'no tenants', 'empty house'],
  medianDiscount: { deepThreshold: 0.2, anyPoints: 1, deepPoints: 2 },
};

/**
 * A deal after normalizeDeal: every field present, numbers coerced.
 * @typedef {object} Deal
 * @property {string} address
 * @property {string} property_url
 * @property {string} zip_code
 * @property {number} listed_price
 * @property {number} days_on_market
 * @property {number} price_reductions
 * @property {string} listing_description
 * @property {number} bedrooms
 * @property {number} bathrooms
 * @property {number} sqft
 * @property {number} neighborhood_median_price
 * @property {number} arv
 * @property {number} comp_price_per_sqft
 * @property {number} repair_estimate
 * @property {number} assignment_fee
 * @property {string} mode
 * @property {string} source
 */

/**
 * Validate and coerce a raw deal payload (scraper, CSV row or manual entry).
 * All numeric fields become numbers (0 when missing). Description is never truncated.
 * @param {unknown} raw
 * @returns {{ ok: boolean, deal: Deal, errors: string[] }}
 */
export function normalizeDeal(raw) {
  const input = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  const deal = {
    address: cleanString(input.address),
    property_url: cleanString(input.property_url),
    zip_code: cleanString(String(input.zip_code ?? '')),
    listed_price: toNumber(input.listed_price),
    days_on_market: Math.max(0, Math.round(toNumber(input.days_on_market))),
    price_reductions: Math.max(0, Math.round(toNumber(input.price_reductions))),
    listing_description: typeof input.listing_description === 'string' ? input.listing_description : '',
    bedrooms: toNumber(input.bedrooms),
    bathrooms: toNumber(input.bathrooms),
    sqft: toNumber(input.sqft),
    neighborhood_median_price: toNumber(input.neighborhood_median_price),
    arv: toNumber(input.arv),
    comp_price_per_sqft: toNumber(input.comp_price_per_sqft),
    repair_estimate: toNumber(input.repair_estimate),
    assignment_fee: toNumber(input.assignment_fee),
    mode: cleanString(input.mode) || 'manual',
    source: cleanString(input.source) || 'Manual Entry',
  };

  const errors = [];
  if (!deal.address) errors.push('address is required');
  if (!/^\d{5}$/.test(deal.zip_code)) errors.push('zip_code must be 5 digits');
  if (deal.listed_price <= 0) errors.push('listed_price must be a positive number');
  if (deal.sqft < 0) errors.push('sqft cannot be negative');

  return { ok: errors.length === 0, deal, errors };
}

/**
 * Score a normalized deal. Returns the total, tier and a line-by-line breakdown
 * so every point can be explained to a seller, partner or reviewer.
 * @param {Deal} deal
 * @param {typeof DEAL_SCORING_CONFIG} [config]
 */
export function scoreDeal(deal, config = DEAL_SCORING_CONFIG) {
  const breakdown = [];
  const text = deal.listing_description || '';

  const domBand = config.domBands.find((band) => deal.days_on_market >= band.min);
  if (domBand) {
    breakdown.push({ signal: 'days_on_market', points: domBand.points, detail: `${deal.days_on_market} days on market` });
  }

  const reductionPoints = Math.min(deal.price_reductions, config.reductionCap);
  if (reductionPoints > 0) {
    breakdown.push({ signal: 'price_reductions', points: reductionPoints, detail: `${deal.price_reductions} price reduction(s)` });
  }

  let keywordPoints = 0;
  for (const [group, terms] of Object.entries(config.keywordGroups)) {
    const hits = findTerms(text, terms);
    if (hits.length > 0 && keywordPoints < config.keywordCap) {
      keywordPoints += 1;
      breakdown.push({ signal: `keyword:${group}`, points: 1, detail: `matched "${hits[0]}"` });
    }
  }

  if (deal.neighborhood_median_price > 0 && deal.listed_price > 0) {
    const discount = (deal.neighborhood_median_price - deal.listed_price) / deal.neighborhood_median_price;
    if (discount >= config.medianDiscount.deepThreshold) {
      breakdown.push({ signal: 'below_median', points: config.medianDiscount.deepPoints, detail: `${Math.round(discount * 100)}% below neighborhood median` });
    } else if (discount > 0) {
      breakdown.push({ signal: 'below_median', points: config.medianDiscount.anyPoints, detail: `${Math.round(discount * 100)}% below neighborhood median` });
    }
  }

  if (config.vacantTerms.some((term) => hasTerm(text, term))) {
    breakdown.push({ signal: 'vacant', points: 1, detail: 'vacancy signal in description' });
  }

  const score = Math.min(config.maxScore, breakdown.reduce((sum, line) => sum + line.points, 0));
  const tier = score >= config.tiers.priority ? 'PRIORITY' : score >= config.tiers.watch ? 'WATCH' : 'PASS';

  const flags = [];
  if (!deal.neighborhood_median_price) flags.push('missing_median: price signal skipped');
  if (!text) flags.push('missing_description: keyword and vacancy signals skipped');
  if (!deal.sqft) flags.push('missing_sqft: repair estimate will use default size');

  return { score, max_score: config.maxScore, tier, priority: tier === 'PRIORITY', breakdown, flags };
}
