// check-workflows.mjs — verifies the n8n templates without needing an n8n instance.
//  1. Structure: unique names, every connection points at a real node, every node is
//     reachable from its trigger, webhooks require auth and respond via a node.
//  2. Sanitization: no workflow id, webhookId, credentials, instance metadata, pinned
//     data, or non-placeholder URLs.
//  3. Execution: every Code node is run against the sample data with n8n-style globals
//     ($json, $) and its output is compared with examples/sample-data/expected-results.json.
//     Each Code node runs in a fresh node:vm context with only $json and $, so code that
//     reaches for require, process or other Node globals (absent in n8n) fails here too.
//     vm is not a security boundary: run this only on workflows you trust, such as the ones
//     this repo generates.
// What this cannot prove: that a given n8n version accepts every parameter. Import once
// into n8n and open each node to confirm (see docs/IMPORT-CHECKLIST.md).
// Run: node scripts/check-workflows.mjs [repo-root]   (the root defaults to this repo)

import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = process.argv[2] ? pathToFileURL(`${process.argv[2].replace(/\/$/, '')}/`) : new URL('../', import.meta.url);
/** @typedef {{ parameters: Record<string, any>, name: string, type: string, disabled?: boolean }} N8nNode */
/** @typedef {{ name: string, nodes: N8nNode[], connections: Record<string, Record<string, { node: string }[][]>>, active: boolean }} Workflow */
/** @param {string} p @returns {any} */
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
/** @type {string[]} */
const failures = [];
let checks = 0;
/** @param {unknown} condition @param {string} message */
const check = (condition, message) => { checks += 1; if (!condition) failures.push(message); };

const ALLOWED_URL_HOSTS = ['hooks.example.com'];
const TRIGGERS = ['n8n-nodes-base.webhook', 'n8n-nodes-base.errorTrigger'];

/** @type {Record<string, Workflow>} */
const workflows = Object.fromEntries(
  readdirSync(new URL('workflows/', root)).filter((f) => f.endsWith('.json')).sort().map((f) => [f, read(`workflows/${f}`)]),
);

// ---------------------------------------------------------------- structure + sanitization
for (const [file, wf] of Object.entries(workflows)) {
  const names = wf.nodes.map((n) => n.name);
  check(new Set(names).size === names.length, `${file}: duplicate node names`);
  for (const key of ['id', 'versionId', 'meta', 'pinData', 'staticData', 'shared', 'homeProject']) {
    check(!(key in wf), `${file}: top-level "${key}" must be stripped`);
  }
  check(wf.active === false, `${file}: must import inactive`);

  const raw = JSON.stringify(wf);
  check(!/"credentials"\s*:/.test(raw), `${file}: credentials block present`);
  check(!/"webhookId"\s*:/.test(raw), `${file}: webhookId present`);
  check(!/instanceId/.test(raw), `${file}: instanceId present`);
  for (const url of raw.match(/https?:\/\/[^\s"\\)]+/g) || []) {
    const host = new URL(url).host;
    check(ALLOWED_URL_HOSTS.includes(host), `${file}: unexpected URL host ${host}`);
  }

  const byName = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  for (const [from, outputs] of Object.entries(wf.connections)) {
    check(Boolean(byName[from]), `${file}: connection from missing node "${from}"`);
    for (const branches of Object.values(outputs)) {
      for (const branch of branches) for (const target of branch) check(Boolean(byName[target.node]), `${file}: connection to missing node "${target.node}"`);
    }
  }

  // reachability: walk main connections from triggers; sub-nodes count as reached when they feed a reached node
  const reached = new Set(wf.nodes.filter((n) => TRIGGERS.includes(n.type)).map((n) => n.name));
  check(reached.size === 1, `${file}: expected exactly one trigger`);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [from, outputs] of Object.entries(wf.connections)) {
      for (const [type, branches] of Object.entries(outputs)) {
        for (const branch of branches) {
          for (const target of branch) {
            const forward = type === 'main' && reached.has(from) && !reached.has(target.node);
            const subNode = type !== 'main' && reached.has(target.node) && !reached.has(from);
            if (forward) { reached.add(target.node); grew = true; }
            if (subNode) { reached.add(from); grew = true; }
          }
        }
      }
    }
  }
  for (const n of wf.nodes) {
    if (n.type === 'n8n-nodes-base.stickyNote') continue;
    check(reached.has(n.name), `${file}: node "${n.name}" is unreachable`);
    if (n.type === 'n8n-nodes-base.webhook') {
      check(n.parameters.authentication === 'headerAuth', `${file}: webhook "${n.name}" has no authentication`);
      check(n.parameters.responseMode === 'responseNode', `${file}: webhook "${n.name}" must respond via a Respond node`);
    }
    if (['n8n-nodes-base.notion', 'n8n-nodes-base.httpRequest'].includes(n.type)) {
      check(n.disabled === true, `${file}: "${n.name}" talks to an external account and must ship disabled`);
    }
  }
  if (wf.nodes.some((n) => n.type === 'n8n-nodes-base.webhook')) {
    check(wf.nodes.some((n) => n.type === 'n8n-nodes-base.respondToWebhook'), `${file}: webhook without a Respond node`);
  }
}

// ---------------------------------------------------------------- Code node execution
/** @typedef {(json: unknown, $: (nodeName: string) => unknown) => Promise<any>} CodeFn */
/** @param {string} file @param {string} name @returns {CodeFn} */
function codeNode(file, name) {
  const n = workflows[file]?.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`${file}: no node "${name}"`);
  const script = new vm.Script(`(async ($json, $) => {\n${n.parameters.jsCode}\n})`, { filename: `${file} > ${name}` });
  return script.runInContext(vm.createContext({}), { timeout: 2000 });
}
/** @param {CodeFn} fn @param {unknown} json @param {Record<string, unknown>} [upstream] */
async function run(fn, json, upstream = {}) {
  /** @param {string} nodeName */
  const $ = (nodeName) => {
    if (!(nodeName in upstream)) throw new Error(`test harness: no upstream output for "${nodeName}"`);
    return { first: () => ({ json: upstream[nodeName] }), item: { json: upstream[nodeName] } };
  };
  const result = await fn(json, $);
  if (!result || typeof result !== 'object' || !('json' in result)) throw new Error('Code node must return { json }');
  return result.json;
}
/** @param {unknown} body */
const webhookItem = (body) => ({ headers: { 'content-type': 'application/json' }, params: {}, query: {}, body });

// A Code node that throws (for example because it uses require or process, which n8n's sandbox
// does not offer) ends the run with a readable failure instead of a stack trace.
try {
const expected = read('examples/sample-data/expected-results.json');
const deals = read('examples/sample-data/deals.sample.json');
const leads = read('examples/sample-data/leads.sample.json');
const buyers = read('examples/sample-data/buyers.sample.json');
const briefs = read('examples/sample-data/content-briefs.sample.json');
const mocks = read('examples/sample-data/mock-llm-responses.json');
const invalid = read('examples/sample-data/invalid-payloads.json');

// Deal Finder
const validateAndScore = codeNode('re-deal-finder.json', 'Validate & Score');
const attachDraft = codeNode('re-deal-finder.json', 'Attach Outreach Draft');
for (const [i, deal] of deals.entries()) {
  const out = await run(validateAndScore, webhookItem(deal));
  const want = expected.deals[i];
  check(out.ok === true && out.score === want.score && out.tier === want.tier, `deal-finder: ${want.address} scored ${out.score}/${out.tier}, expected ${want.score}/${want.tier}`);
  if (out.priority) {
    check(out.offer && out.offer.mao === want.mao && out.offer.suggested_offer === want.suggested_offer, `deal-finder: ${want.address} offer mismatch`);
    const withModel = await run(attachDraft, { text: '  Hello from the model.  ' }, { 'Validate & Score': out });
    check(withModel.outreach_draft === 'Hello from the model.' && withModel.outreach_source === 'llm', 'deal-finder: model draft not attached');
    const withoutModel = await run(attachDraft, { error: 'no credentials' }, { 'Validate & Score': out });
    check(withoutModel.outreach_source === 'template_fallback' && withoutModel.outreach_draft.includes(out.deal.address), 'deal-finder: fallback draft missing');
    check(/assign my purchase contract/.test(withoutModel.outreach_draft), 'deal-finder: fallback draft must disclose possible assignment');
    check(withoutModel.score === out.score, 'deal-finder: draft step lost the score');
  } else {
    check(out.offer === null, `deal-finder: non-priority deal ${want.address} should skip offer math`);
  }
}
for (const item of invalid.deals) {
  const out = await run(validateAndScore, webhookItem(item.payload));
  check(out.ok === false && out.status === 400, `deal-finder: invalid "${item.case}" not rejected`);
}

// Offer Calculator
const calc = codeNode('re-offer-calculator.json', 'Calculate Offer');
for (const [i, deal] of deals.entries()) {
  const out = await run(calc, webhookItem(deal));
  check(out.mao === expected.deals[i].mao && out.suggested_offer === expected.deals[i].suggested_offer, `offer-calc: ${expected.deals[i].address} mismatch`);
}

// Buyer Matcher
const match = codeNode('re-buyer-matcher.json', 'Match Buyers');
for (const [i, deal] of deals.entries()) {
  const out = await run(match, webhookItem({ deal, buyers, top: 3 }));
  const got = out.matches.map((/** @type {{ buyer_id: string, fit_score: number }} */ m) => `${m.buyer_id}:${m.fit_score}`).join(',');
  const want = expected.deals[i].top_buyers.map((/** @type {{ buyer_id: string, fit_score: number }} */ m) => `${m.buyer_id}:${m.fit_score}`).join(',');
  check(got === want, `buyer-matcher: ${expected.deals[i].address} got ${got}, expected ${want}`);
}
check((await run(match, webhookItem({ deal: deals[0] }))).status === 400, 'buyer-matcher: missing buyers not rejected');

// Lead Scorer
const scoreLeadNode = codeNode('b2b-lead-scorer.json', 'Validate & Score Lead');
for (const [i, lead] of leads.entries()) {
  const out = await run(scoreLeadNode, webhookItem(lead));
  check(out.score === expected.leads[i].score && out.tier === expected.leads[i].tier, `lead-scorer: ${lead.company} scored ${out.score}/${out.tier}`);
  check(out.hot === (out.tier === 'HOT'), `lead-scorer: hot flag wrong for ${lead.company}`);
}
for (const item of invalid.leads) {
  check((await run(scoreLeadNode, webhookItem(item.payload))).status === 400, `lead-scorer: invalid "${item.case}" not rejected`);
}
for (const rubric of ['constructor', '__proto__', 'toString', 'no-such-rubric']) {
  const out = await run(scoreLeadNode, webhookItem({ ...leads[0], rubric }));
  check(out.status === 200 && out.rubric === 'security-services', `lead-scorer: rubric "${rubric}" should fall back to security-services`);
}

// Content Captions
const buildPrompt = codeNode('content-caption-writer.json', 'Validate & Build Prompt');
const parse = codeNode('content-caption-writer.json', 'Parse & Enforce Limits');
for (const [i, brief] of briefs.entries()) {
  const prepared = await run(buildPrompt, webhookItem(brief));
  check(prepared.ok && prepared.prompt.system.includes('Return ONLY a JSON object'), `captions: ${brief.id} prompt not built`);
  const out = await run(parse, { text: mocks[brief.id] }, { 'Validate & Build Prompt': prepared });
  check(out.ok === true && JSON.stringify(Object.keys(out.outputs)) === JSON.stringify(expected.briefs[i].platforms), `captions: ${brief.id} parse mismatch`);
  check(JSON.stringify(out.warnings) === JSON.stringify(expected.briefs[i].warnings), `captions: ${brief.id} warnings mismatch`);
}
const prepared = await run(buildPrompt, webhookItem(briefs[0]));
const broken = await run(parse, { text: 'I cannot do that.' }, { 'Validate & Build Prompt': prepared });
check(broken.ok === false && broken.status === 502, 'captions: unusable model output should return 502');
for (const item of invalid.briefs) {
  check((await run(buildPrompt, webhookItem(item.payload))).status === 400, `captions: invalid "${item.case}" not rejected`);
}
for (const platform of ['constructor', '__proto__', 'hasOwnProperty']) {
  const out = await run(buildPrompt, webhookItem({ ...briefs[0], platforms: [platform] }));
  check(out.status === 400 && out.errors.some((/** @type {string} */ e) => e.includes(`unsupported platforms: ${platform.toLowerCase()}`)), `captions: platform "${platform}" should be rejected`);
}

// Error Notifier
const format = codeNode('ops-error-notifier.json', 'Format Alert');
const full = await run(format, { execution: { id: '1', url: 'https://n8n.example.com/execution/1', lastNodeExecuted: 'Validate & Score', error: { message: 'x'.repeat(1000) } }, workflow: { name: 'RE | Deal Finder & Scorer (reference)' } });
check(full.text.length < 450 && full.text.includes('Validate & Score'), 'error-notifier: message not truncated or node missing');
const empty = await run(format, {});
check(!/undefined/.test(empty.text), 'error-notifier: prints "undefined" when fields are missing');

} catch (error) {
  failures.push(`a Code node threw: ${error instanceof Error ? error.message : String(error)}`);
}

// ---------------------------------------------------------------- report
if (failures.length) {
  console.error(`FAIL: ${failures.length} of ${checks} checks failed`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`OK: ${checks} checks passed across ${Object.keys(workflows).length} workflows`);
