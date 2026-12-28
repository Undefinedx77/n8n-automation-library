// build-workflows.mjs — generates the n8n workflow templates in workflows/.
// Each Code node embeds the tested modules from logic/ (imports and `export`
// keywords stripped), so the workflow logic is byte-for-byte the logic the tests cover.
//
// Sanitized by construction: no workflow id, no webhookId, no credentials block, no
// instance metadata, no pinned data, no real URLs. Persistence and alert nodes ship
// disabled until you connect your own accounts.
//
// Run: node scripts/build-workflows.mjs           (write workflows/)
//      node scripts/build-workflows.mjs --check   (exit 1 if workflows/ differs from what the logic generates)

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

/** @typedef {[number, number]} Position */
/**
 * @typedef {object} N8nNode
 * @property {Record<string, unknown>} parameters
 * @property {string} id
 * @property {string} name
 * @property {string} type
 * @property {number} typeVersion
 * @property {Position} position
 * @property {boolean} [disabled]
 * @property {string} [onError]
 */
/** @typedef {{ node: string, type: string, index: number }} Link */
/** @typedef {Record<string, Record<string, Link[][]>>} Connections */

const root = new URL('../', import.meta.url);
/** @param {string} file */
const source = (file) =>
  readFileSync(new URL(`logic/${file}`, root), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, '');
/** @param {string[]} files @param {string} adapter */
const bundle = (files, adapter) =>
  [
    '// Generated from logic/ by scripts/build-workflows.mjs. Edit the modules, not this node.',
    ...files.map((f) => `// ===== ${f} =====\n${source(f).trim()}`),
    `// ===== n8n adapter =====\n${adapter.trim()}`,
  ].join('\n\n');

const SETTINGS = {
  executionOrder: 'v1',
  saveDataSuccessExecution: 'none', // successful runs hold lead and seller data; don't keep them
  saveDataErrorExecution: 'all',
  saveManualExecutions: true,
  callerPolicy: 'workflowsFromSameOwner',
};

/** @param {string} name @param {N8nNode[]} nodes @param {Connections} connections */
function workflow(name, nodes, connections) {
  return { name, nodes, connections, active: false, settings: SETTINGS };
}

let counter = 0;
/**
 * @param {string} name @param {string} type @param {number} typeVersion @param {Position} position
 * @param {Record<string, unknown>} parameters @param {{ disabled?: boolean, onError?: string }} [extra]
 * @returns {N8nNode}
 */
function node(name, type, typeVersion, position, parameters, extra = {}) {
  counter += 1;
  return { parameters, id: `node-${String(counter).padStart(2, '0')}`, name, type, typeVersion, position, ...extra };
}
const resetIds = () => { counter = 0; };

/** @param {string} name @param {string} path @param {Position} position */
const webhook = (name, path, position) =>
  node(name, 'n8n-nodes-base.webhook', 2, position, {
    httpMethod: 'POST',
    path,
    authentication: 'headerAuth',
    responseMode: 'responseNode',
    options: {},
  });

/** @param {string} name @param {Position} position @param {string} jsCode */
const code = (name, position, jsCode) =>
  node(name, 'n8n-nodes-base.code', 2, position, { mode: 'runOnceForEachItem', jsCode });

/** @param {string} name @param {Position} position @param {string} leftValue */
const ifTrue = (name, position, leftValue) =>
  node(name, 'n8n-nodes-base.if', 2, position, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
      conditions: [{ id: 'condition-1', leftValue, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      combinator: 'and',
    },
    options: {},
  });

/** @param {string} name @param {Position} position @param {number} responseCode */
const respond = (name, position, responseCode) =>
  node(name, 'n8n-nodes-base.respondToWebhook', 1.1, position, { respondWith: 'firstIncomingItem', options: { responseCode } });

/** @param {string} name @param {Position} position @param {string} content */
const sticky = (name, position, content, width = 420, height = 360) =>
  node(name, 'n8n-nodes-base.stickyNote', 1, position, { content, width, height, color: 7 });

/** @param {string} name @param {Position} position */
const chatModel = (name, position) =>
  node(name, '@n8n/n8n-nodes-langchain.lmChatOpenAi', 1.2, position, {
    model: { __rl: true, mode: 'list', value: 'gpt-4o-mini' },
    options: { temperature: 0.4, maxTokens: 500 },
  });

/** @param {string} name @param {Position} position @param {string} text @param {string} systemMessage */
const llmChain = (name, position, text, systemMessage) =>
  node(name, '@n8n/n8n-nodes-langchain.chainLlm', 1.4, position, {
    promptType: 'define',
    text,
    messages: { messageValues: [{ message: systemMessage }] },
  }, { onError: 'continueRegularOutput' });

/** @param {string} name @param {Position} position @param {string} title @param {Record<string, string>[]} properties */
const notionCreate = (name, position, title, properties) =>
  node(name, 'n8n-nodes-base.notion', 2.2, position, {
    resource: 'databasePage',
    databaseId: { __rl: true, value: '', mode: 'id' },
    title,
    propertiesUi: { propertyValues: properties },
    options: {},
  }, { disabled: true });

/** @param {string} name @param {Position} position @param {string} jsonBody */
const httpAlert = (name, position, jsonBody) =>
  node(name, 'n8n-nodes-base.httpRequest', 4.2, position, {
    method: 'POST',
    url: 'https://hooks.example.com/replace-me',
    sendBody: true,
    specifyBody: 'json',
    jsonBody,
    options: { timeout: 10000 },
  }, { disabled: true });

/** @param {string} to @returns {Link} */
const link = (to, index = 0) => ({ node: to, type: 'main', index });

// ---------------------------------------------------------------- Deal Finder
function dealFinder() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 60], [
      '## Deal Finder & Scorer (reference)',
      'Rebuilt from the June 2026 design docs. Not an export of the original.',
      '',
      '**Setup**',
      '1. **Deal Intake → Authentication:** create a *Header Auth* credential. Use a header name such as `x-api-key` and a fresh random value (`openssl rand -hex 32`).',
      '2. **OpenAI Chat Model:** choose your credential and a current small model, or swap in the Google Gemini chat model for the free tier.',
      '3. **Save to Deal Pipeline** ships **disabled**. Connect a Notion credential, paste your database ID (columns in examples/data-model/schemas.json), then enable it. Google Sheets works too.',
      '',
      'Scoring is deterministic code (0–15, PRIORITY at 8+). The model only drafts outreach, and drafts are never sent automatically.',
    ].join('\n'), 440, 420),
    webhook('Deal Intake', 'deal-finder', [80, 300]),
    code('Validate & Score', [320, 300], bundle(['shared.mjs', 'deal-scoring.mjs', 'offer-calculator.mjs'], `
// One webhook call = one item. Body is the deal payload (see examples/sample-data/deals.sample.json).
const body = $json.body ?? $json;
const { ok, deal, errors } = normalizeDeal(body);
if (!ok) return { json: { ok: false, status: 400, errors } };
const result = scoreDeal(deal);
// Offer math runs inline for PRIORITY deals: same answer as the Offer Calculator webhook,
// one execution instead of two.
const offer = result.priority ? calculateOffer(deal) : null;
return { json: { ok: true, status: 200, deal, ...result, offer } };
`)),
    ifTrue('Valid Payload?', [560, 300], '={{ $json.ok }}'),
    respond('Reject 400', [800, 480], 400),
    ifTrue('Priority Deal?', [800, 220], '={{ $json.priority }}'),
    llmChain('Draft Seller Outreach', [1040, 80],
      '={{ "Property: " + $json.deal.address + "\\nListing description: " + $json.deal.listing_description + "\\nDays on market: " + $json.deal.days_on_market + "\\nPrice reductions: " + $json.deal.price_reductions }}',
      [
        'You draft a short first-contact message from a local real estate investor to a property owner or their listing agent.',
        'Rules:',
        '- Plain, human, respectful. No pressure and no invented urgency.',
        '- Mention one specific detail from the listing. Never invent facts about the property.',
        '- Be accurate about who is writing: a real estate investor who buys directly and may close with a partner or assign the purchase contract to another buyer.',
        '- Do not quote a price. Do not give legal, tax or financial advice.',
        '- 120 words maximum. Sign off with {{operator_name}} and {{operator_phone}} exactly as written.',
        'Return only the message text.',
      ].join('\n')),
    chatModel('OpenAI Chat Model', [1040, 300]),
    code('Attach Outreach Draft', [1300, 80], `
// The model may be unavailable (no credential, quota, outage). The chain node is set to
// "continue on error", so fall back to a plain template instead of failing the webhook.
const scored = $('Validate & Score').first().json; // single item per webhook call
const text = typeof $json.text === 'string' ? $json.text.trim() : '';
const fallback = [
  "Hi, I'm {{operator_name}}, a local real estate investor.",
  \`I saw \${scored.deal.address} and would like to talk about a possible cash purchase.\`,
  'I buy directly and may close with a partner or assign my purchase contract to another buyer.',
  'If you are open to a conversation, you can reach me at {{operator_phone}}.',
].join(' ');
return {
  json: {
    ...scored,
    outreach_draft: text || fallback,
    outreach_source: text ? 'llm' : 'template_fallback',
    outreach_status: 'draft: review before sending',
  },
};
`),
    respond('Respond Scored', [1560, 220], 200),
    notionCreate('Save to Deal Pipeline', [1560, 420], '={{ $json.deal.address }}', [
      { key: 'ZIP|rich_text', textContent: '={{ $json.deal.zip_code }}' },
      { key: 'Listed Price|number', numberValue: '={{ $json.deal.listed_price }}' },
      { key: 'Score|number', numberValue: '={{ $json.score }}' },
      { key: 'Tier|select', selectValue: '={{ $json.tier }}' },
      { key: 'MAO|number', numberValue: '={{ $json.offer ? $json.offer.mao : 0 }}' },
      { key: 'Suggested Offer|number', numberValue: '={{ $json.offer ? $json.offer.suggested_offer : 0 }}' },
      { key: 'Listing URL|url', urlValue: '={{ $json.deal.property_url }}' },
    ]),
  ];
  const connections = {
    'Deal Intake': { main: [[link('Validate & Score')]] },
    'Validate & Score': { main: [[link('Valid Payload?')]] },
    'Valid Payload?': { main: [[link('Priority Deal?')], [link('Reject 400')]] },
    'Priority Deal?': { main: [[link('Draft Seller Outreach')], [link('Respond Scored'), link('Save to Deal Pipeline')]] },
    'Draft Seller Outreach': { main: [[link('Attach Outreach Draft')]] },
    'OpenAI Chat Model': { ai_languageModel: [[{ node: 'Draft Seller Outreach', type: 'ai_languageModel', index: 0 }]] },
    'Attach Outreach Draft': { main: [[link('Respond Scored'), link('Save to Deal Pipeline')]] },
  };
  return workflow('RE | Deal Finder & Scorer (reference)', nodes, connections);
}

// ---------------------------------------------------------------- Offer Calculator
function offerCalculator() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 60], [
      '## Offer Calculator (reference)',
      '`MAO = ARV × 0.70 − repairs − assignment fee`',
      '`Suggested offer = MAO × 0.95`, rounded down. Never above MAO.',
      '',
      'ARV comes from (in order) a provided `arv`, `comp_price_per_sqft × sqft`, or the neighborhood median. The median is flagged low confidence.',
      '',
      '**Setup:** add a Header Auth credential to **Offer Request**.',
    ].join('\n'), 420, 300),
    webhook('Offer Request', 'offer-calc', [80, 300]),
    code('Calculate Offer', [320, 300], bundle(['shared.mjs', 'deal-scoring.mjs', 'offer-calculator.mjs'], `
const body = $json.body ?? $json;
const { ok, deal, errors } = normalizeDeal(body);
if (!ok) return { json: { ok: false, status: 400, errors } };
return { json: { ok: true, status: 200, address: deal.address, ...calculateOffer(deal) } };
`)),
    ifTrue('Valid Payload?', [560, 300], '={{ $json.ok }}'),
    respond('Respond Offer', [800, 220], 200),
    respond('Reject 400', [800, 400], 400),
  ];
  const connections = {
    'Offer Request': { main: [[link('Calculate Offer')]] },
    'Calculate Offer': { main: [[link('Valid Payload?')]] },
    'Valid Payload?': { main: [[link('Respond Offer')], [link('Reject 400')]] },
  };
  return workflow('RE | Offer Calculator (reference)', nodes, connections);
}

// ---------------------------------------------------------------- Buyer Matcher
function buyerMatcher() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 60], [
      '## Buyer Matcher (reference)',
      'POST `{ "deal": {...}, "buyers": [...], "top": 5 }`',
      '',
      'Hard filters decide eligibility: active, ZIP, price, rehab tolerance, beds. A 0–100 fit score ranks what is left, and every rejected buyer comes back with a reason.',
      '',
      '**Setup:** add a Header Auth credential to **Match Request**. To load buyers from a database instead of the request, add a "get many" node (Notion or Sheets) before **Match Buyers** and pass its rows in as `buyers`.',
    ].join('\n'), 420, 340),
    webhook('Match Request', 'match-buyers', [80, 300]),
    code('Match Buyers', [320, 300], bundle(['shared.mjs', 'deal-scoring.mjs', 'offer-calculator.mjs', 'buyer-matching.mjs'], `
const body = $json.body ?? $json;
const { ok, deal, errors } = normalizeDeal(body.deal);
if (!ok) return { json: { ok: false, status: 400, errors } };
if (!Array.isArray(body.buyers) || body.buyers.length === 0) {
  return { json: { ok: false, status: 400, errors: ['buyers must be a non-empty array (load them from your Buyers List)'] } };
}
const offer = calculateOffer(deal);
const top = Number.isInteger(body.top) && body.top > 0 ? Math.min(body.top, 25) : undefined;
return { json: { ok: true, status: 200, address: deal.address, offer, ...matchBuyers(deal, offer, body.buyers, { top }) } };
`)),
    ifTrue('Valid Payload?', [560, 300], '={{ $json.ok }}'),
    respond('Respond Matches', [800, 220], 200),
    respond('Reject 400', [800, 400], 400),
  ];
  const connections = {
    'Match Request': { main: [[link('Match Buyers')]] },
    'Match Buyers': { main: [[link('Valid Payload?')]] },
    'Valid Payload?': { main: [[link('Respond Matches')], [link('Reject 400')]] },
  };
  return workflow('RE | Buyer Matcher (reference)', nodes, connections);
}

// ---------------------------------------------------------------- Lead Scorer
function leadScorer() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 60], [
      '## B2B Lead Scorer (reference)',
      'Industry rubric as data (`LEAD_RUBRICS` in the Code node). The sample rubric is physical security services: 0–20, HOT at 16+, WARM at 10–15, COLD at 9 or below.',
      '',
      '**Setup**',
      '1. Add a Header Auth credential to **Lead Intake**.',
      '2. **Save to Lead Pipeline** and **Alert: HOT Lead** ship **disabled**. Connect your own Notion database and alert webhook (Slack, Discord, email relay), then enable them.',
      '',
      'Outreach that follows must honor CAN-SPAM: real sender identity, a postal address, and a working opt-out.',
    ].join('\n'), 440, 380),
    webhook('Lead Intake', 'score-lead', [80, 300]),
    code('Validate & Score Lead', [320, 300], bundle(['shared.mjs', 'lead-scoring.mjs'], `
const body = $json.body ?? $json;
// Own keys only: "constructor" or "__proto__" must not select a rubric.
const rubricId = typeof body.rubric === 'string' && Object.hasOwn(LEAD_RUBRICS, body.rubric) ? body.rubric : 'security-services';
const { ok, lead, errors, warnings } = normalizeLead(body, rubricId);
if (!ok) return { json: { ok: false, status: 400, errors } };
const result = scoreLead(lead, rubricId);
return { json: { ok: true, status: 200, lead, warnings, ...result, hot: result.tier === 'HOT' } };
`)),
    ifTrue('Valid Payload?', [560, 300], '={{ $json.ok }}'),
    respond('Respond Scored', [800, 160], 200),
    notionCreate('Save to Lead Pipeline', [800, 320], '={{ $json.lead.company }}', [
      { key: 'Vertical|select', selectValue: '={{ $json.lead.vertical }}' },
      { key: 'Score|number', numberValue: '={{ $json.score }}' },
      { key: 'Tier|select', selectValue: '={{ $json.tier }}' },
      { key: 'Next Action|rich_text', textContent: '={{ $json.next_action }}' },
      { key: 'Email|email', emailValue: '={{ $json.lead.email || "" }}' },
    ]),
    ifTrue('HOT Lead?', [800, 480], '={{ $json.hot }}'),
    httpAlert('Alert: HOT Lead', [1040, 480], '={{ JSON.stringify({ text: "HOT lead: " + $json.lead.company + " (" + $json.score + "/20). " + $json.next_action + "." }) }}'),
    respond('Reject 400', [800, 640], 400),
  ];
  const connections = {
    'Lead Intake': { main: [[link('Validate & Score Lead')]] },
    'Validate & Score Lead': { main: [[link('Valid Payload?')]] },
    'Valid Payload?': { main: [[link('Respond Scored'), link('Save to Lead Pipeline'), link('HOT Lead?')], [link('Reject 400')]] },
    'HOT Lead?': { main: [[link('Alert: HOT Lead')], []] },
  };
  return workflow('B2B | Lead Scorer (reference)', nodes, connections);
}

// ---------------------------------------------------------------- Content Captions
function contentCaptions() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 60], [
      '## Content Caption Writer (reference)',
      'Brief in, platform-ready titles and captions out.',
      '',
      'Code owns everything that must be exact: the JSON contract, platform limits, hashtag cleanup, and AI and affiliate disclosures. It also strips the markdown code fences that broke the June version.',
      '',
      '**Setup:** add a Header Auth credential to **Content Brief** and a model credential to **OpenAI Chat Model** (or swap in Gemini). Check the platform limits in `CAPTION_CONFIG` against each platform’s current rules.',
    ].join('\n'), 440, 360),
    webhook('Content Brief', 'content-captions', [80, 300]),
    code('Validate & Build Prompt', [320, 300], bundle(['shared.mjs', 'content-captions.mjs'], `
const body = $json.body ?? $json;
const { ok, brief, errors } = normalizeBrief(body);
if (!ok) return { json: { ok: false, status: 400, errors } };
return { json: { ok: true, brief, prompt: buildCaptionPrompt(brief) } };
`)),
    ifTrue('Valid Brief?', [560, 300], '={{ $json.ok }}'),
    llmChain('Write Captions', [800, 160], '={{ $json.prompt.user }}', '={{ $json.prompt.system }}'),
    chatModel('OpenAI Chat Model', [800, 380]),
    code('Parse & Enforce Limits', [1060, 160], bundle(['shared.mjs', 'content-captions.mjs'], `
const prior = $('Validate & Build Prompt').first().json; // single item per webhook call
try {
  const { outputs, warnings } = parseCaptionResponse($json.text, prior.brief);
  return { json: { ok: true, status: 200, outputs, warnings } };
} catch (error) {
  return { json: { ok: false, status: 502, errors: [\`caption model output unusable: \${error.message}\`] } };
}
`)),
    ifTrue('Parsed?', [1300, 160], '={{ $json.ok }}'),
    respond('Respond Captions', [1540, 80], 200),
    respond('Model Error 502', [1540, 260], 502),
    respond('Reject 400', [800, 560], 400),
  ];
  const connections = {
    'Content Brief': { main: [[link('Validate & Build Prompt')]] },
    'Validate & Build Prompt': { main: [[link('Valid Brief?')]] },
    'Valid Brief?': { main: [[link('Write Captions')], [link('Reject 400')]] },
    'OpenAI Chat Model': { ai_languageModel: [[{ node: 'Write Captions', type: 'ai_languageModel', index: 0 }]] },
    'Write Captions': { main: [[link('Parse & Enforce Limits')]] },
    'Parse & Enforce Limits': { main: [[link('Parsed?')]] },
    'Parsed?': { main: [[link('Respond Captions')], [link('Model Error 502')]] },
  };
  return workflow('Content | Caption Writer (reference)', nodes, connections);
}

// ---------------------------------------------------------------- Error Notifier
function errorNotifier() {
  resetIds();
  const nodes = [
    sticky('About this workflow', [-420, 40], [
      '## Error Notifier (reference)',
      'Set this as the **Error Workflow** in each workflow’s settings.',
      '',
      'The alert carries the workflow name, the failing node, a truncated error message and the execution link. No payload data goes out, so lead and seller details never leave n8n.',
      '',
      '**Setup:** **Send Alert** ships **disabled**. Point it at your Slack, Discord or email-relay webhook, then enable it.',
    ].join('\n'), 420, 320),
    node('On Workflow Error', 'n8n-nodes-base.errorTrigger', 1, [80, 300], {}),
    code('Format Alert', [320, 300], `
// Every field is optional. The June notifier printed "undefined" when one was missing.
const execution = $json.execution || {};
const wf = $json.workflow || {};
const message = String((execution.error && execution.error.message) || 'Unknown error').slice(0, 300);
const workflowName = wf.name || 'unknown workflow';
const nodeName = execution.lastNodeExecuted || 'unknown node';
return {
  json: {
    text: \`n8n error in "\${workflowName}" at "\${nodeName}": \${message}\`,
    workflow: workflowName,
    node: nodeName,
    execution_url: execution.url || null,
    at: new Date().toISOString(),
  },
};
`),
    httpAlert('Send Alert', [560, 300], '={{ JSON.stringify({ text: $json.text + ($json.execution_url ? "\\n" + $json.execution_url : "") }) }}'),
  ];
  const connections = {
    'On Workflow Error': { main: [[link('Format Alert')]] },
    'Format Alert': { main: [[link('Send Alert')]] },
  };
  return workflow('Ops | Error Notifier (reference)', nodes, connections);
}

const outputs = {
  're-deal-finder.json': dealFinder(),
  're-offer-calculator.json': offerCalculator(),
  're-buyer-matcher.json': buyerMatcher(),
  'b2b-lead-scorer.json': leadScorer(),
  'content-caption-writer.json': contentCaptions(),
  'ops-error-notifier.json': errorNotifier(),
};

/** @param {ReturnType<typeof workflow>} wf */
const render = (wf) => `${JSON.stringify(wf, null, 2)}\n`;

if (process.argv.includes('--check')) {
  const stale = Object.entries(outputs).filter(([file, wf]) => {
    const path = new URL(`workflows/${file}`, root);
    return !existsSync(path) || readFileSync(path, 'utf8') !== render(wf);
  });
  if (stale.length) {
    console.error(`FAIL: workflows/ is out of date with logic/: ${stale.map(([f]) => f).join(', ')}. Run npm run build and commit the result.`);
    process.exit(1);
  }
  console.log(`OK: all ${Object.keys(outputs).length} workflows match what logic/ generates`);
} else {
  mkdirSync(new URL('workflows/', root), { recursive: true });
  for (const [file, wf] of Object.entries(outputs)) {
    writeFileSync(new URL(`workflows/${file}`, root), render(wf));
    console.log(`${file.padEnd(30)} ${wf.nodes.length} nodes`);
  }
}
