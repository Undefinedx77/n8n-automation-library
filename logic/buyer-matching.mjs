// buyer-matching.mjs — match a contracted deal to cash buyers by their buy box.
// Reconstructed version of the June "Disposition & Matching Agent". Hard filters decide
// eligibility; a 0–100 fit score ranks the eligible buyers; every rejection carries a reason.

import { toNumber, cleanString, clamp } from './shared.mjs';

export const MATCH_CONFIG = {
  repairRank: { light: 1, medium: 2, heavy: 3 },
  defaultTop: 5,
  weights: { base: 50, headroomMax: 20, trackRecordPerDeal: 3, trackRecordMax: 15, strategyFit: 10, strategyNeutral: 5, explicitZip: 5 },
};

/**
 * Coerce a buyer record from any source (CSV, database, request body).
 * @param {unknown} raw
 */
export function normalizeBuyer(raw) {
  const input = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  /** @param {unknown} value @returns {string[]} */
  const list = (value) =>
    Array.isArray(value)
      ? value.map((v) => cleanString(String(v))).filter(Boolean)
      : cleanString(String(value ?? '')).split(/[,;|]/).map((v) => v.trim()).filter(Boolean);
  return {
    id: cleanString(String(input.id ?? '')),
    name: cleanString(input.name),
    email: cleanString(input.email) || null,
    zips: list(input.zips),
    max_price: toNumber(input.max_price),
    min_beds: toNumber(input.min_beds),
    max_repair_level: /** @type {readonly unknown[]} */ (['light', 'medium', 'heavy']).includes(input.max_repair_level)
      ? /** @type {'light' | 'medium' | 'heavy'} */ (input.max_repair_level)
      : 'medium',
    strategies: list(input.strategies).map((s) => s.toLowerCase()),
    closed_deals: Math.max(0, Math.round(toNumber(input.closed_deals))),
    active: input.active !== false && input.active !== 'false',
  };
}

/**
 * Rank buyers for one deal.
 * @param {import('./deal-scoring.mjs').Deal} deal normalized deal
 * @param {ReturnType<typeof import('./offer-calculator.mjs').calculateOffer>} offer result of calculateOffer()
 * @param {unknown[]} buyers raw or normalized buyer records
 * @param {{ top?: number | undefined }} [options]
 * @param {typeof MATCH_CONFIG} [config]
 */
export function matchBuyers(deal, offer, buyers, options = {}, config = MATCH_CONFIG) {
  const top = options.top ?? config.defaultTop;
  const price = offer.buyer_price;
  const dealRepairRank = config.repairRank[offer.repair_level] ?? 2;
  /** @type {{ buyer_id: string, name: string, email: string | null, fit_score: number, fit: string[] }[]} */
  const matches = [];
  /** @type {{ buyer_id: string, name: string, reasons: string[] }[]} */
  const rejected = [];

  for (const raw of buyers || []) {
    const buyer = normalizeBuyer(raw);
    /** @type {string[]} */
    const reasons = [];
    if (!buyer.active) reasons.push('inactive');
    if (buyer.zips.length > 0 && !buyer.zips.includes(deal.zip_code)) reasons.push(`does not buy in ${deal.zip_code}`);
    if (buyer.max_price > 0 && price > buyer.max_price) reasons.push(`price ${price} above max ${buyer.max_price}`);
    if ((config.repairRank[buyer.max_repair_level] ?? 2) < dealRepairRank) reasons.push(`${offer.repair_level} rehab exceeds ${buyer.max_repair_level} tolerance`);
    if (buyer.min_beds > 0 && deal.bedrooms > 0 && deal.bedrooms < buyer.min_beds) reasons.push(`${deal.bedrooms} beds below minimum ${buyer.min_beds}`);

    if (reasons.length) {
      rejected.push({ buyer_id: buyer.id, name: buyer.name, reasons });
      continue;
    }

    const w = config.weights;
    /** @type {string[]} */
    const fit = [];
    let score = w.base;
    if (buyer.max_price > 0) {
      const headroom = Math.round(clamp(((buyer.max_price - price) / buyer.max_price) * 100, 0, w.headroomMax));
      score += headroom;
      fit.push(`price headroom +${headroom}`);
    }
    const track = Math.min(w.trackRecordMax, buyer.closed_deals * w.trackRecordPerDeal);
    score += track;
    if (track) fit.push(`${buyer.closed_deals} closed deals +${track}`);

    const wantsFlip = buyer.strategies.includes('flip');
    const wantsRental = buyer.strategies.includes('rental') || buyer.strategies.includes('buy-and-hold');
    if ((offer.repair_level === 'heavy' || offer.repair_level === 'medium') && wantsFlip) {
      score += w.strategyFit;
      fit.push(`flip buyer for ${offer.repair_level} rehab +${w.strategyFit}`);
    } else if (offer.repair_level === 'light' && wantsRental) {
      score += w.strategyFit;
      fit.push(`rental buyer for light rehab +${w.strategyFit}`);
    } else {
      score += w.strategyNeutral;
    }
    if (buyer.zips.includes(deal.zip_code)) {
      score += w.explicitZip;
      fit.push(`targets ${deal.zip_code} +${w.explicitZip}`);
    }

    matches.push({ buyer_id: buyer.id, name: buyer.name, email: buyer.email, fit_score: Math.min(100, score), fit });
  }

  matches.sort((a, b) => b.fit_score - a.fit_score || a.name.localeCompare(b.name));
  return { buyer_price: price, matches: matches.slice(0, top), total_eligible: matches.length, rejected };
}
