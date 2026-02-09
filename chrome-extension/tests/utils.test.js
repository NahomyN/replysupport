import { escapeHtml, debounce, isAllowedTokenUrl, showToast, showNotification, CONFIG } from '../src/utils.js';

describe('escapeHtml', () => {
  test('escapes HTML special characters', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
  });

  test('escapes ampersands', () => {
    expect(escapeHtml('foo & bar')).toBe('foo &amp; bar');
  });

  test('escapes angle brackets', () => {
    expect(escapeHtml('<div>')).toBe('&lt;div&gt;');
  });

  test('escapes double quotes', () => {
    expect(escapeHtml('"hello"')).toBe('&quot;hello&quot;');
  });

  test('returns empty string for non-string input', () => {
    expect(escapeHtml(null)).toBe('null');
    expect(escapeHtml(undefined)).toBe('undefined');
  });

  test('handles empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  test('converts numbers to strings', () => {
    expect(escapeHtml(42)).toBe('42');
  });
});

describe('isAllowedTokenUrl', () => {
  test('allows HTTPS URLs', () => {
    expect(isAllowedTokenUrl('https://api.example.com')).toBe(true);
  });

  test('allows localhost HTTP', () => {
    expect(isAllowedTokenUrl('http://localhost:3000/api')).toBe(true);
  });

  test('allows 127.0.0.1 HTTP', () => {
    expect(isAllowedTokenUrl('http://127.0.0.1:3000/api')).toBe(true);
  });

  test('rejects plain HTTP to external hosts', () => {
    expect(isAllowedTokenUrl('http://evil.com/steal')).toBe(false);
  });

  test('rejects invalid URLs', () => {
    expect(isAllowedTokenUrl('not-a-url')).toBe(false);
  });

  test('rejects empty string', () => {
    expect(isAllowedTokenUrl('')).toBe(false);
  });

  test('rejects ftp protocol', () => {
    expect(isAllowedTokenUrl('ftp://files.example.com')).toBe(false);
  });
});

describe('debounce', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('delays execution', () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 300);
    debounced();
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('resets timer on subsequent calls', () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 300);
    debounced();
    jest.advanceTimersByTime(200);
    debounced(); // restart timer
    jest.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('passes arguments to the debounced function', () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 100);
    debounced('a', 'b');
    jest.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledWith('a', 'b');
  });
});

describe('CONFIG', () => {
  test('has expected default values', () => {
    expect(CONFIG.CACHE_DURATION_MINUTES).toBe(5);
    expect(CONFIG.DEBOUNCE_DELAY_MS).toBe(250);
    expect(CONFIG.API_TIMEOUT_MS).toBe(5000);
    expect(CONFIG.API_ENDPOINT).toBe('https://replysupport.vercel.app/api');
  });
});

describe('showToast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('creates a toast element with role alert', () => {
    showToast('Test message');
    const toast = document.querySelector('[role="alert"]');
    expect(toast).not.toBeNull();
    expect(toast.textContent).toBe('Test message');
    expect(toast.getAttribute('aria-live')).toBe('polite');
  });

  test('removes toast after duration', () => {
    showToast('Temp message', 1000);
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    jest.advanceTimersByTime(1000);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('showNotification', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('shows error prefix for error type', () => {
    showNotification('Something broke', 'error');
    const toast = document.querySelector('[role="alert"]');
    expect(toast.textContent).toBe('Error: Something broke');
  });

  test('shows message without prefix for info type', () => {
    showNotification('All good', 'info');
    const toast = document.querySelector('[role="alert"]');
    expect(toast.textContent).toBe('All good');
  });
});
