// Production backend URL — update this after your first `vercel deploy`
const PRODUCTION_API_URL = 'https://replysupport.vercel.app/api';

// Configuration constants
export const CONFIG = {
  CACHE_DURATION_MINUTES: 5,
  DEBOUNCE_DELAY_MS: 250,
  API_TIMEOUT_MS: 5000,
  API_ENDPOINT: PRODUCTION_API_URL
};

// --- maintainability: tiny logger ---
export const logger = {
  enabled: true,
  info: (...args) => logger.enabled && console.log('ReplySupport:', ...args),
  warn: (...args) => logger.enabled && console.warn('ReplySupport:', ...args),
  error: (...args) => logger.enabled && console.error('ReplySupport:', ...args),
};

// SEC-2: Validate URL before sending tokens
export function isAllowedTokenUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) return true;
    return false;
  } catch {
    return false;
  }
}

// PERF-2: fetch with timeout helper
export function fetchWithTimeout(url, options, timeoutMs = CONFIG.API_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const mergedOptions = {
    ...options,
    signal: controller.signal,
  };
  return fetch(url, mergedOptions).finally(() => clearTimeout(timer));
}

export function debounce(fn, delay) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// A11Y-3: Toast with role="alert" and aria-live
export function showToast(message, duration = 2500) {
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.setAttribute('role', 'alert');
  toast.setAttribute('aria-live', 'polite');
  toast.style.position = 'fixed';
  toast.style.bottom = '20px';
  toast.style.right = '20px';
  toast.style.background = '#1a73e8';
  toast.style.color = '#fff';
  toast.style.padding = '10px 14px';
  toast.style.borderRadius = '6px';
  toast.style.zIndex = '10001';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}

// CQ-5: showNotification now routes through showToast
export function showNotification(message, type = 'info') {
  showToast(`${type === 'error' ? 'Error: ' : ''}${message}`);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
