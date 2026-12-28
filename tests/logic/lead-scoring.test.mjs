import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeLead, scoreLead, parseSquareFeet, parseUnits } from '../../logic/lead-scoring.mjs';

const leads = JSON.parse(readFileSync(new URL('../../examples/sample-data/leads.sample.json', import.meta.url)));
const invalid = JSON.parse(readFileSync(new URL('../../examples/sample-data/invalid-payloads.json', import.meta.url)));
const scored = (company) => scoreLead(normalizeLead(leads.find((l) => l.company === company)).lead);

test('HOT at 16 (hand-computed): mandate 4 + incident 3 + contract 3 + reachable 2 + expansion 2 + compliance 2', () => {
  const r = scored('Greenleaf Wellness Dispensary');
  assert.equal(r.score, 16);
  assert.equal(r.tier, 'HOT');
  assert.equal(r.next_action, 'Call within 24 hours');
});

test('15 is still WARM (tier boundary)', () => {
  const r = scored('Lakeside Logistics Center');
  assert.equal(r.score, 15);
  assert.equal(r.tier, 'WARM');
});

test('9 is COLD and 10 is WARM (tier boundary)', () => {
  assert.equal(scored('Summit Ridge HOA').score, 9);
  assert.equal(scored('Summit Ridge HOA').tier, 'COLD');
  assert.equal(scored('Ridgeview Industrial Park').score, 10);
  assert.equal(scored('Ridgeview Industrial Park').tier, 'WARM');
});

test('"No incidents reported" does not count as an incident', () => {
  const r = scored('Metro Freight Hub');
  assert.equal(r.breakdown.some((b) => b.signal === 'recent_incident'), false);
  assert.equal(r.score, 0);
});

test('decision maker must exist AND be reachable', () => {
  assert.equal(scored('Ridgeview Industrial Park').breakdown.some((b) => b.signal === 'decision_maker_reachable'), false);
  assert.equal(scored('Northgate Distribution Co.').breakdown.some((b) => b.signal === 'decision_maker_reachable'), true);
});

test('warehouse size threshold: 95,000 sq ft does not qualify, 180,000 does', () => {
  assert.equal(scored('Metro Freight Hub').breakdown.some((b) => b.signal === 'large_facility'), false);
  assert.equal(scored('Northgate Distribution Co.').breakdown.some((b) => b.signal === 'large_facility'), true);
});

test('HOA unit threshold: 180 units no, 312 units yes', () => {
  assert.equal(scored('Oak Terrace Apartments').breakdown.some((b) => b.signal === 'large_multifamily'), false);
  assert.equal(scored('Summit Ridge HOA').breakdown.some((b) => b.signal === 'large_multifamily'), true);
});

test('June schema rules: services always an array, empty email becomes null', () => {
  const northgate = normalizeLead(leads.find((l) => l.company === 'Northgate Distribution Co.')).lead;
  assert.deepEqual(northgate.services, ['Vehicle Patrol', 'Remote Monitoring']);
  const ridgeview = normalizeLead(leads.find((l) => l.company === 'Ridgeview Industrial Park')).lead;
  assert.equal(ridgeview.email, null);
});

test('vertical match is case-insensitive but stored canonically', () => {
  const { ok, lead } = normalizeLead({ company: 'X', vertical: 'logistics/warehouse' });
  assert.equal(ok, true);
  assert.equal(lead.vertical, 'Logistics/Warehouse');
});

test('square feet and unit parsing', () => {
  assert.equal(parseSquareFeet('180,000 sq ft'), 180000);
  assert.equal(parseSquareFeet('240k sqft hub'), 240000);
  assert.equal(parseSquareFeet('95,000 SF'), 95000);
  assert.equal(parseSquareFeet('no size given'), 0);
  assert.equal(parseUnits('312 units across'), 312);
  assert.equal(parseUnits('a 200-unit complex'), 200);
});

test('every sample lead scores within 0–20', () => {
  for (const raw of leads) {
    const r = scoreLead(normalizeLead(raw).lead);
    assert.ok(r.score >= 0 && r.score <= 20, raw.company);
  }
});

for (const item of invalid.leads) {
  test(`rejects invalid lead: ${item.case}`, () => {
    const r = normalizeLead(item.payload);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes(item.expect_error)), r.errors.join('; '));
  });
}

for (const item of invalid.lead_warnings) {
  test(`warns but accepts: ${item.case}`, () => {
    const r = normalizeLead(item.payload);
    assert.equal(r.ok, true);
    assert.equal(r.lead.email, null);
    assert.ok(r.warnings.some((w) => w.includes(item.expect_warning)));
  });
}
