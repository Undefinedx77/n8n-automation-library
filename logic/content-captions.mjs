// content-captions.mjs — prompt building and strict output parsing for the caption writer.
// Reconstructed from the June Content Orchestrator → Caption Writer design. The LLM writes
// the words; this module owns everything that must be exact: the JSON contract, platform
// limits, hashtag hygiene, and AI / affiliate disclosures.
//
// Platform limits below are conservative defaults. Platforms change them — check each
// platform's current limits before relying on these numbers.

import { cleanString } from './shared.mjs';

/** @typedef {{ titleMax: number, captionMax: number, hashtagsMax: number }} PlatformLimits */
/** @typedef {{ platforms: Record<string, PlatformLimits>, aiDisclosure: string, defaultAffiliateDisclosure: string }} CaptionConfig */

/** @type {CaptionConfig} */
export const CAPTION_CONFIG = {
  platforms: {
    youtube: { titleMax: 100, captionMax: 5000, hashtagsMax: 15 },
    tiktok: { titleMax: 0, captionMax: 2200, hashtagsMax: 8 },
    instagram: { titleMax: 0, captionMax: 2200, hashtagsMax: 5 },
    linkedin: { titleMax: 0, captionMax: 3000, hashtagsMax: 5 },
  },
  aiDisclosure: 'Made with AI-generated visuals.',
  defaultAffiliateDisclosure: 'This post contains affiliate links. I may earn a commission from qualifying purchases at no extra cost to you.',
};

/**
 * Validate a content brief.
 * @param {unknown} raw
 * @param {CaptionConfig} [config]
 */
export function normalizeBrief(raw, config = CAPTION_CONFIG) {
  const input = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  const platformsIn = Array.isArray(input.platforms) ? input.platforms : cleanString(input.platforms).split(',');
  const platforms = [...new Set(platformsIn.map((p) => cleanString(String(p)).toLowerCase()).filter(Boolean))];
  // Own keys only, so "constructor" or "__proto__" is not mistaken for a platform.
  const known = (/** @type {string} */ p) => Object.hasOwn(config.platforms, p);
  const unknown = platforms.filter((p) => !known(p));

  const brief = {
    title: cleanString(input.title),
    topic: cleanString(input.topic),
    audience: cleanString(input.audience) || 'general audience',
    tone: cleanString(input.tone) || 'clear, friendly, specific',
    video_summary: cleanString(input.video_summary),
    cta: cleanString(input.cta),
    platforms: platforms.filter(known),
    ai_generated_visuals: input.ai_generated_visuals === true,
    contains_affiliate_links: input.contains_affiliate_links === true,
    affiliate_disclosure: cleanString(input.affiliate_disclosure),
  };

  /** @type {string[]} */
  const errors = [];
  if (!brief.topic && !brief.title) errors.push('topic or title is required');
  if (!brief.video_summary) errors.push('video_summary is required');
  if (brief.platforms.length === 0) errors.push(`platforms must include at least one of: ${Object.keys(config.platforms).join(', ')}`);
  if (unknown.length) errors.push(`unsupported platforms: ${unknown.join(', ')}`);

  return { ok: errors.length === 0, brief, errors };
}

/**
 * Build the system and user prompts. The model is told the exact JSON shape and limits.
 * @param {ReturnType<typeof normalizeBrief>['brief']} brief
 * @param {CaptionConfig} [config]
 */
export function buildCaptionPrompt(brief, config = CAPTION_CONFIG) {
  const limits = brief.platforms
    .map((p) => {
      const l = /** @type {PlatformLimits} */ (config.platforms[p]);
      return `- ${p}: ${l.titleMax ? `title ≤ ${l.titleMax} chars, ` : ''}caption ≤ ${l.captionMax} chars, ≤ ${l.hashtagsMax} hashtags`;
    })
    .join('\n');

  const system = [
    'You write short-form video titles and captions.',
    'Return ONLY a JSON object. No markdown, no code fences, no commentary.',
    'Shape: {"<platform>": {"title": string, "caption": string, "hashtags": string[]}} with one key per requested platform.',
    'Use "" for title on platforms without titles. Hashtags are single words without spaces.',
    'Never invent statistics, results, testimonials or claims about products you were not given.',
    'Do not add disclosures; they are appended automatically.',
  ].join('\n');

  const user = [
    `Topic: ${brief.topic || brief.title}`,
    brief.title ? `Working title: ${brief.title}` : '',
    `Audience: ${brief.audience}`,
    `Tone: ${brief.tone}`,
    `What happens in the video: ${brief.video_summary}`,
    brief.cta ? `Call to action: ${brief.cta}` : '',
    `Platforms and limits:\n${limits}`,
  ].filter(Boolean).join('\n');

  return { system, user };
}

/**
 * Pull the first JSON object out of model text, tolerating code fences and stray prose.
 * @param {unknown} text
 * @returns {any}
 */
export function extractJsonObject(text) {
  const stripped = String(text ?? '').replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('model response contained no JSON object');
  return JSON.parse(stripped.slice(start, end + 1));
}

/** @param {unknown} tags @param {number} max */
function normalizeHashtags(tags, max) {
  const list = Array.isArray(tags) ? tags : cleanString(String(tags ?? '')).split(/[\s,]+/);
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const tag of list) {
    const word = String(tag).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    const key = word.toLowerCase();
    if (word && !seen.has(key)) {
      seen.add(key);
      out.push(`#${word}`);
    }
  }
  return out.slice(0, max);
}

/** @param {string} text @param {number} max */
function truncate(text, max) {
  if (!max || text.length <= max) return { text, truncated: false };
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return { text: `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`, truncated: true };
}

/**
 * Parse and enforce the model's output. Disclosures are appended here, inside the limit,
 * so a long caption can never push a required disclosure past the cutoff.
 * @param {string} modelText raw text from the LLM node
 * @param {ReturnType<typeof normalizeBrief>['brief']} brief
 * @param {CaptionConfig} [config]
 */
export function parseCaptionResponse(modelText, brief, config = CAPTION_CONFIG) {
  const parsed = extractJsonObject(modelText);
  /** @type {string[]} */
  const disclosures = [];
  if (brief.ai_generated_visuals) disclosures.push(config.aiDisclosure);
  if (brief.contains_affiliate_links) disclosures.push(brief.affiliate_disclosure || config.defaultAffiliateDisclosure);
  const disclosureBlock = disclosures.length ? `\n\n${disclosures.join(' ')}` : '';

  /** @type {Record<string, { title: string, caption: string, hashtags: string[], requires_platform_ai_label: boolean }>} */
  const outputs = {};
  /** @type {string[]} */
  const warnings = [];
  for (const platform of brief.platforms) {
    const limits = /** @type {PlatformLimits} */ (config.platforms[platform]);
    const entry = parsed[platform];
    if (!entry || typeof entry !== 'object') {
      warnings.push(`${platform}: missing from model output`);
      continue;
    }
    const title = truncate(cleanString(entry.title), limits.titleMax);
    const hashtags = normalizeHashtags(entry.hashtags, limits.hashtagsMax);
    const hashtagLine = hashtags.length ? `\n\n${hashtags.join(' ')}` : '';
    const room = limits.captionMax - disclosureBlock.length - hashtagLine.length;
    const body = truncate(cleanString(entry.caption), Math.max(0, room));
    if (title.truncated) warnings.push(`${platform}: title truncated to ${limits.titleMax} chars`);
    if (body.truncated) warnings.push(`${platform}: caption truncated to fit limit with disclosures`);

    outputs[platform] = {
      title: limits.titleMax ? title.text : '',
      caption: `${body.text}${hashtagLine}${disclosureBlock}`,
      hashtags,
      requires_platform_ai_label: brief.ai_generated_visuals,
    };
  }
  if (Object.keys(outputs).length === 0) throw new Error('model output had none of the requested platforms');
  return { outputs, warnings };
}
