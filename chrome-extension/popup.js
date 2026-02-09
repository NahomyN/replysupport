// Popup script for ReplySupport Chrome Extension
'use strict';

// Production backend URL — update this after your first `vercel deploy`
const PRODUCTION_API_URL = 'https://replysupport.vercel.app/api';
const DEFAULT_API_ENDPOINT = PRODUCTION_API_URL;

const DEFAULT_SETTINGS = {
  apiEndpoint: DEFAULT_API_ENDPOINT,
  autoAnalyze: true,
  showNotifications: true,
};

const SETTING_TO_TOGGLE_ID = {
  autoAnalyze: 'auto-analyze-toggle',
  showNotifications: 'notifications-toggle',
};

// --- Storage helpers ---

const getSettings = () =>
  new Promise((resolve) => {
    chrome.storage.local.get(['settings'], (result) => {
      resolve(result.settings || { ...DEFAULT_SETTINGS });
    });
  });

const updateSettings = (settings) =>
  new Promise((resolve) => {
    chrome.storage.local.set({ settings }, resolve);
  });

const getStripeTokens = () =>
  new Promise((resolve) => {
    chrome.storage.local.get(['stripeTokens'], (result) => {
      resolve(result.stripeTokens || null);
    });
  });

const storeStripeTokens = (tokens) =>
  new Promise((resolve) => {
    chrome.storage.local.set({ stripeTokens: tokens }, resolve);
  });

const clearStripeTokens = () =>
  new Promise((resolve) => {
    chrome.storage.local.remove(['stripeTokens'], resolve);
  });

// --- URL validation ---

const isValidBackendUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const normalizeUrl = (url) => {
  const trimmed = url.trim();
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
};

const toApiEndpoint = (baseUrl) => {
  const normalized = normalizeUrl(baseUrl);
  return normalized.endsWith('/api') ? normalized : `${normalized}/api`;
};

// --- UI helpers ---

const $ = (id) => document.getElementById(id);

const setStatus = (text, type = 'info') => {
  const box = $('status-box');
  const el = $('status');
  if (el) el.textContent = text;
  if (box) {
    box.classList.remove('error', 'success');
    if (type === 'error') box.classList.add('error');
    if (type === 'success') box.classList.add('success');
  }
};

const showElement = (id) => {
  const el = $(id);
  if (el) el.classList.remove('hidden');
};

const hideElement = (id) => {
  const el = $(id);
  if (el) el.classList.add('hidden');
};

const updateToggle = (toggleId, isActive) => {
  const toggle = $(toggleId);
  if (toggle) {
    toggle.classList.toggle('active', isActive);
    toggle.setAttribute('aria-checked', String(!!isActive));
  }
};

const updateChecklistIcon = (iconId, done) => {
  const icon = $(iconId);
  if (!icon) return;
  icon.classList.toggle('done', done);
  icon.classList.toggle('pending', !done);
  icon.textContent = done ? '\u2713' : icon.textContent.replace('\u2713', '');
};

// --- Onboarding ---

const updateOnboarding = async () => {
  const settings = await getSettings();
  const tokens = await getStripeTokens();
  const hasCustomUrl = settings.apiEndpoint && settings.apiEndpoint !== DEFAULT_API_ENDPOINT;
  const hasTestedUrl = !!settings.urlTested;
  const hasStripe = !!(tokens && tokens.accessToken);

  const urlDone = hasCustomUrl || hasTestedUrl;
  const stripeDone = hasStripe;

  // Check if on Gmail
  let gmailOpen = false;
  try {
    const tabs = await chrome.tabs.query({ url: 'https://mail.google.com/*' });
    gmailOpen = tabs.length > 0;
  } catch { /* ignore */ }

  updateChecklistIcon('check-url-icon', urlDone);
  updateChecklistIcon('check-stripe-icon', stripeDone);
  updateChecklistIcon('check-gmail-icon', gmailOpen);

  // Show onboarding if not all steps complete
  const allDone = urlDone && stripeDone && gmailOpen;
  if (allDone) {
    hideElement('onboarding');
  } else {
    showElement('onboarding');
  }
};

// --- Initialization ---

document.addEventListener('DOMContentLoaded', async () => {
  console.log('ReplySupport: Popup loaded');
  await initializeUI();
  setupEventListeners();
});

const initializeUI = async () => {
  try {
    const settings = await getSettings();
    const tokens = await getStripeTokens();
    const stripeConnected = !!(tokens && tokens.accessToken);

    // Backend URL field
    const urlInput = $('backend-url');
    if (urlInput) {
      const baseUrl = (settings.apiEndpoint || DEFAULT_API_ENDPOINT).replace(/\/api$/, '');
      urlInput.value = baseUrl;
    }

    // Toggles
    updateToggle('auto-analyze-toggle', settings.autoAnalyze !== false);
    updateToggle('notifications-toggle', settings.showNotifications !== false);

    // Stripe status
    updateStripeUI(stripeConnected, tokens);

    // Status message
    if (stripeConnected) {
      setStatus('Stripe connected - Ready to analyze emails', 'success');
    } else {
      setStatus('Connect Stripe account to get started');
    }

    // Onboarding
    await updateOnboarding();

  } catch (error) {
    console.error('ReplySupport: Failed to initialize UI', error);
    setStatus('Error loading settings', 'error');
  }
};

// --- Stripe UI ---

const updateStripeUI = (connected, tokens) => {
  const analyzeBtn = $('analyze-btn');

  if (connected && tokens) {
    hideElement('stripe-disconnected');
    showElement('stripe-connected');
    const userIdEl = $('stripe-user-id');
    if (userIdEl) userIdEl.textContent = tokens.stripeUserId || 'Connected';
    if (analyzeBtn) analyzeBtn.disabled = false;
  } else {
    showElement('stripe-disconnected');
    hideElement('stripe-connected');
    if (analyzeBtn) analyzeBtn.disabled = true;
  }
};

// --- Event Listeners ---

const setupEventListeners = () => {
  // Save URL
  $('save-url-btn').addEventListener('click', saveBackendUrl);

  // Test connection
  $('test-btn').addEventListener('click', testConnection);

  // Connect Stripe
  $('connect-stripe-btn').addEventListener('click', connectStripeAccount);

  // Disconnect Stripe
  $('disconnect-btn').addEventListener('click', disconnectStripe);

  // Analyze
  $('analyze-btn').addEventListener('click', analyzeCurrentEmail);

  // Settings / Prefs
  $('settings-btn').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('prefs.html') });
  });

  // Toggles
  const setupToggle = (toggleId, settingName) => {
    const el = $(toggleId);
    if (!el) return;
    const handler = () => toggleSetting(settingName);
    el.addEventListener('click', handler);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handler();
      }
    });
  };
  setupToggle('auto-analyze-toggle', 'autoAnalyze');
  setupToggle('notifications-toggle', 'showNotifications');

  // URL input enter key
  $('backend-url').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveBackendUrl();
  });
};

// --- Backend URL ---

const saveBackendUrl = async () => {
  const urlInput = $('backend-url');
  const errorEl = $('url-error');
  const rawUrl = urlInput.value.trim();

  if (!rawUrl) {
    urlInput.classList.add('invalid');
    errorEl.style.display = 'block';
    errorEl.textContent = 'Please enter a URL';
    return;
  }

  const normalized = normalizeUrl(rawUrl);

  if (!isValidBackendUrl(normalized)) {
    urlInput.classList.add('invalid');
    errorEl.style.display = 'block';
    errorEl.textContent = 'Invalid URL. Must start with http:// or https://';
    return;
  }

  urlInput.classList.remove('invalid');
  errorEl.style.display = 'none';

  const apiEndpoint = toApiEndpoint(normalized);
  const settings = await getSettings();
  settings.apiEndpoint = apiEndpoint;
  await updateSettings(settings);

  setStatus('Backend URL saved', 'success');
  await updateOnboarding();
};

const testConnection = async () => {
  const urlInput = $('backend-url');
  const testBtn = $('test-btn');
  const rawUrl = urlInput.value.trim();
  const normalized = normalizeUrl(rawUrl || PRODUCTION_API_URL.replace(/\/api$/, ''));

  if (!isValidBackendUrl(normalized)) {
    setStatus('Invalid URL for testing', 'error');
    return;
  }

  const baseUrl = normalized.replace(/\/api$/, '');
  const healthUrl = `${baseUrl}/api/health`;

  testBtn.disabled = true;
  testBtn.textContent = 'Testing...';
  setStatus('Testing connection...');

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data.status === 'healthy') {
      setStatus('Connection successful!', 'success');
      const settings = await getSettings();
      settings.urlTested = true;
      await updateSettings(settings);
      await updateOnboarding();
    } else {
      setStatus('Unexpected response from health endpoint', 'error');
    }
  } catch (error) {
    const url = baseUrl;
    if (error.name === 'AbortError') {
      setStatus(`Cannot connect to ${url}. Request timed out.`, 'error');
    } else if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
      setStatus(`Cannot connect to ${url}. Check that your backend is running.`, 'error');
    } else {
      setStatus(`Connection failed: ${error.message}`, 'error');
    }
  } finally {
    testBtn.disabled = false;
    testBtn.textContent = 'Test';
  }
};

// --- Stripe OAuth ---

const connectStripeAccount = async () => {
  const connectBtn = $('connect-stripe-btn');
  try {
    connectBtn.disabled = true;
    connectBtn.innerHTML = '<span class="spinner"></span>Connecting...';
    setStatus('Connecting to Stripe...');

    const settings = await getSettings();
    const apiEndpoint = settings.apiEndpoint || DEFAULT_API_ENDPOINT;
    const redirectUri = encodeURIComponent(chrome.identity.getRedirectURL());
    const authorizeUrl = `${apiEndpoint}/stripe/oauth/authorize?redirect_uri=${redirectUri}`;

    const response = await fetch(authorizeUrl, { method: 'GET' });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Authorization request failed: ${response.status}`);
    }

    const data = await response.json();
    const authUrl = data.authUrl;

    const redirectUrl = await chrome.identity.launchWebAuthFlow({
      url: authUrl,
      interactive: true,
    });

    if (!redirectUrl) {
      throw new Error('OAuth flow was cancelled');
    }

    // Parse redirect URL for handle (may be in hash fragment or query params)
    const url = new URL(redirectUrl);
    const oauthHandle = url.searchParams.get('oauth_handle') ||
      new URLSearchParams(url.hash.slice(1)).get('oauth_handle');
    const oauthError = url.searchParams.get('error');

    if (oauthError) {
      throw new Error(`Stripe OAuth error: ${oauthError}`);
    }

    if (!oauthHandle) {
      throw new Error('No oauth_handle received from OAuth flow');
    }

    // Exchange handle for tokens
    const completeUrl = `${apiEndpoint}/stripe/oauth/complete`;
    const res = await fetch(completeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle: oauthHandle }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      if (res.status === 410) {
        throw new Error('OAuth session expired. Please try again.');
      }
      throw new Error(errBody.error?.message || `OAuth completion failed: ${res.status}`);
    }

    const completeData = await res.json();
    if (!completeData.access_token || !completeData.refresh_token || !completeData.stripe_user_id) {
      throw new Error('Invalid tokens from completion endpoint');
    }

    const tokens = {
      accessToken: completeData.access_token,
      refreshToken: completeData.refresh_token,
      stripeUserId: completeData.stripe_user_id,
      scope: completeData.scope,
      connectedAt: Date.now(),
    };

    await storeStripeTokens(tokens);
    updateStripeUI(true, tokens);
    setStatus('Stripe connected successfully!', 'success');
    await updateOnboarding();
    console.log('ReplySupport: Stripe account connected successfully');

  } catch (error) {
    console.error('ReplySupport: Failed to connect Stripe account', error);
    setStatus(error.message || 'Failed to connect Stripe account', 'error');
  } finally {
    connectBtn.disabled = false;
    connectBtn.innerHTML = 'Connect Stripe Account';
  }
};

const disconnectStripe = async () => {
  await clearStripeTokens();
  updateStripeUI(false, null);
  setStatus('Stripe disconnected');
  await updateOnboarding();
  console.log('ReplySupport: Stripe account disconnected');
};

// --- Analyze ---

const analyzeCurrentEmail = async () => {
  try {
    setStatus('Analyzing current email...');

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.url || !tab.url.includes('mail.google.com')) {
      setStatus('Please open Gmail first', 'error');
      return;
    }

    const response = await chrome.tabs.sendMessage(tab.id, { type: 'ANALYZE_EMAIL' });
    if (response && response.success) {
      setStatus('Email analyzed successfully', 'success');
    } else {
      setStatus('Failed to analyze email', 'error');
    }
  } catch (error) {
    console.error('ReplySupport: Failed to analyze email', error);
    setStatus('Error analyzing email. Make sure you have an email open in Gmail.', 'error');
  }
};

// --- Toggle ---

const toggleSetting = async (settingName) => {
  try {
    const settings = await getSettings();
    settings[settingName] = !settings[settingName];
    await updateSettings(settings);
    const toggleId = SETTING_TO_TOGGLE_ID[settingName] || `${settingName}-toggle`;
    updateToggle(toggleId, settings[settingName]);
    console.log(`ReplySupport: ${settingName} toggled to ${settings[settingName]}`);
  } catch (error) {
    console.error('ReplySupport: Failed to toggle setting', error);
  }
};
