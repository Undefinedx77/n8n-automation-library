// shared.mjs — small, dependency-free helpers used by every module in this pack.
// These files are also embedded verbatim into n8n Code nodes by scripts/build-workflows.mjs,
// so they must stay pure: no imports, no I/O, no globals beyond standard JavaScript.

/**
 * Coerce scraped or user-entered values into a finite number.
 * Handles "$350,000", "1,450 sqft", "  87 ", null, undefined. Falls back to `fallback`.
 * @param {unknown} value
 * @param {number} [fallback=0]
 * @returns {number}
 */
export function toNumber(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[^0-9.-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return fallback;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Trim a value to a string; non-strings become ''.
 * @param {unknown} value
 * @returns {string}
 */
export function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Build a case-insensitive, word-bounded pattern for a phrase.
 * Spaces and hyphens in the phrase match either spaces or hyphens ("as-is" == "as is").
 * @param {string} term
 * @returns {RegExp}
 */
export function buildTermPattern(term) {
  const escaped = term
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[\s-]+/g, '[\\s-]+');
  return new RegExp(`\\b${escaped}\\b`, 'gi');
}

const NEGATION_WINDOW = /\b(no|not|never|without|isn't|is not)\s+(\w+\s+)?$/i;

/**
 * True when `term` appears in `text` at least once without a negation just before it.
 * "not vacant" and "no TLC needed" do not count as matches.
 * @param {string} text
 * @param {string} term
 * @returns {boolean}
 */
export function hasTerm(text, term) {
  if (!text) return false;
  const pattern = buildTermPattern(term);
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 24), match.index);
    if (!NEGATION_WINDOW.test(before)) return true;
  }
  return false;
}

/**
 * True when `pattern` matches `text` at least once without a negation just before it.
 * "No incidents reported" does not count as an incident.
 * @param {string} text
 * @param {RegExp} pattern
 * @returns {boolean}
 */
export function hasPattern(text, pattern) {
  if (!text) return false;
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let match;
  while ((match = global.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 24), match.index);
    if (!NEGATION_WINDOW.test(before)) return true;
    if (match[0].length === 0) global.lastIndex += 1;
  }
  return false;
}

/**
 * Return the terms from `terms` that appear (un-negated) in `text`.
 * @param {string} text
 * @param {string[]} terms
 * @returns {string[]}
 */
export function findTerms(text, terms) {
  return terms.filter((term) => hasTerm(text, term));
}

/**
 * Round down to the nearest `step` (offers are always rounded down, never up).
 * @param {number} value
 * @param {number} step
 * @returns {number}
 */
export function roundDownTo(value, step) {
  if (!Number.isFinite(value)) return 0;
  return Math.floor(value / step) * step;
}

/**
 * Clamp a number into [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
