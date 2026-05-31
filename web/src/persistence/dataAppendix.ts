/**
 * Data appendix generator (Phase 14.3).
 *
 * Produces a single Markdown document summarising one or more
 * `SavedRun`s, suitable for copy/pasting into the thesis appendix.
 * Output is prefaced with a YAML frontmatter block so external
 * tooling (pandoc, thesis-builders, re-analysis scripts) can parse
 * the section metadata without touching the prose.
 *
 * When multiple runs are supplied, the appendix also emits an
 * environment-diff section flagging any field that changed between
 * runs — useful for a campaign that spans multiple sessions or
 * devices.
 */

import type { SavedRun, StoredEnvironment } from './schemas';

export function buildDataAppendix(runs: readonly SavedRun[], generatedAt = Date.now()): string {
  if (runs.length === 0) {
    return '---\nschemaVersion: 1\nruns: []\n---\n\n# WasmVault appendix\n\n_No saved runs supplied._\n';
  }
  const isoNow = new Date(generatedAt).toISOString();
  const sections = [yamlFrontmatter(runs, isoNow)];
  sections.push('# WasmVault — measurement appendix\n');
  sections.push(
    `Generated ${isoNow}. This document is the factual backbone of the thesis results chapter — every run, configuration, and aggregate statistic recorded by the dashboard is listed verbatim. See \`METHODOLOGY.md\` for the protocol that produced these numbers.\n`,
  );
  sections.push(environmentsSection(runs));
  runs.forEach((run, index) => {
    sections.push(runSection(run, index + 1));
  });
  if (runs.length > 1) {
    sections.push(diffSection(runs));
  }
  return sections.join('\n') + '\n';
}

function yamlFrontmatter(runs: readonly SavedRun[], isoNow: string): string {
  const lines: string[] = ['---', 'schemaVersion: 1', `generatedAt: "${isoNow}"`, 'runs:'];
  for (const r of runs) {
    lines.push(`  - id: "${r.run.id}"`);
    lines.push(`    createdAt: "${new Date(r.run.createdAt).toISOString()}"`);
    lines.push(`    masterSeed: ${r.run.masterSeed}`);
    lines.push(`    gitSha: "${r.run.appVersion?.gitSha ?? 'unknown'}"`);
    lines.push(`    environmentId: "${r.environment.id}"`);
    lines.push(`    configCount: ${r.configs.length}`);
    if (r.run.replayOf) {
      lines.push(`    replayOf: "${r.run.replayOf}"`);
    }
  }
  lines.push('---', '');
  return lines.join('\n');
}

function environmentsSection(runs: readonly SavedRun[]): string {
  const byId = new Map<string, StoredEnvironment>();
  for (const r of runs) byId.set(r.environment.id, r.environment);
  const lines: string[] = ['## Environments tested\n'];
  for (const env of byId.values()) {
    lines.push(
      `### Environment ${env.id.slice(0, 12)} — captured ${new Date(env.capturedAt).toISOString()}\n`,
    );
    lines.push('| Field | Value |');
    lines.push('| --- | --- |');
    lines.push(`| userAgent | \`${env.userAgent}\` |`);
    lines.push(`| platform | \`${env.platform}\` |`);
    lines.push(`| cpuCores | ${env.cpuCores} |`);
    lines.push(`| deviceMemoryGB | ${env.deviceMemoryGB ?? 'null'} |`);
    lines.push(`| screenResolution | ${env.screenResolution} |`);
    lines.push(`| devicePixelRatio | ${env.devicePixelRatio} |`);
    lines.push(`| crossOriginIsolated | ${env.crossOriginIsolated} |`);
    lines.push(`| timerResolutionNs | ${env.timerResolutionNs ?? 'null'} |`);
    lines.push(`| contentionCv | ${formatMaybe(env.contentionCv, 4)} |`);
    lines.push(`| contended | ${env.contended} |`);
    lines.push(`| gcObserverAvailable | ${env.gcObserverAvailable} |`);
    lines.push(`| wasmFeatures.simd | ${env.wasmFeatures.simd} |`);
    lines.push(`| wasmFeatures.threads | ${env.wasmFeatures.threads} |`);
    lines.push(`| wasmFeatures.bulkMemory | ${env.wasmFeatures.bulkMemory} |`);
    lines.push(`| wasmFeatures.referenceTypes | ${env.wasmFeatures.referenceTypes} |`);
    lines.push('');
  }
  return lines.join('\n');
}

function runSection(run: SavedRun, ordinal: number): string {
  const lines: string[] = [`## Run ${ordinal}: \`${run.run.id}\``, ''];
  lines.push(`- **Captured**: ${new Date(run.run.createdAt).toISOString()}`);
  lines.push(`- **Master seed**: ${run.run.masterSeed}`);
  lines.push(`- **Environment**: \`${run.environment.id.slice(0, 12)}\``);
  if (run.run.replayOf) {
    lines.push(`- **Replay of**: \`${run.run.replayOf}\``);
  }
  if (run.run.appVersion) {
    lines.push(`- **Git SHA**: \`${run.run.appVersion.gitSha}\``);
    if (run.run.appVersion.wasmHashes) {
      const count = Object.keys(run.run.appVersion.wasmHashes).length;
      lines.push(`- **Wasm artifacts hashed**: ${count}`);
    }
  }
  lines.push('');

  lines.push('### Per-configuration summary\n');
  lines.push(
    '| Category | Algorithm | Engine | Size | Variant | n | Median (ms) | p95 (ms) | CI95 (BCa) | Parity | Status |',
  );
  lines.push('| --- | --- | --- | ---:| --- | ---:| ---:| ---:| --- | --- | --- |');
  const configs = [...run.configs].sort(compareStored);
  for (const cfg of configs) {
    const c = cfg.stats.compute;
    const ci = `[${c.ci95[0].toFixed(3)}, ${c.ci95[1].toFixed(3)}]`;
    lines.push(
      `| ${cfg.config.category} | ${cfg.config.algorithm} | ${cfg.config.engine} | ${cfg.config.size} | ${cfg.config.variant} | ${c.n} | ${c.median.toFixed(4)} | ${c.p95.toFixed(4)} | ${ci} | ${cfg.parityStatus} | ${cfg.status} |`,
    );
  }
  lines.push('');

  if (run.run.groupComparisons && run.run.groupComparisons.length > 0) {
    lines.push('### JS vs Wasm group comparisons — compute\n');
    lines.push(
      '| Category | Algorithm | Size | Variant | Median JS | Median Wasm | Ratio | δ | Magnitude | p (raw) | p (adj) | Power |',
    );
    lines.push('| --- | --- | ---:| --- | ---:| ---:| ---:| ---:| --- | ---:| ---:| ---:|');
    for (const g of run.run.groupComparisons) {
      lines.push(
        `| ${g.category} | ${g.algorithm} | ${g.size} | ${g.variant} | ${g.jsMedianMs.toFixed(3)} | ${g.wasmMedianMs.toFixed(3)} | ${g.medianRatio.toFixed(3)} | ${g.cliffsDelta.toFixed(3)} | ${g.cliffsDeltaMagnitude} | ${g.mannWhitney.pValue.toFixed(4)} | ${g.pValueAdjusted.toFixed(4)} | ${g.power.toFixed(3)} |`,
      );
    }
    lines.push('');

    const hasMemoryData = run.run.groupComparisons.some(
      (g) =>
        g.jsPeakHeapMedian !== null ||
        g.wasmPeakHeapMedian !== null ||
        g.wasmLinearMemoryMedian !== null,
    );
    if (hasMemoryData) {
      lines.push('### JS vs Wasm group comparisons — memory\n');
      lines.push(
        "Median per-iteration peak heap and Wasm linear memory. JS heap comes from Chromium's `performance.memory.usedJSHeapSize`; Wasm linear bytes from `WebAssembly.Memory.buffer.byteLength` at the end of `transferOut`. The two allocations are independent — a fair total-memory comparison on the Wasm side adds JS heap + Wasm linear. Cells marked `null` indicate the host did not expose the metric (Firefox/Safari for JS heap; JS configs for Wasm linear).\n",
      );
      lines.push(
        '| Category | Algorithm | Size | Variant | JS peak (bytes) | Wasm peak (bytes) | Wasm linear (bytes) | Heap ratio |',
      );
      lines.push('| --- | --- | ---:| --- | ---:| ---:| ---:| ---:|');
      for (const g of run.run.groupComparisons) {
        const jsPeak = g.jsPeakHeapMedian === null ? 'null' : Math.round(g.jsPeakHeapMedian);
        const wasmPeak = g.wasmPeakHeapMedian === null ? 'null' : Math.round(g.wasmPeakHeapMedian);
        const wasmLinear =
          g.wasmLinearMemoryMedian === null ? 'null' : Math.round(g.wasmLinearMemoryMedian);
        const ratio = g.peakHeapRatio === null ? 'null' : g.peakHeapRatio.toFixed(3);
        lines.push(
          `| ${g.category} | ${g.algorithm} | ${g.size} | ${g.variant} | ${jsPeak} | ${wasmPeak} | ${wasmLinear} | ${ratio} |`,
        );
      }
      lines.push('');
    }
  }

  const anomalies = collectAnomalies(run);
  if (anomalies.length > 0) {
    lines.push('### Notable anomalies\n');
    for (const a of anomalies) {
      lines.push(`- ${a}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function collectAnomalies(run: SavedRun): string[] {
  const out: string[] = [];
  for (const cfg of run.configs) {
    if (cfg.status === 'error') {
      out.push(`Config \`${cfg.configId}\` errored: ${cfg.error ?? 'unknown'}`);
    }
    if (cfg.parityStatus === 'invalid') {
      out.push(`Config \`${cfg.configId}\`: JS↔Wasm parity check failed.`);
    }
    if (cfg.contended) {
      out.push(`Config \`${cfg.configId}\` ran under CPU contention flag.`);
    }
    const outlierCount = cfg.outlierFlags.filter(Boolean).length;
    if (outlierCount > 0) {
      out.push(`Config \`${cfg.configId}\` has ${outlierCount} IQR-flagged outlier(s).`);
    }
    if (cfg.normality && !Number.isNaN(cfg.normality.pValue) && cfg.normality.pValue < 0.05) {
      out.push(
        `Config \`${cfg.configId}\`: Shapiro-Wilk rejects normality at α=0.05 (p=${cfg.normality.pValue.toFixed(3)}).`,
      );
    }
  }
  return out;
}

function diffSection(runs: readonly SavedRun[]): string {
  const lines: string[] = ['## Cross-run environment diffs\n'];
  const envs = runs.map((r) => r.environment);
  const baseline = envs[0]!;
  const fields: (keyof StoredEnvironment)[] = [
    'userAgent',
    'platform',
    'cpuCores',
    'deviceMemoryGB',
    'screenResolution',
    'devicePixelRatio',
    'crossOriginIsolated',
    'timerResolutionNs',
    'contentionCv',
    'contended',
    'gcObserverAvailable',
  ];
  const diffs: { field: string; values: unknown[] }[] = [];
  for (const field of fields) {
    const values = envs.map((e) => e[field]);
    const first = JSON.stringify(values[0]);
    const differs = values.some((v) => JSON.stringify(v) !== first);
    if (differs) diffs.push({ field, values });
  }
  if (diffs.length === 0) {
    lines.push('All runs share an identical environment fingerprint. No diffs to report.\n');
    return lines.join('\n');
  }
  lines.push(
    'The following fingerprint fields differ between runs. Each column corresponds to a run in the same order as the YAML frontmatter above.\n',
  );
  lines.push('| Field | ' + envs.map((_, i) => `Run ${i + 1}`).join(' | ') + ' |');
  lines.push('| --- | ' + envs.map(() => '---').join(' | ') + ' |');
  for (const d of diffs) {
    lines.push(
      `| ${d.field} | ${d.values.map((v) => '`' + JSON.stringify(v) + '`').join(' | ')} |`,
    );
  }
  // Include the baseline run id so diffs are attributable.
  lines.push('');
  lines.push(
    `_Baseline (Run 1) = \`${runs[0]!.run.id.slice(0, 12)}\`, environment \`${baseline.id.slice(0, 12)}\`._`,
  );
  return lines.join('\n') + '\n';
}

function formatMaybe(value: number | null, digits: number): string {
  return value === null ? 'null' : value.toFixed(digits);
}

function compareStored(a: SavedRun['configs'][number], b: SavedRun['configs'][number]): number {
  return (
    a.config.category.localeCompare(b.config.category) ||
    a.config.algorithm.localeCompare(b.config.algorithm) ||
    a.config.size - b.config.size ||
    a.config.variant.localeCompare(b.config.variant) ||
    a.config.engine.localeCompare(b.config.engine)
  );
}
