// demo.mjs — runs each workflow's main Code node on one sample payload, the way n8n would
// after a webhook call, and prints the response it would send. No n8n instance, no keys.
// Run: npm run demo

import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
/** @param {string} p @returns {any} */
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

/** @param {string} file @param {string} name @param {unknown} body @returns {Promise<any>} */
async function runNode(file, name, body) {
  /** @type {{ nodes: { name: string, parameters: { jsCode: string } }[] }} */
  const wf = read(`workflows/${file}`);
  const node = wf.nodes.find((n) => n.name === name);
  if (!node) throw new Error(`${file}: no node "${name}"`);
  const fn = new vm.Script(`(async ($json, $) => {\n${node.parameters.jsCode}\n})`).runInContext(vm.createContext({}));
  return (await fn({ headers: {}, params: {}, query: {}, body }, () => ({}))).json;
}

const deal = read('examples/sample-data/deals.sample.json')[0];
const buyers = read('examples/sample-data/buyers.sample.json');
const lead = read('examples/sample-data/leads.sample.json')[0];
const brief = read('examples/sample-data/content-briefs.sample.json')[0];

const scored = await runNode('re-deal-finder.json', 'Validate & Score', deal);
console.log(`Deal Finder     POST /webhook/deal-finder    ${scored.deal.address}: ${scored.score}/${scored.max_score} ${scored.tier}, MAO $${scored.offer.mao.toLocaleString('en-US')}`);
const offer = await runNode('re-offer-calculator.json', 'Calculate Offer', deal);
console.log(`Offer Calc      POST /webhook/offer-calc     suggested offer $${offer.suggested_offer.toLocaleString('en-US')} (${offer.recommendation.split(' —')[0]})`);
const matched = await runNode('re-buyer-matcher.json', 'Match Buyers', { deal, buyers, top: 3 });
console.log(`Buyer Matcher   POST /webhook/match-buyers   ${matched.total_eligible} eligible, top: ${matched.matches.map((/** @type {{ buyer_id: string, fit_score: number }} */ m) => `${m.buyer_id} (${m.fit_score})`).join(', ')}`);
const scoredLead = await runNode('b2b-lead-scorer.json', 'Validate & Score Lead', lead);
console.log(`Lead Scorer     POST /webhook/score-lead     ${scoredLead.lead.company}: ${scoredLead.score}/${scoredLead.max_score} ${scoredLead.tier}, "${scoredLead.next_action}"`);
const prompt = await runNode('content-caption-writer.json', 'Validate & Build Prompt', brief);
console.log(`Caption Writer  POST /webhook/content-captions  prompt built for ${prompt.brief.platforms.join(' + ')} (${prompt.prompt.system.split('\n').length}-line system prompt)`);
const bad = await runNode('b2b-lead-scorer.json', 'Validate & Score Lead', { company: '', vertical: 'Self Storage' });
console.log(`Invalid lead    → ${bad.status}: ${bad.errors.join('; ')}`);
console.log('\nSynthetic sample data. Each line is a Code node run in a sandbox, not a live n8n instance.');
