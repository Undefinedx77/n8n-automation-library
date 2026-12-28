// Regression guard: the logic must keep producing sample-data/expected-results.json.
// If a rubric change is intentional, regenerate the expected results in the reference pack,
// copy them here, update the pinned hash in tests/workflows/generator.test.ts, and review the diff.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeDeal, scoreDeal } from '../../logic/deal-scoring.mjs';
import { calculateOffer } from '../../logic/offer-calculator.mjs';
import { matchBuyers } from '../../logic/buyer-matching.mjs';
import { normalizeLead, scoreLead } from '../../logic/lead-scoring.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../examples/${p}`, import.meta.url)));
const expected = read('sample-data/expected-results.json');
const deals = read('sample-data/deals.sample.json');
const leads = read('sample-data/leads.sample.json');
const buyers = read('sample-data/buyers.sample.json');

test('deals match golden results', () => {
  deals.forEach((raw, i) => {
    const { deal } = normalizeDeal(raw);
    const score = scoreDeal(deal);
    const offer = calculateOffer(deal);
    const top = matchBuyers(deal, offer, buyers, { top: 3 }).matches.map((m) => ({ buyer_id: m.buyer_id, fit_score: m.fit_score }));
    const want = expected.deals[i];
    assert.equal(deal.address, want.address);
    assert.deepEqual(
      { score: score.score, tier: score.tier, mao: offer.mao, suggested_offer: offer.suggested_offer, top_buyers: top },
      { score: want.score, tier: want.tier, mao: want.mao, suggested_offer: want.suggested_offer, top_buyers: want.top_buyers },
      want.address,
    );
  });
});

test('leads match golden results', () => {
  leads.forEach((raw, i) => {
    const r = scoreLead(normalizeLead(raw).lead);
    assert.deepEqual({ score: r.score, tier: r.tier }, { score: expected.leads[i].score, tier: expected.leads[i].tier }, raw.company);
  });
});

test('sample set covers every tier', () => {
  assert.deepEqual([...new Set(expected.deals.map((d) => d.tier))].sort(), ['PASS', 'PRIORITY', 'WATCH']);
  assert.deepEqual([...new Set(expected.leads.map((l) => l.tier))].sort(), ['COLD', 'HOT', 'WARM']);
  assert.deepEqual([...new Set(expected.deals.map((d) => d.recommendation))].sort(), ['LONG', 'NEGOTIATE', 'STRONG', 'WORKABLE']);
});
