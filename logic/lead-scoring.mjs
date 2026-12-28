// lead-scoring.mjs — B2B lead scoring with industry rubrics (0–20, HOT / WARM / COLD).
// Reconstructed from the June 2026 security-services rubric and generalized: the rubric is
// data, so a new industry is a new entry in LEAD_RUBRICS, not a code change.
// Signals are detected deterministically from the lead's own text — zero model cost.

import { toNumber, cleanString, hasPattern } from './shared.mjs';

/**
 * Parse "180,000 sq ft", "120k sqft", "95,000 SF" → number of square feet (0 if none).
 * @param {string} text
 */
export function parseSquareFeet(text) {
  const match = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*k|\d+)\s*(?:sq\.?\s*ft|sqft|square\s+feet|sf)\b/i.exec(text || '');
  if (!match) return 0;
  const raw = /** @type {string} */ (match[1]).toLowerCase().replace(/\s/g, '');
  return raw.endsWith('k') ? Math.round(Number.parseFloat(raw) * 1000) : toNumber(raw);
}

/**
 * Parse "240 units", "312-unit" → number of units (0 if none).
 * @param {string} text
 */
export function parseUnits(text) {
  const match = /(\d+)\s*-?\s*units?\b/i.exec(text || '');
  return match ? toNumber(match[1]) : 0;
}

/**
 * A lead after normalizeLead.
 * @typedef {object} Lead
 * @property {string} company
 * @property {string} vertical
 * @property {string} painPoint
 * @property {string} location
 * @property {string} decisionMaker
 * @property {string} title
 * @property {string | null} email
 * @property {string | null} phone
 * @property {number} estValue
 * @property {string[]} services
 * @property {string} intelNotes
 * @property {string} source
 */
/** @typedef {{ id: string, label: string, points: number, test: (lead: Lead, text: string) => boolean }} LeadSignal */
/**
 * @typedef {object} LeadRubric
 * @property {string} label
 * @property {number} maxScore
 * @property {{ hot: number, warm: number }} tiers
 * @property {string[]} verticals
 * @property {string[]} services
 * @property {LeadSignal[]} signals
 * @property {{ HOT: string, WARM: string, COLD: string }} nextActions
 */

/** @param {RegExp} pattern @returns {LeadSignal['test']} */
const textMatches = (pattern) => (_lead, text) => hasPattern(text, pattern);

/** @type {Record<string, LeadRubric>} */
export const LEAD_RUBRICS = {
  'security-services': {
    label: 'Physical security services (guarding and patrol)',
    maxScore: 20,
    tiers: { hot: 16, warm: 10 },
    verticals: ['Cannabis', 'Logistics/Warehouse', 'Industrial', 'Construction', 'Multifamily/HOA', 'Healthcare'],
    services: ['Armed Guard', 'Unarmed Guard', 'Vehicle Patrol', 'Foot Patrol', 'Event Security', 'Remote Monitoring'],
    signals: [
      { id: 'regulatory_mandate', label: 'Licensed or regulated premises with a security requirement', points: 4,
        test: (lead, text) => lead.vertical === 'Cannabis' || hasPattern(text, /\b(state[-\s]mandated|mandated (armed )?(guard|security)|license (requires|requirement))\b/i) },
      { id: 'large_facility', label: 'Warehouse or logistics site of 100k+ sq ft', points: 3,
        test: (lead, text) => lead.vertical === 'Logistics/Warehouse' && (parseSquareFeet(text) >= 100000 || hasPattern(text, /\bdistribution (center|hub)\b/i)) },
      { id: 'industrial_park', label: 'Industrial park or multi-tenant industrial site', points: 3,
        test: (lead, text) => lead.vertical === 'Industrial' || hasPattern(text, /\bindustrial park\b/i) },
      { id: 'recent_incident', label: 'Recent theft, break-in or safety incident', points: 3,
        test: textMatches(/\b(break[-\s]?ins?|theft|thefts|burglar(y|ies)|vandalism|robbery|trespass(ing|ers)?|incidents?)\b/i) },
      { id: 'contract_expiring', label: 'Current contract expiring or out to bid', points: 3,
        test: textMatches(/\b(contract (expires|expiring|ends|is up)|up for renewal|out to bid|rfp|request for proposals?)\b/i) },
      { id: 'decision_maker_reachable', label: 'Named decision maker with a direct contact', points: 2,
        test: (lead) => Boolean(lead.decisionMaker) && Boolean(lead.email || lead.phone) },
      { id: 'no_current_vendor', label: 'No current security vendor', points: 2,
        test: textMatches(/\b(no (current |dedicated |on-?site )?(security|vendor|guards?)|unguarded|no security presence)\b/i) },
      { id: 'active_expansion', label: 'Expanding, opening or adding a site', points: 2,
        test: textMatches(/\b(expan(ding|sion)|new (location|facility|site|building)|grand opening|opening (soon|in)|second (location|site|facility|building))\b/i) },
      { id: 'compliance_requirement', label: 'Insurance, audit or compliance pressure', points: 2,
        test: textMatches(/\b(compliance|insurance (carrier|requirement|requires)|audit|osha)\b/i) },
      { id: 'vendor_dissatisfaction', label: 'Unhappy with current vendor', points: 2,
        test: textMatches(/\b(unhappy|dissatisfied|switching (vendors|providers)|poor service|no-?shows?|complaints? about (their|the) (vendor|guards?))\b/i) },
      { id: 'large_multifamily', label: 'HOA or multifamily with 200+ units', points: 1,
        test: (lead, text) => lead.vertical === 'Multifamily/HOA' && parseUnits(text) >= 200 },
      { id: 'active_construction', label: 'Construction in an active build phase', points: 1,
        test: (lead, text) => lead.vertical === 'Construction' && hasPattern(text, /\b(active (build|job site|phase)|under construction|ground[-\s]?breaking|framing|vertical construction)\b/i) },
    ],
    nextActions: {
      HOT: 'Call within 24 hours',
      WARM: 'Personalized email within 72 hours',
      COLD: 'Add to monthly nurture',
    },
  },
};

export const LEAD_SOURCES = ['Web Scraper', 'AI Prospect Hunter', 'Manual Entry', 'Referral', 'Inbound'];

/**
 * Validate and coerce a raw lead payload. Matches the June /score-lead schema:
 * services is always an array, email is null (never '') when missing, vertical must match the enum.
 * @param {unknown} raw
 * @param {string} [rubricId]
 */
export function normalizeLead(raw, rubricId = 'security-services') {
  const rubric = /** @type {LeadRubric} */ (LEAD_RUBRICS[rubricId]);
  const input = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];

  const verticalInput = cleanString(input.vertical);
  const vertical = rubric.verticals.find((v) => v.toLowerCase() === verticalInput.toLowerCase()) || '';
  if (!vertical) errors.push(`vertical must be one of: ${rubric.verticals.join(', ')}`);

  const services = (Array.isArray(input.services) ? input.services : cleanString(input.services).split(','))
    .map((s) => cleanString(String(s)))
    .filter(Boolean);

  let email = cleanString(input.email) || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    warnings.push('email failed format check and was dropped');
    email = null;
  }

  const sourceInput = cleanString(input.source);
  const source = LEAD_SOURCES.includes(sourceInput) ? sourceInput : 'Manual Entry';

  /** @type {Lead} */
  const lead = {
    company: cleanString(input.company),
    vertical,
    painPoint: cleanString(input.painPoint),
    location: cleanString(input.location),
    decisionMaker: cleanString(input.decisionMaker),
    title: cleanString(input.title),
    email,
    phone: cleanString(input.phone) || null,
    estValue: Math.max(0, toNumber(input.estValue)),
    services,
    intelNotes: cleanString(input.intelNotes),
    source,
  };
  if (!lead.company) errors.push('company is required');

  return { ok: errors.length === 0, lead, errors, warnings };
}

/**
 * Score a normalized lead against a rubric.
 * @param {Lead} lead
 * @param {string} [rubricId]
 */
export function scoreLead(lead, rubricId = 'security-services') {
  const rubric = /** @type {LeadRubric} */ (LEAD_RUBRICS[rubricId]);
  const text = [lead.painPoint, lead.intelNotes, lead.title].filter(Boolean).join(' \n ');
  const breakdown = rubric.signals
    .filter((signal) => signal.test(lead, text))
    .map((signal) => ({ signal: signal.id, points: signal.points, detail: signal.label }));

  const rawScore = breakdown.reduce((sum, line) => sum + line.points, 0);
  const score = Math.min(rubric.maxScore, rawScore);
  const tier = score >= rubric.tiers.hot ? 'HOT' : score >= rubric.tiers.warm ? 'WARM' : 'COLD';

  return {
    score,
    max_score: rubric.maxScore,
    raw_score: rawScore,
    tier,
    next_action: rubric.nextActions[tier],
    breakdown,
    rubric: rubricId,
  };
}
