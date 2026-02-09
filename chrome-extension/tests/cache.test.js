import {
  isCached,
  cacheCustomer,
  getCachedCustomer,
  clearCustomerCache,
  cacheAnalysis,
  getCachedAnalysis,
  clearAnalysisCache,
  MAX_ANALYSIS_CACHE_SIZE,
} from '../src/cache.js';

describe('customerCache', () => {
  beforeEach(() => {
    clearCustomerCache();
  });

  test('cacheCustomer stores and retrieves data', () => {
    cacheCustomer('test@example.com', { id: 'cus_123' });
    expect(isCached('test@example.com')).toBe(true);
    expect(getCachedCustomer('test@example.com')).toEqual({ id: 'cus_123' });
  });

  test('isCached returns false for unknown emails', () => {
    expect(isCached('unknown@example.com')).toBe(false);
  });

  test('getCachedCustomer returns null for unknown emails', () => {
    expect(getCachedCustomer('unknown@example.com')).toBeNull();
  });

  test('isCached returns false and deletes stale entries', () => {
    // Manually set a stale entry
    const { customerCache } = require('../src/cache.js');
    customerCache.set('stale@example.com', {
      data: { id: 'cus_stale' },
      timestamp: Date.now() - (6 * 60 * 1000), // 6 minutes ago, beyond 5-minute TTL
    });

    expect(isCached('stale@example.com')).toBe(false);
    // Entry should be deleted
    expect(customerCache.has('stale@example.com')).toBe(false);
  });

  test('isCached returns true for fresh entries', () => {
    cacheCustomer('fresh@example.com', { id: 'cus_fresh' });
    expect(isCached('fresh@example.com')).toBe(true);
  });
});

describe('analysisCache', () => {
  beforeEach(() => {
    clearAnalysisCache();
  });

  test('cacheAnalysis stores and retrieves data', () => {
    const actions = [{ type: 'generate_reply', title: 'Generate Reply' }];
    cacheAnalysis('thread-key-1', actions);
    expect(getCachedAnalysis('thread-key-1')).toEqual(actions);
  });

  test('getCachedAnalysis returns undefined for unknown keys', () => {
    expect(getCachedAnalysis('nonexistent')).toBeUndefined();
  });

  test('cacheAnalysis evicts oldest entry when at max size', () => {
    // Fill cache to max
    for (let i = 0; i < MAX_ANALYSIS_CACHE_SIZE; i++) {
      cacheAnalysis(`key-${i}`, [{ type: `action-${i}` }]);
    }

    // Adding one more should evict the oldest (key-0)
    cacheAnalysis('new-key', [{ type: 'new-action' }]);

    expect(getCachedAnalysis('key-0')).toBeUndefined();
    expect(getCachedAnalysis('new-key')).toEqual([{ type: 'new-action' }]);
    expect(getCachedAnalysis('key-1')).toEqual([{ type: 'action-1' }]);
  });
});
