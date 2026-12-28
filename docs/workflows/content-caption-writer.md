# Content | Caption Writer

**File:** [`workflows/content-caption-writer.json`](../../workflows/content-caption-writer.json) · **Trigger:** `POST /webhook/content-captions` · **Logic:** `shared.mjs`, `content-captions.mjs`

Turns a content brief into platform-ready titles and captions. The model writes the words; code owns everything that has to be exact.

```mermaid
flowchart LR
  W[Content Brief<br/>webhook + Header Auth] --> B[Validate & Build Prompt<br/>Code]
  B --> Q{Valid Brief?}
  Q -- no --> R4[Reject 400]
  Q -- yes --> L[Write Captions<br/>LLM chain]
  M[OpenAI Chat Model] -.-> L
  L --> P[Parse & Enforce Limits<br/>Code]
  P --> Q2{Parsed?}
  Q2 -- yes --> OK[Respond Captions]
  Q2 -- no --> E[Model Error 502]
```

## Request

One brief, as in [`examples/sample-data/content-briefs.sample.json`](../../examples/sample-data/content-briefs.sample.json): topic or title, `video_summary`, `platforms` (youtube, tiktok, instagram, linkedin), and the `ai_generated_visuals` / `contains_affiliate_links` flags.

## Response (first sample brief, with the canned model reply in `mock-llm-responses.json`)

That reply is wrapped in a markdown code fence and has a 118-character YouTube title.

```json
{ "ok": true, "status": 200,
  "outputs": {
    "youtube": { "title": "3 Listing Signals That Point to a Motivated Seller, and Why None of Them Is Enough on Its Own…", "…": "…" },
    "tiktok": { "title": "", "caption": "3 listing signals every new investor should know. Part two covers the math.\n\n#realestate #investing #househunting\n\nMade with AI-generated visuals.", "requires_platform_ai_label": true } },
  "warnings": ["youtube: title truncated to 100 chars"] }
```

## Design notes

- **Fences and stray prose are stripped** before parsing; output with no usable JSON gets `502`, not a half-empty response.
- **Limits are enforced in code**, and disclosures (AI visuals, affiliate links) are appended *inside* the limit, so truncation can never cut them off.
- **Hashtags** lose spaces and `#`, are de-duplicated and capped per platform.
- `requires_platform_ai_label` tells whoever uploads to set the platform's own AI label.
- The limits in `CAPTION_CONFIG` are conservative defaults. Check them against each platform's current rules.

## Setup

Add a Header Auth credential to **Content Brief** and a model credential to **OpenAI Chat Model**, or swap in another chat model node.
