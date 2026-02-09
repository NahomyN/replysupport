import { CONFIG } from './utils.js';

// Customer data caching system
export const customerCache = new Map();
const CACHE_DURATION = CONFIG.CACHE_DURATION_MINUTES * 60 * 1000;

// Analysis cache for email thread -> actions
export const analysisCache = new Map();
export const MAX_ANALYSIS_CACHE_SIZE = 50;

// BUG-5: Check if customer data is cached and valid; delete stale entries
export function isCached(email) {
  const cached = customerCache.get(email);
  if (!cached) return false;
  if (Date.now() - cached.timestamp < CACHE_DURATION) return true;
  // Stale entry - delete it
  customerCache.delete(email);
  return false;
}

// Helper function to get cached customer data
export function getCachedCustomer(email) {
  const cached = customerCache.get(email);
  return cached ? cached.data : null;
}

// Helper function to cache customer data
export function cacheCustomer(email, data) {
  customerCache.set(email, {
    data,
    timestamp: Date.now()
  });
}

// Clear the customer cache (useful for testing)
export function clearCustomerCache() {
  customerCache.clear();
}

// Clear the analysis cache (useful for testing)
export function clearAnalysisCache() {
  analysisCache.clear();
}

// BUG-4: Evict oldest entry if cache is at max size, then set
export function cacheAnalysis(key, actions) {
  if (analysisCache.size >= MAX_ANALYSIS_CACHE_SIZE) {
    const oldestKey = analysisCache.keys().next().value;
    analysisCache.delete(oldestKey);
  }
  analysisCache.set(key, actions);
}

export function getCachedAnalysis(key) {
  return analysisCache.get(key);
}
