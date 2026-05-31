import { describe, expect, it } from 'vitest';

import {
  interpretAdjustedP,
  interpretBCaCi,
  interpretCliffsDelta,
  interpretMedianRatio,
  interpretPower,
  interpretShapiroWilk,
} from '../../src/lib/interpretations';

describe('interpretations', () => {
  it('labels Cliff delta with the magnitude and direction', () => {
    const positive = interpretCliffsDelta(0.78);
    expect(positive).toMatch(/large effect/);
    expect(positive).toMatch(/JS tended to be larger/);
    const negative = interpretCliffsDelta(-0.2);
    expect(negative).toMatch(/small/);
    expect(negative).toMatch(/Wasm tended to be larger/);
  });

  it('reports rejection / non-rejection on the adjusted p', () => {
    expect(interpretAdjustedP(0.01, 0.02)).toMatch(/Reject H/);
    expect(interpretAdjustedP(0.05, 0.2)).toMatch(/Cannot reject H/);
  });

  it('phrases the ratio as "N× faster" for both directions', () => {
    expect(interpretMedianRatio(0.5)).toMatch(/Wasm median is 2\.00.* faster/);
    expect(interpretMedianRatio(2)).toMatch(/JS median is 2\.00.* faster/);
    expect(interpretMedianRatio(1)).toMatch(/identical/);
  });

  it('classifies power according to standard thresholds', () => {
    expect(interpretPower(0.3)).toMatch(/underpowered/);
    expect(interpretPower(0.7)).toMatch(/marginally/);
    expect(interpretPower(0.85)).toMatch(/well-powered/);
    expect(interpretPower(0.99)).toMatch(/very well-powered/);
  });

  it('Shapiro-Wilk interpretation buckets p into three regions', () => {
    expect(interpretShapiroWilk(0.97, 0.4)).toMatch(/consistent with normal/);
    expect(interpretShapiroWilk(0.95, 0.08)).toMatch(/borderline/);
    expect(interpretShapiroWilk(0.8, 0.01)).toMatch(/clearly non-normal/);
    expect(interpretShapiroWilk(NaN, NaN)).toMatch(/too small/);
  });

  it('BCa CI interpretation reports the relative half-width', () => {
    const text = interpretBCaCi(10, 9, 11);
    expect(text).toMatch(/20\.0 %/);
  });
});
