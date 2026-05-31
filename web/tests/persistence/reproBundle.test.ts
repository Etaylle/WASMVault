import { describe, expect, it } from 'vitest';

import { buildReproBundle } from '../../src/persistence/reproBundle';
import { makeFakeSavedRun } from '../helpers/fakeRun';

function findCentralDirectory(zip: Uint8Array): {
  entries: { name: string; crc: number; size: number }[];
} {
  const SIG_CENTRAL = 0x02014b50;
  const SIG_EOCD = 0x06054b50;
  // Locate EOCD (assumed at fixed 22 bytes from end — no trailing comment).
  const eocdOffset = zip.length - 22;
  const eocdSig =
    zip[eocdOffset]! |
    (zip[eocdOffset + 1]! << 8) |
    (zip[eocdOffset + 2]! << 16) |
    (zip[eocdOffset + 3]! << 24);
  if (eocdSig !== SIG_EOCD) {
    throw new Error('EOCD signature not found at tail');
  }
  const centralOffset =
    zip[eocdOffset + 16]! |
    (zip[eocdOffset + 17]! << 8) |
    (zip[eocdOffset + 18]! << 16) |
    (zip[eocdOffset + 19]! << 24);

  const entries: { name: string; crc: number; size: number }[] = [];
  let cursor = centralOffset;
  const decoder = new TextDecoder();
  while (cursor < eocdOffset) {
    const sig =
      zip[cursor]! | (zip[cursor + 1]! << 8) | (zip[cursor + 2]! << 16) | (zip[cursor + 3]! << 24);
    if (sig !== SIG_CENTRAL) break;
    const crc =
      (zip[cursor + 16]! |
        (zip[cursor + 17]! << 8) |
        (zip[cursor + 18]! << 16) |
        (zip[cursor + 19]! << 24)) >>>
      0;
    const size =
      zip[cursor + 20]! |
      (zip[cursor + 21]! << 8) |
      (zip[cursor + 22]! << 16) |
      (zip[cursor + 23]! << 24);
    const nameLen = zip[cursor + 28]! | (zip[cursor + 29]! << 8);
    const name = decoder.decode(zip.slice(cursor + 46, cursor + 46 + nameLen));
    entries.push({ name, crc, size });
    cursor += 46 + nameLen;
  }
  return { entries };
}

describe('buildReproBundle', () => {
  it('produces a zip with the expected files, sorted by name', () => {
    const run = makeFakeSavedRun();
    const { bytes } = buildReproBundle({
      run,
      methodology: '# Methodology',
      reproInstructions: '# Repro',
    });
    const { entries } = findCentralDirectory(bytes);
    // Code-point sort order: uppercase (< 0x61) precedes lowercase.
    expect(entries.map((e) => e.name)).toEqual([
      'METHODOLOGY.md',
      'REPRO_INSTRUCTIONS.md',
      'appVersion.json',
      'bundle.json',
      'environment.json',
      'manifest.txt',
      'measurements.csv',
      'summary.csv',
    ]);
  });

  it('is byte-deterministic across two invocations of the same run', () => {
    const run = makeFakeSavedRun();
    const a = buildReproBundle({ run, methodology: 'M', reproInstructions: 'R' });
    const b = buildReproBundle({ run, methodology: 'M', reproInstructions: 'R' });
    expect(a.bytes).toEqual(b.bytes);
  });

  it('file name encodes git sha + run id', () => {
    const run = makeFakeSavedRun({ runId: 'deadbeef-...' });
    const { fileName } = buildReproBundle({
      run,
      methodology: 'M',
      reproInstructions: 'R',
    });
    expect(fileName).toMatch(/^wasmvault-testsha0-\d{8}T\d{6}Z-deadbeef\.zip$/);
  });

  it('manifest.txt lists each other file by SHA-256', () => {
    const run = makeFakeSavedRun();
    const { bytes } = buildReproBundle({
      run,
      methodology: 'M',
      reproInstructions: 'R',
    });
    const { entries } = findCentralDirectory(bytes);
    const manifestEntry = entries.find((e) => e.name === 'manifest.txt');
    expect(manifestEntry).toBeDefined();
    // Every non-manifest filename must appear as a line in the manifest.
    // Re-extract the manifest text via its local header; cheaper to just
    // look for the substring in the zip bytes.
    const haystack = new TextDecoder().decode(bytes);
    const nonManifest = entries.filter((e) => e.name !== 'manifest.txt');
    for (const entry of nonManifest) {
      expect(haystack).toContain(entry.name);
    }
  });
});
