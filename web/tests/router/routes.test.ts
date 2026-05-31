import { describe, expect, it } from 'vitest';

import { parseRoute } from '../../src/router/routes';

describe('parseRoute', () => {
  it('maps root and unknown paths to the files view', () => {
    expect(parseRoute('/')).toEqual({ kind: 'files' });
    expect(parseRoute('/nonsense')).toEqual({ kind: 'files' });
  });

  it('maps /benchmark to the benchmark view', () => {
    expect(parseRoute('/benchmark')).toEqual({ kind: 'benchmark' });
  });

  it('parses /replay?run=<id> with a runId', () => {
    expect(parseRoute('/replay?run=abc123')).toEqual({ kind: 'replay', runId: 'abc123' });
  });

  it('falls back to files when /replay is missing the run parameter', () => {
    expect(parseRoute('/replay')).toEqual({ kind: 'files' });
    expect(parseRoute('/replay?other=x')).toEqual({ kind: 'files' });
  });

  it('URL-decodes the runId', () => {
    expect(parseRoute('/replay?run=dead%20beef')).toEqual({
      kind: 'replay',
      runId: 'dead beef',
    });
  });
});
