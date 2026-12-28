import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeBrief, buildCaptionPrompt, parseCaptionResponse, extractJsonObject, CAPTION_CONFIG } from '../../logic/content-captions.mjs';

const briefs = JSON.parse(readFileSync(new URL('../../examples/sample-data/content-briefs.sample.json', import.meta.url)));
const mocks = JSON.parse(readFileSync(new URL('../../examples/sample-data/mock-llm-responses.json', import.meta.url)));
const invalid = JSON.parse(readFileSync(new URL('../../examples/sample-data/invalid-payloads.json', import.meta.url)));
const brief = (id) => normalizeBrief(briefs.find((b) => b.id === id)).brief;

test('code-fenced model output is parsed (June caption-writer bug)', () => {
  const { outputs } = parseCaptionResponse(mocks['brief-001'], brief('brief-001'));
  assert.ok(outputs.youtube && outputs.tiktok);
});

test('prose before the JSON is tolerated', () => {
  assert.ok(extractJsonObject(mocks['brief-003']).linkedin);
});

test('YouTube title over 100 characters is truncated with a warning', () => {
  const { outputs, warnings } = parseCaptionResponse(mocks['brief-001'], brief('brief-001'));
  assert.ok(outputs.youtube.title.length <= 100);
  assert.ok(warnings.some((w) => w.startsWith('youtube: title truncated')));
});

test('hashtags are cleaned, de-duplicated and capped per platform', () => {
  const { outputs } = parseCaptionResponse(mocks['brief-001'], brief('brief-001'));
  assert.deepEqual(outputs.youtube.hashtags, ['#realestate', '#investing', '#realestatetips']);
  const ig = parseCaptionResponse(mocks['brief-002'], brief('brief-002')).outputs.instagram;
  assert.equal(ig.hashtags.length, CAPTION_CONFIG.platforms.instagram.hashtagsMax);
});

test('AI-visuals disclosure is appended and flagged for the platform label', () => {
  const { outputs } = parseCaptionResponse(mocks['brief-001'], brief('brief-001'));
  assert.ok(outputs.tiktok.caption.endsWith('Made with AI-generated visuals.'));
  assert.equal(outputs.tiktok.requires_platform_ai_label, true);
});

test('affiliate disclosure uses the brief’s exact wording', () => {
  const { outputs } = parseCaptionResponse(mocks['brief-002'], brief('brief-002'));
  assert.ok(outputs.instagram.caption.endsWith('As an Amazon Associate I earn from qualifying purchases.'));
  assert.ok(outputs.youtube.caption.endsWith('As an Amazon Associate I earn from qualifying purchases.'));
});

test('disclosure survives even when the caption must be cut to fit', () => {
  const b = { ...brief('brief-002'), platforms: ['instagram'] };
  const huge = JSON.stringify({ instagram: { title: '', caption: 'word '.repeat(3000), hashtags: ['a'] } });
  const { outputs, warnings } = parseCaptionResponse(huge, b);
  assert.ok(outputs.instagram.caption.length <= CAPTION_CONFIG.platforms.instagram.captionMax);
  assert.ok(outputs.instagram.caption.endsWith('As an Amazon Associate I earn from qualifying purchases.'));
  assert.ok(warnings.some((w) => w.includes('caption truncated')));
});

test('no disclosure is added when none applies', () => {
  const { outputs } = parseCaptionResponse(mocks['brief-003'], brief('brief-003'));
  assert.ok(outputs.linkedin.caption.endsWith('#sales'));
});

test('prompt states the JSON contract and every requested platform limit', () => {
  const { system, user } = buildCaptionPrompt(brief('brief-001'));
  assert.match(system, /Return ONLY a JSON object/);
  assert.match(system, /Never invent statistics/);
  assert.match(user, /youtube: title ≤ 100 chars/);
  assert.match(user, /tiktok: caption ≤ 2200 chars/);
});

test('missing JSON throws a clear error', () => {
  assert.throws(() => extractJsonObject('Sorry, I cannot help with that.'), /no JSON object/);
});

for (const item of invalid.briefs) {
  test(`rejects invalid brief: ${item.case}`, () => {
    const r = normalizeBrief(item.payload);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes(item.expect_error)), r.errors.join('; '));
  });
}

test('prototype keys are not platforms ("constructor", "__proto__")', () => {
  for (const platform of ['constructor', '__proto__', 'toString']) {
    const r = normalizeBrief({ topic: 'x', video_summary: 'y', platforms: [platform, 'youtube'] });
    assert.equal(r.ok, false);
    assert.deepEqual(r.brief.platforms, ['youtube']);
    assert.ok(r.errors.includes(`unsupported platforms: ${platform.toLowerCase()}`));
  }
});
