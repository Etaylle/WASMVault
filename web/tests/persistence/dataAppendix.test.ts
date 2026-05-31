import { describe, expect, it } from 'vitest';

import { buildDataAppendix } from '../../src/persistence/dataAppendix';
import { makeFakeSavedRun } from '../helpers/fakeRun';

describe('buildDataAppendix', () => {
  it('prepends a YAML frontmatter block with the expected keys', () => {
    const run = makeFakeSavedRun({ runId: 'run-alpha' });
    const md = buildDataAppendix([run], 1700000000000);
    const match = md.match(/^---\n([\s\S]*?)\n---/);
    expect(match).not.toBeNull();
    const yaml = match![1]!;
    expect(yaml).toContain('schemaVersion: 1');
    expect(yaml).toContain('generatedAt: "2023-11-14T22:13:20.000Z"');
    expect(yaml).toContain('id: "run-alpha"');
    expect(yaml).toContain('gitSha: "testsha0"');
  });

  it('emits a per-run section with the configurations table', () => {
    const run = makeFakeSavedRun();
    const md = buildDataAppendix([run]);
    expect(md).toContain('## Run 1: `');
    expect(md).toContain('### Per-configuration summary');
    expect(md).toMatch(/\|\s*Category\s*\|/);
  });

  it('flags configs with IQR outliers under "Notable anomalies"', () => {
    const run = makeFakeSavedRun();
    const mutated = {
      ...run,
      configs: run.configs.map((c) => ({ ...c, outlierFlags: c.outlierFlags.map(() => true) })),
    };
    const md = buildDataAppendix([mutated]);
    expect(md).toContain('Notable anomalies');
    expect(md).toMatch(/IQR-flagged outlier/);
  });

  it('renders a cross-run diff section when multiple runs disagree on environment', () => {
    const a = makeFakeSavedRun({ runId: 'run-a', environmentId: 'env-a' });
    const b = makeFakeSavedRun({ runId: 'run-b', environmentId: 'env-b' });
    const bWithDifferentCpu = {
      ...b,
      environment: { ...b.environment, cpuCores: b.environment.cpuCores + 4 },
    };
    const md = buildDataAppendix([a, bWithDifferentCpu]);
    expect(md).toContain('## Cross-run environment diffs');
    expect(md).toContain('cpuCores');
  });

  it('reports "no diffs" when every run shares an identical environment', () => {
    const a = makeFakeSavedRun({ runId: 'run-a', environmentId: 'env-shared' });
    const b = makeFakeSavedRun({ runId: 'run-b', environmentId: 'env-shared' });
    const md = buildDataAppendix([a, b]);
    expect(md).toContain('identical environment fingerprint');
  });
});
