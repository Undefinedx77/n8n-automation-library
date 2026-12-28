import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeDeal, scoreDeal } from '../../logic/deal-scoring.mjs';

const deals = JSON.parse(readFileSync(new URL('../../examples/sample-data/deals.sample.json', import.meta.url)));
const invalid = JSON.parse(readFileSync(new URL('../../examples/sample-data/invalid-payloads.json', import.meta.url)));
const byAddress = (prefix) => normalizeDeal(deals.find((d) => d.address.startsWith(prefix))).deal;
const points = (result, signal) => result.breakdown.filter((b) => b.signal === signal).reduce((s, b) => s + b.points, 0);

test('maximum-distress listing scores 14 and is PRIORITY (hand-computed)', () => {
  // DOM 195 → 3, 3 reductions → 3, keywords motivated/as_is/estate/condition/cash_only → 5,
  // 410k vs 620k median = 34% below → 2, vacant → 1. Total 14.
  const result = scoreDeal(byAddress('1200 Example Ave'));
  assert.equal(points(result, 'days_on_market'), 3);
  assert.equal(points(result, 'price_reductions'), 3);
  assert.equal(result.breakdown.filter((b) => b.signal.startsWith('keyword:')).length, 5);
  assert.equal(points(result, 'below_median'), 2);
  assert.equal(points(result, 'vacant'), 1);
  assert.equal(result.score, 14);
  assert.equal(result.tier, 'PRIORITY');
});

test('score 8 is the PRIORITY boundary', () => {
  const result = scoreDeal(byAddress('455 Placeholder Ln'));
  assert.equal(result.score, 8);
  assert.equal(result.tier, 'PRIORITY');
  assert.equal(result.priority, true);
});

test('negated vacancy ("Not vacant") earns no vacancy point', () => {
  const result = scoreDeal(byAddress('78 Sample Ct'));
  assert.equal(points(result, 'vacant'), 0);
  assert.equal(result.score, 3);
  assert.equal(result.tier, 'PASS');
});

test('"as is" without a hyphen still matches the as-is group', () => {
  const result = scoreDeal(byAddress('2301 Mock Rd'));
  assert.ok(result.breakdown.some((b) => b.signal === 'keyword:as_is'));
  assert.equal(result.tier, 'WATCH');
});

test('string numbers from CSV imports are coerced ("$449,900", "1,420")', () => {
  const deal = byAddress('560 Demo Pl');
  assert.equal(deal.listed_price, 449900);
  assert.equal(deal.sqft, 1420);
  assert.equal(deal.days_on_market, 143);
  assert.equal(typeof deal.bedrooms, 'number');
});

test('"Lockbox" alone is not treated as vacancy', () => {
  assert.equal(points(scoreDeal(byAddress('560 Demo Pl')), 'vacant'), 0);
});

test('missing description and sqft are flagged, not silently scored', () => {
  const result = scoreDeal(byAddress('88 Fictional St'));
  assert.ok(result.flags.some((f) => f.startsWith('missing_description')));
  assert.ok(result.flags.some((f) => f.startsWith('missing_sqft')));
});

test('price reductions are capped at 3 points', () => {
  const result = scoreDeal(byAddress('14 Synthetic Dr')); // 4 reductions
  assert.equal(points(result, 'price_reductions'), 3);
});

test('score never exceeds 15 even when every signal fires', () => {
  const { deal } = normalizeDeal({
    address: '1 Example Ave', zip_code: '00101', listed_price: 100000, days_on_market: 400, price_reductions: 9,
    neighborhood_median_price: 600000,
    listing_description: 'Motivated. Sold as-is. Probate. Relocating. Fixer. Cash only. Vacant.',
  });
  const result = scoreDeal(deal);
  assert.equal(result.score, 15);
  assert.equal(result.max_score, 15);
});

test('listing priced above the median earns no price points', () => {
  assert.equal(points(scoreDeal(byAddress('3307 Testing Blvd')), 'below_median'), 0);
});

for (const item of invalid.deals) {
  test(`rejects invalid deal: ${item.case}`, () => {
    const result = normalizeDeal(item.payload);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes(item.expect_error)), result.errors.join('; '));
  });
}

test('description is never truncated', () => {
  const long = 'motivated '.repeat(2000);
  assert.equal(normalizeDeal({ address: 'x', zip_code: '00101', listed_price: 1, listing_description: long }).deal.listing_description.length, long.length);
});
