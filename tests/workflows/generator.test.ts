// The generator is the link between tested code and shipped workflows. These tests prove that
// link holds: the committed workflows are exactly what logic/ generates, and drift is caught.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GOLDEN_SHA256 = 'e241b7d222cdb9d269238ec0c04e07307984f516d92b534265db84517d93df1b'; // scan:allow (public file hash)
interface Wf {
  nodes: { name: string; type: string; parameters: { jsCode?: string } }[];
}
const workflows = readdirSync(join(ROOT, 'workflows')).filter((f) => f.endsWith('.json'));
const load = (f: string) => JSON.parse(readFileSync(join(ROOT, 'workflows', f), 'utf8')) as Wf;
const temps: string[] = [];
afterEach(() => temps.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function scratchCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), 'n8n-gen-'));
  temps.push(dir);
  for (const sub of ['logic', 'scripts', 'workflows']) cpSync(join(ROOT, sub), join(dir, sub), { recursive: true });
  return dir;
}
const gen = (dir: string, ...args: string[]) => spawnSync(process.execPath, [join(dir, 'scripts/build-workflows.mjs'), ...args], { encoding: 'utf8' });

describe('generator', () => {
  it('the committed workflows are exactly what logic/ generates', () => {
    expect(execFileSync(process.execPath, [join(ROOT, 'scripts/build-workflows.mjs'), '--check'], { encoding: 'utf8' })).toContain('OK: all 6 workflows');
  });

  it('--check fails when a logic module changes without a rebuild, and passes after one', () => {
    const dir = scratchCopy();
    const file = join(dir, 'logic/lead-scoring.mjs');
    writeFileSync(file, readFileSync(file, 'utf8').replace("next_action: rubric.nextActions[tier],", "next_action: rubric.nextActions[tier] + '!',"));
    const stale = gen(dir, '--check');
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain('b2b-lead-scorer.json');
    expect(stale.stderr).not.toContain('re-deal-finder.json');
    expect(gen(dir).status).toBe(0);
    expect(gen(dir, '--check').status).toBe(0);
  });

  it('every embedded module in every Code node is the logic/ source, imports and export keywords removed', () => {
    let embedded = 0;
    for (const f of workflows) {
      for (const node of load(f).nodes.filter((n) => n.type === 'n8n-nodes-base.code')) {
        const code = node.parameters.jsCode ?? '';
        for (const [, module, body] of code.matchAll(/\/\/ ===== ([a-z-]+\.mjs) =====\n([\s\S]*?)(?=\n\n\/\/ ===== )/g)) {
          const source = readFileSync(join(ROOT, 'logic', module as string), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '').trim();
          expect(body, `${f} > ${node.name} > ${module}`).toBe(source);
          embedded += 1;
        }
      }
    }
    // deal finder 3 + offer calculator 3 + buyer matcher 4 + lead scorer 2 + caption writer 2 × 2
    expect(embedded).toBe(16);
  });

  it('is deterministic: the same input gives byte-identical output', () => {
    const dir = scratchCopy();
    gen(dir);
    const first = workflows.map((f) => readFileSync(join(dir, 'workflows', f), 'utf8'));
    gen(dir);
    expect(workflows.map((f) => readFileSync(join(dir, 'workflows', f), 'utf8'))).toEqual(first);
  });

  it('the golden results file is the unmodified reference copy', () => {
    const bytes = readFileSync(join(ROOT, 'examples/sample-data/expected-results.json'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(GOLDEN_SHA256);
  });
});
