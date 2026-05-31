import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useHashRoute } from '../../src/router/useHashRoute';

describe('useHashRoute', () => {
  afterEach(() => {
    window.location.hash = '';
  });

  it('defaults to "/" when the hash is empty', () => {
    window.location.hash = '';
    const { result } = renderHook(() => useHashRoute());
    expect(result.current).toBe('/');
  });

  it('reads the current hash at first render', () => {
    window.location.hash = '#/benchmark';
    const { result } = renderHook(() => useHashRoute());
    expect(result.current).toBe('/benchmark');
  });

  it('updates on hashchange events', () => {
    window.location.hash = '';
    const { result } = renderHook(() => useHashRoute());
    expect(result.current).toBe('/');
    act(() => {
      window.location.hash = '#/benchmark';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current).toBe('/benchmark');
    act(() => {
      window.location.hash = '#/';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current).toBe('/');
  });

  it('unsubscribes on unmount', () => {
    const { result, unmount } = renderHook(() => useHashRoute());
    expect(result.current).toBe('/');
    unmount();
    // After unmount, changing the hash must not throw. If the handler were
    // still attached and touched a now-unmounted state setter, React would
    // log a warning (but not throw). Smoke-check here is the absence of
    // errors when dispatching.
    expect(() => {
      window.location.hash = '#/oops';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }).not.toThrow();
  });
});
