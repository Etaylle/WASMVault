import { afterEach, describe, expect, it, vi } from 'vitest';

import { __resetAppVersionForTests, resolveAppVersion } from '../../src/persistence/appVersion';

function fakeFetch(body: unknown, { ok = true } = {}) {
  return vi.fn(async (_url: string) => ({
    ok,
    json: async () => body,
  }));
}

describe('resolveAppVersion', () => {
  afterEach(() => {
    __resetAppVersionForTests();
  });

  it('returns a dev stub with gitSha only when not in prod', async () => {
    const fetcher = fakeFetch({});
    const v = await resolveAppVersion({ fetcher, isProd: false });
    expect(typeof v.gitSha).toBe('string');
    expect(v.wasmHashes).toBeNull();
    expect(v.jsBundleHashes).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('parses a well-formed provenance.json in prod', async () => {
    const fetcher = fakeFetch({
      gitSha: 'a1b2c3d',
      wasmHashes: { 'assets/wasm_sort_bg-XYZ.wasm': 'a'.repeat(64) },
      jsBundleHashes: { 'assets/index-XYZ.js': 'b'.repeat(64) },
    });
    const v = await resolveAppVersion({ fetcher, isProd: true });
    expect(v.gitSha).toBe('a1b2c3d');
    expect(v.wasmHashes).toEqual({ 'assets/wasm_sort_bg-XYZ.wasm': 'a'.repeat(64) });
    expect(v.jsBundleHashes).toEqual({ 'assets/index-XYZ.js': 'b'.repeat(64) });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('drops map entries whose values are not 64-hex SHA-256 strings', async () => {
    const fetcher = fakeFetch({
      gitSha: 'a1b2c3d',
      wasmHashes: { good: 'c'.repeat(64), tooShort: 'abc', notHex: 'Z'.repeat(64) },
    });
    const v = await resolveAppVersion({ fetcher, isProd: true });
    expect(v.wasmHashes).toEqual({ good: 'c'.repeat(64) });
  });

  it('falls back to gitSha-only when provenance.json is missing (HTTP 404)', async () => {
    const fetcher = fakeFetch({}, { ok: false });
    const v = await resolveAppVersion({ fetcher, isProd: true });
    expect(typeof v.gitSha).toBe('string');
    expect(v.wasmHashes).toBeNull();
    expect(v.jsBundleHashes).toBeNull();
  });

  it('memoises the resolution — second call does not fetch again', async () => {
    const fetcher = fakeFetch({ gitSha: 'a1b2c3d' });
    await resolveAppVersion({ fetcher, isProd: true });
    await resolveAppVersion({ fetcher, isProd: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
