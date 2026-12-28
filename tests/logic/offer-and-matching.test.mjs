import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeDeal } from '../../logic/deal-scoring.mjs';
import { calculateOffer, estimateRepairLevel } from '../../logic/offer-calculator.mjs';
import { matchBuyers, normalizeBuyer } from '../../logic/buyer-matching.mjs';

const deals = JSON.parse(readFileSync(new URL('../../examples/sample-data/deals.sample.json', import.meta.url)));
const buyers = JSON.parse(readFileSync(new URL('../../examples/sample-data/buyers.sample.json', import.meta.url)));
const dealAt = (prefix) => normalizeDeal(deals.find((d) => d.address.startsWith(prefix))).deal;

test('MAO formula: 600k ARV, medium rehab on 1,500 sqft, 10k fee (hand-computed)', () => {
  // 600,000 × 0.70 = 420,000 − 45,000 repairs − 10,000 fee = 365,000 MAO
  // 365,000 × 0.95 = 346,750 → rounded down to 346,500
  const { deal } = normalizeDeal({ address: '1 Example Ave', zip_code: '00101', listed_price: 340000, sqft: 1500, arv: 600000, listing_description: 'Needs TLC.' });
  const offer = calculateOffer(deal);
  assert.equal(offer.repairs, 45000);
  assert.equal(offer.mao, 365000);
  assert.equal(offer.suggested_offer, 346500);
  assert.equal(offer.buyer_price, 356500);
  assert.equal(offer.recommendation.split(' ')[0], 'STRONG');
});

test('provided ARV and heavy rehab (hand-computed)', () => {
  // 560,000 × 0.70 = 392,000 − (55 × 1,600 = 88,000) − 10,000 = 294,000; × 0.95 = 279,300 → 279,000
  const offer = calculateOffer(dealAt('401 Placeholder Ave'));
  assert.equal(offer.arv_source, 'provided');
  assert.equal(offer.repair_level, 'heavy');
  assert.equal(offer.mao, 294000);
  assert.equal(offer.suggested_offer, 279000);
  assert.equal(offer.recommendation.split(' ')[0], 'LONG');
});

test('comps ARV with a provided repair estimate (hand-computed)', () => {
  // 330 × 1,750 = 577,500 × 0.70 = 404,250 − 40,000 − 10,000 = 354,250 → MAO 354,200 (rounded down to 100)
  // 354,200 × 0.95 = 336,490 → 336,000
  const offer = calculateOffer(dealAt('72 Example Ave'));
  assert.equal(offer.arv, 577500);
  assert.equal(offer.arv_source, 'comps');
  assert.equal(offer.repairs, 40000);
  assert.equal(offer.mao, 354200);
  assert.equal(offer.suggested_offer, 336000);
});

test('custom assignment fee is honored', () => {
  // 520,000 × 0.70 = 364,000 − (15 × 1,400 = 21,000) − 15,000 = 328,000; × 0.95 = 311,600 → 311,500
  const offer = calculateOffer(dealAt('19 Sample Loop'));
  assert.equal(offer.assignment_fee, 15000);
  assert.equal(offer.mao, 328000);
  assert.equal(offer.suggested_offer, 311500);
  assert.equal(offer.recommendation.split(' ')[0], 'STRONG');
});

test('list price between suggested offer and MAO is WORKABLE', () => {
  const offer = calculateOffer(dealAt('14 Synthetic Dr'));
  assert.ok(offer.listed_price > offer.suggested_offer && offer.listed_price <= offer.mao);
  assert.equal(offer.recommendation.split(' ')[0], 'WORKABLE');
});

test('suggested offer never exceeds MAO', () => {
  for (const raw of deals) {
    const offer = calculateOffer(normalizeDeal(raw).deal);
    assert.ok(offer.suggested_offer <= offer.mao, raw.address);
  }
});

test('median-proxy ARV always carries a warning', () => {
  const offer = calculateOffer(dealAt('1200 Example Ave'));
  assert.equal(offer.arv_confidence, 'low');
  assert.ok(offer.warnings.some((w) => w.includes('pull real comps')));
});

test('no ARV source means not viable', () => {
  const { deal } = normalizeDeal({ address: '1 Example Ave', zip_code: '00101', listed_price: 200000 });
  const offer = calculateOffer(deal);
  assert.equal(offer.viable, false);
  assert.equal(offer.mao, 0);
  assert.equal(offer.recommendation.split(' ')[0], 'PASS');
});

test('repair level: heavy beats medium, negation respected', () => {
  assert.equal(estimateRepairLevel('Fixer with fire damage').level, 'heavy');
  assert.equal(estimateRepairLevel('Needs TLC').level, 'medium');
  assert.equal(estimateRepairLevel('No TLC needed, move-in ready').level, 'light');
  assert.equal(estimateRepairLevel('Solid foundation, new gutters').level, 'light');
});

test('buyer matching: hard filters with reasons', () => {
  const deal = dealAt('2301 Mock Rd'); // 00104, heavy rehab, 3 beds
  const result = matchBuyers(deal, calculateOffer(deal), buyers);
  assert.deepEqual(result.matches.map((m) => m.buyer_id), ['buyer-006']);
  const reasons = Object.fromEntries(result.rejected.map((r) => [r.buyer_id, r.reasons.join('; ')]));
  assert.match(reasons['buyer-001'], /does not buy in 00104/);
  assert.match(reasons['buyer-002'], /heavy rehab exceeds medium tolerance/);
  assert.match(reasons['buyer-005'], /inactive/);
});

test('buyer fit score (hand-computed): 1200 Example Ave → Sample Capital Holdings = 99', () => {
  // buyer price 355,500 + 10,000 = 365,500; headroom (450,000 − 365,500) / 450,000 = 18.8% → 19
  // 6 closed deals × 3 = 18 → capped 15; flip buyer on medium rehab +10; explicit ZIP +5; base 50 → 99
  const deal = dealAt('1200 Example Ave');
  const top = matchBuyers(deal, calculateOffer(deal), buyers).matches[0];
  assert.equal(top.buyer_id, 'buyer-001');
  assert.equal(top.fit_score, 99);
});

test('buyer records from CSV strings normalize cleanly', () => {
  const b = normalizeBuyer({ id: 7, name: ' X LLC ', zips: '00101; 00102', strategies: 'Flip|Rental', active: 'false', closed_deals: '2' });
  assert.deepEqual(b.zips, ['00101', '00102']);
  assert.deepEqual(b.strategies, ['flip', 'rental']);
  assert.equal(b.active, false);
  assert.equal(b.closed_deals, 2);
});
