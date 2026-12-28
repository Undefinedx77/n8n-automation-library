// The checker is the CI gate for the workflows. Each test breaks one rule in a scratch copy
// and expects the checker to fail with a message that names the problem.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CHECKER = join(ROOT, 'scripts/check-workflows.mjs');
interface Node {
  name: string;
  type: string;
  parameters: Record<string, unknown> & { jsCode?: string };
  disabled?: boolean;
  credentials?: unknown;
}
interface Wf {
  nodes: Node[];
  connections: Record<string, unknown>;
  [key: string]: unknown;
}
const temps: string[] = [];
afterEach(() => temps.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Copy the workflows and samples, apply `mutate` to one workflow, run the checker on the copy. */
function checkWith(file: string, mutate: (wf: Wf) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'n8n-check-'));
  temps.push(dir);
  cpSync(join(ROOT, 'workflows'), join(dir, 'workflows'), { recursive: true });
  cpSync(join(ROOT, 'examples/sample-data'), join(dir, 'examples/sample-data'), { recursive: true });
  const path = join(dir, 'workflows', file);
  const wf = JSON.parse(readFileSync(path, 'utf8')) as Wf;
  mutate(wf);
  writeFileSync(path, JSON.stringify(wf));
  return spawnSync(process.execPath, [CHECKER, dir], { encoding: 'utf8' });
}
const nodeNamed = (wf: Wf, name: string) => wf.nodes.find((n) => n.name === name) as Node;

describe('workflow checker', () => {
  it('passes on the committed workflows: 322 checks', () => {
    const r = spawnSync(process.execPath, [CHECKER], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('OK: 322 checks passed across 6 workflows\n');
  });

  it.each([
    ['a credentials block', 'b2b-lead-scorer.json', (wf: Wf) => (nodeNamed(wf, 'Lead Intake').credentials = { httpHeaderAuth: { id: 'x' } }), 'credentials block present'],
    ['a webhook without auth', 'b2b-lead-scorer.json', (wf: Wf) => (nodeNamed(wf, 'Lead Intake').parameters['authentication'] = 'none'), 'has no authentication'],
    ['an external node shipped enabled', 'b2b-lead-scorer.json', (wf: Wf) => (nodeNamed(wf, 'Save to Lead Pipeline').disabled = false), 'must ship disabled'],
    ['a real URL', 'ops-error-notifier.json', (wf: Wf) => (nodeNamed(wf, 'Send Alert').parameters['url'] = 'https://hooks.slack.com/services/x'), 'unexpected URL host hooks.slack.com'],
    ['a workflow id left in', 're-offer-calculator.json', (wf: Wf) => (wf['id'] = 'abc'), 'top-level "id" must be stripped'],
    ['an active workflow', 're-offer-calculator.json', (wf: Wf) => (wf['active'] = true), 'must import inactive'],
    ['an unreachable node', 're-offer-calculator.json', (wf: Wf) => delete wf.connections['Calculate Offer'], 'is unreachable'],
    ['a connection to a missing node', 're-offer-calculator.json', (wf: Wf) => (wf.connections['Respond Offer'] = { main: [[{ node: 'Nowhere', type: 'main', index: 0 }]] }), 'connection to missing node "Nowhere"'],
  ])('fails on %s', (_case, file, mutate, message) => {
    const r = checkWith(file, mutate);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(message);
  });

  it('fails when a Code node drifts from the golden results (a rubric weight changed in the JSON)', () => {
    const r = checkWith('b2b-lead-scorer.json', (wf) => {
      const n = nodeNamed(wf, 'Validate & Score Lead');
      n.parameters.jsCode = (n.parameters.jsCode ?? '').replace("id: 'regulatory_mandate', label: 'Licensed or regulated premises with a security requirement', points: 4", "id: 'regulatory_mandate', label: 'Licensed or regulated premises with a security requirement', points: 5");
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('lead-scorer: Greenleaf Wellness Dispensary scored 17/HOT');
  });

  it('runs Code nodes without Node globals, as n8n does: require and process are not there', () => {
    for (const global of ["require('node:fs')", 'process.env']) {
      const r = checkWith('re-offer-calculator.json', (wf) => {
        const n = nodeNamed(wf, 'Calculate Offer');
        n.parameters.jsCode = `${global};\n${n.parameters.jsCode ?? ''}`;
      });
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/a Code node threw: .*(require|process)/);
    }
  });
});
