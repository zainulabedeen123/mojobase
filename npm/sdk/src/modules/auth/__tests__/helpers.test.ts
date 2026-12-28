import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retrievePkceVerifier, storePkceVerifier } from '../helpers';

function fakeStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe('PKCE verifier storage', () => {
  const openTab = () => vi.stubGlobal('sessionStorage', fakeStorage());

  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    openTab();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps a verifier in its own tab by default', () => {
    storePkceVerifier('oauth');
    openTab();
    expect(retrievePkceVerifier()).toBeNull();
  });

  it('hands an acrossTabs verifier to a new tab, once', () => {
    storePkceVerifier('link', { acrossTabs: true });
    openTab();
    expect(retrievePkceVerifier()).toBe('link');
    expect(retrievePkceVerifier()).toBeNull();
  });

  it('clears both copies when the flow finishes in the same tab', () => {
    storePkceVerifier('link', { acrossTabs: true });
    expect(retrievePkceVerifier()).toBe('link');
    openTab();
    expect(retrievePkceVerifier()).toBeNull();
  });

  it('does not drop a pending link when another flow finishes first', () => {
    storePkceVerifier('link', { acrossTabs: true });
    storePkceVerifier('oauth');
    expect(retrievePkceVerifier()).toBe('oauth');
    openTab();
    expect(retrievePkceVerifier()).toBe('link');
  });

  it('works when the browser blocks localStorage', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    storePkceVerifier('link', { acrossTabs: true });
    expect(retrievePkceVerifier()).toBe('link');
  });
});
