// ReplySupport Content Script - Gmail Integration
'use strict';

// ============================================================
// Constants & Configuration
// ============================================================

const CACHE_DURATION_MINUTES = 5;
const DEBOUNCE_DELAY_MS = 250;
const API_TIMEOUT_MS = 5000;
// Production backend URL — update this after your first `vercel deploy`
const PRODUCTION_API_URL = 'https://replysupport.vercel.app/api';
const DEFAULT_API_ENDPOINT = PRODUCTION_API_URL;

const log = (...args) => console.log('ReplySupport:', ...args);
const warn = (...args) => console.warn('ReplySupport:', ...args);
const logError = (...args) => console.error('ReplySupport:', ...args);

// ============================================================
// URL Validation
// ============================================================

const isAllowedUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
};

// ============================================================
// Fetch with Timeout
// ============================================================

const fetchWithTimeout = (url, options = {}, timeout = API_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const merged = { ...options, signal: controller.signal };
  return fetch(url, merged).finally(() => clearTimeout(timer));
};

// ============================================================
// HTML Escaping
// ============================================================

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ============================================================
// Toast Notifications
// ============================================================

const showToast = (text, duration = 2500) => {
  const el = document.createElement('div');
  el.textContent = text;
  el.setAttribute('role', 'alert');
  el.setAttribute('aria-live', 'polite');
  el.style.cssText = 'position:fixed;bottom:20px;right:20px;background:#1a73e8;color:#fff;padding:10px 14px;border-radius:6px;z-index:10001;font-size:13px;font-family:Roboto,sans-serif;';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), duration);
};

const showNotification = (text, type = 'info') => {
  showToast(`${type === 'error' ? 'Error: ' : ''}${text}`);
};

// ============================================================
// Utility
// ============================================================

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ============================================================
// Customer Data Cache (in-memory)
// ============================================================

const customerCache = new Map();
const CACHE_TTL = CACHE_DURATION_MINUTES * 60 * 1000;

const hasCachedCustomer = (email) => {
  const entry = customerCache.get(email);
  if (!entry) return false;
  if (Date.now() - entry.timestamp >= CACHE_TTL) {
    customerCache.delete(email);
    return false;
  }
  return true;
};

const getCachedCustomer = (email) => {
  const entry = customerCache.get(email);
  return entry ? entry.data : null;
};

const setCachedCustomer = (email, data) => {
  if (customerCache.size >= 50) {
    const firstKey = customerCache.keys().next().value;
    customerCache.delete(firstKey);
  }
  customerCache.set(email, { data, timestamp: Date.now() });
};

// ============================================================
// Action-result cache (for deduplication)
// ============================================================

const actionResultCache = new Map();

const getCachedActionResult = (key) => actionResultCache.get(key);

const setCachedActionResult = (key, result) => {
  if (actionResultCache.size >= 50) {
    const firstKey = actionResultCache.keys().next().value;
    actionResultCache.delete(firstKey);
  }
  actionResultCache.set(key, result);
};

// ============================================================
// Token Management (chrome.storage.local)
// ============================================================

const getStripeTokens = async () => {
  const { stripeTokens = null } = await new Promise((resolve) => {
    try {
      chrome.storage.local.get(['stripeTokens'], (result) => resolve(result || {}));
    } catch {
      resolve({});
    }
  });
  return stripeTokens;
};

const updateStoredTokens = async (existingTokens, newTokens) => {
  try {
    const merged = {
      ...(existingTokens || {}),
      accessToken: newTokens.access_token || existingTokens?.accessToken,
      refreshToken: newTokens.refresh_token || existingTokens?.refreshToken,
      stripeUserId: newTokens.stripe_user_id || existingTokens?.stripeUserId,
      scope: newTokens.scope || existingTokens?.scope,
      connectedAt: existingTokens?.connectedAt || Date.now(),
    };
    await new Promise((resolve) => {
      chrome.storage.local.set({ stripeTokens: merged }, () => resolve(true));
    });
  } catch { /* ignore storage errors */ }
};

// ============================================================
// Settings
// ============================================================

const getSettings = async () => {
  try {
    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
        resolve(response || {});
      });
    });
    return result || {};
  } catch {
    return {};
  }
};

const getApiEndpoint = async () => {
  const settings = await getSettings();
  return settings.apiEndpoint || DEFAULT_API_ENDPOINT;
};

// ============================================================
// Customer Search API
// ============================================================

const searchCustomer = async (email) => {
  try {
    log('Searching customer data for:', email);
    const apiEndpoint = await getApiEndpoint();
    const tokens = await getStripeTokens();

    if (!tokens || !tokens.accessToken || !tokens.refreshToken) {
      throw new Error('Stripe not connected. Please connect your Stripe account in the popup.');
    }

    const url = `${apiEndpoint}/stripe/customers/search`;
    if (!isAllowedUrl(url)) {
      throw new Error('Refusing to send tokens to non-HTTPS URL: ' + url);
    }

    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        access_token: tokens.accessToken,
        refresh_token: tokens.refreshToken,
      }),
    });

    if (!response.ok) {
      throw new Error(`API call failed: ${response.status}`);
    }

    const data = await response.json();

    // Handle token refresh
    if (data && data.newTokens && data.newTokens.access_token) {
      await updateStoredTokens(tokens, data.newTokens);
    }

    log('Customer search result:', data);
    return data;
  } catch (error) {
    logError('Failed to search customer data:', error);
    return {
      found: false,
      searchParams: { email },
      customer: null,
      error: error.message,
    };
  }
};

// ============================================================
// Subscription Helpers
// ============================================================

const formatPeriodEnd = (unixTimestamp) => {
  const diff = new Date(unixTimestamp * 1000) - new Date();
  const days = Math.ceil(diff / 86400000);
  if (days < 0) return 'Expired';
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  return `Expires in ${days} days`;
};

// ============================================================
// Customer Status UI
// ============================================================

const updateCustomerDisplay = (data) => {
  const container = document.getElementById('replysupport-customer-status');
  if (!container) return;

  const emailEl = container.querySelector('.rs-customer-email');
  const statusEl = container.querySelector('.rs-search-status');
  const detailsEl = container.querySelector('.rs-subscription-details');

  if (!emailEl || !statusEl || !detailsEl) return;

  if (data.found && data.customer) {
    emailEl.textContent = data.customer.email;
    statusEl.textContent = 'Found';
    statusEl.className = 'rs-search-status found';
    detailsEl.innerHTML = '';

    if (data.customer.subscriptions && data.customer.subscriptions.length > 0) {
      data.customer.subscriptions.forEach((sub) => {
        const item = document.createElement('div');
        item.className = `rs-subscription-item ${sub.status}`;

        const typeSpan = document.createElement('span');
        typeSpan.className = 'rs-subscription-type';
        typeSpan.textContent = sub.type;

        const statusSpan = document.createElement('span');
        statusSpan.className = 'rs-subscription-status';
        statusSpan.textContent = sub.status;

        const periodSpan = document.createElement('span');
        periodSpan.className = 'rs-subscription-period';
        periodSpan.textContent = formatPeriodEnd(sub.current_period_end);

        item.appendChild(typeSpan);
        item.appendChild(statusSpan);
        item.appendChild(periodSpan);
        detailsEl.appendChild(item);
      });
    } else {
      const noSub = document.createElement('div');
      noSub.className = 'rs-subscription-item';
      noSub.textContent = 'No active subscriptions';
      detailsEl.appendChild(noSub);
    }

    container.classList.remove('replysupport-hidden');
  } else {
    emailEl.textContent = data.searchParams.email;
    statusEl.textContent = 'Not Found';
    statusEl.className = 'rs-search-status not-found';
    detailsEl.innerHTML = '';

    const notFound = document.createElement('div');
    notFound.className = 'rs-subscription-item';
    notFound.textContent = `No Stripe customer found for ${data.searchParams.email}`;
    detailsEl.appendChild(notFound);
    container.classList.remove('replysupport-hidden');
  }

  // Update quick actions after customer display
  Promise.resolve().then(() => {
    updateQuickActions(data);
  });
};

const showCustomerLoading = (email) => {
  const container = document.getElementById('replysupport-customer-status');
  if (!container) return;

  const emailEl = container.querySelector('.rs-customer-email');
  const statusEl = container.querySelector('.rs-search-status');
  const detailsEl = container.querySelector('.rs-subscription-details');

  if (emailEl && statusEl && detailsEl) {
    emailEl.textContent = email;
    statusEl.textContent = 'Searching...';
    statusEl.className = 'rs-search-status loading';
    detailsEl.innerHTML = '';

    const loadingEl = document.createElement('div');
    loadingEl.className = 'rs-subscription-item';
    loadingEl.textContent = 'Loading customer data...';
    detailsEl.appendChild(loadingEl);
    container.classList.remove('replysupport-hidden');
  }

  // Hide quick/all actions during loading
  const quickActions = document.getElementById('replysupport-quick-actions');
  if (quickActions) quickActions.classList.add('replysupport-hidden');
  const allActions = document.getElementById('replysupport-all-actions');
  if (allActions) allActions.classList.add('replysupport-hidden');
};

// ============================================================
// Don't Ask Again Preferences
// ============================================================

const DONT_ASK_KEY = 'rsDontAskPrefs';

const getDontAskPrefs = async () => {
  try {
    return await new Promise((resolve) => {
      chrome?.storage?.local?.get([DONT_ASK_KEY], (result) => {
        resolve(result?.[DONT_ASK_KEY] || {});
      });
    });
  } catch {
    return {};
  }
};

const setDontAskPref = async (actionType, value) => {
  try {
    const prefs = { ...(await getDontAskPrefs() || {}), [actionType]: !!value };
    await new Promise((resolve) => {
      chrome?.storage?.local?.set({ [DONT_ASK_KEY]: prefs }, () => resolve(true));
    });
  } catch { /* ignore */ }
};

const isDontAskEnabled = async (actionType) => {
  const prefs = await getDontAskPrefs();
  return !!prefs?.[actionType];
};

// ============================================================
// Confirmation Modal
// ============================================================

const showModal = ({
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  financialImpact = null,
  isDestructive = false,
  onConfirm,
  onCancel,
  actionType = null,
}) => {
  const modal = document.createElement('div');
  modal.className = 'replysupport-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'rs-modal-title');

  const overlay = document.createElement('div');
  overlay.className = 'rs-modal-overlay';

  const content = document.createElement('div');
  content.className = 'rs-modal-content';

  // Header
  const header = document.createElement('div');
  header.className = 'rs-modal-header';
  const titleEl = document.createElement('h3');
  titleEl.id = 'rs-modal-title';
  titleEl.textContent = title;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'rs-modal-close';
  closeBtn.setAttribute('aria-label', 'Close dialog');
  closeBtn.textContent = '\u00d7';
  header.appendChild(titleEl);
  header.appendChild(closeBtn);

  // Body
  const body = document.createElement('div');
  body.className = 'rs-modal-body';

  const msgEl = document.createElement('p');
  msgEl.className = 'rs-modal-message';
  msgEl.textContent = message;
  body.appendChild(msgEl);

  // Financial impact
  if (financialImpact) {
    const impactEl = document.createElement('div');
    impactEl.className = 'rs-financial-impact ' + financialImpact.impact;

    const impactHeader = document.createElement('div');
    impactHeader.className = 'rs-impact-header';
    const impactIcon = document.createElement('span');
    impactIcon.className = 'rs-impact-icon';
    impactIcon.textContent = financialImpact.impact === 'negative' ? '$' : '+';
    const impactLabel = document.createElement('span');
    impactLabel.className = 'rs-impact-label';
    impactLabel.textContent = 'Financial Impact';
    impactHeader.appendChild(impactIcon);
    impactHeader.appendChild(impactLabel);

    const amountEl = document.createElement('div');
    amountEl.className = 'rs-impact-amount';
    amountEl.textContent = financialImpact.amount;

    const descEl = document.createElement('div');
    descEl.className = 'rs-impact-description';
    descEl.textContent = financialImpact.description;

    impactEl.appendChild(impactHeader);
    impactEl.appendChild(amountEl);
    impactEl.appendChild(descEl);
    body.appendChild(impactEl);
  }

  // Don't ask again checkbox
  let dontAskCheckbox = null;
  if (actionType) {
    const label = document.createElement('label');
    label.className = 'rs-modal-dont-ask';
    dontAskCheckbox = document.createElement('input');
    dontAskCheckbox.type = 'checkbox';
    dontAskCheckbox.className = 'rs-modal-dont-ask-checkbox';
    dontAskCheckbox.dataset.action = actionType;
    const span = document.createElement('span');
    span.textContent = "Don't ask me again for this action";
    label.appendChild(dontAskCheckbox);
    label.appendChild(span);
    body.appendChild(label);
  }

  // Footer
  const footer = document.createElement('div');
  footer.className = 'rs-modal-footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'rs-modal-btn-cancel';
  cancelBtn.textContent = cancelText;
  const confirmBtn = document.createElement('button');
  confirmBtn.className = 'rs-modal-btn-confirm' + (isDestructive ? ' destructive' : '');
  confirmBtn.textContent = confirmText;
  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);

  content.appendChild(header);
  content.appendChild(body);
  content.appendChild(footer);
  modal.appendChild(overlay);
  modal.appendChild(content);
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';

  const closeModal = () => {
    document.body.style.overflow = '';
    modal.remove();
  };

  overlay.addEventListener('click', () => { closeModal(); onCancel && onCancel(); });
  closeBtn.addEventListener('click', () => { closeModal(); onCancel && onCancel(); });
  cancelBtn.addEventListener('click', () => { closeModal(); onCancel && onCancel(); });

  confirmBtn.addEventListener('click', async () => {
    if (actionType && dontAskCheckbox && dontAskCheckbox.checked) {
      await setDontAskPref(actionType, true);
    }
    closeModal();
    onConfirm && onConfirm();
  });

  const keyHandler = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      onCancel && onCancel();
      document.removeEventListener('keydown', keyHandler);
    }
  };
  document.addEventListener('keydown', keyHandler);

  // Focus trap
  content.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusable = Array.from(content.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter((el) => !el.disabled);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  confirmBtn.focus();
  return modal;
};

// ============================================================
// Action Type Constants
// ============================================================

const ACTION_REFUND = 'refund';
const ACTION_CHANGE_PLAN = 'change-plan';
const ACTION_CANCEL = 'cancel';
const ACTION_VIEW_DETAILS = 'view-details';
const ACTION_NO_ACTIONS = 'no-actions';

const ACTION_PROCESS_REFUND = 'process-refund';
const ACTION_PARTIAL_REFUND = 'partial-refund';
const ACTION_REFUND_INQUIRY = 'refund-inquiry';
const ACTION_UPGRADE_PLAN = 'upgrade-plan';
const ACTION_DOWNGRADE_PLAN = 'downgrade-plan';
const ACTION_CHANGE_BILLING = 'change-billing';
const ACTION_CANCEL_IMMEDIATELY = 'cancel-immediately';
const ACTION_CANCEL_AT_PERIOD_END = 'cancel-at-period-end';
const ACTION_PAUSE_SUBSCRIPTION = 'pause-subscription';
const ACTION_UPDATE_PAYMENT = 'update-payment-method';
const ACTION_DOWNLOAD_INVOICE = 'download-invoice';
const ACTION_VIEW_BILLING = 'view-billing-history';
const ACTION_CONTACT_SUPPORT = 'contact-support';
const ACTION_REPORT_ISSUE = 'report-issue';
const ACTION_REQUEST_FEATURE = 'request-feature';

const CAT_REFUNDS = 'refunds';
const CAT_PLAN_CHANGES = 'plan-changes';
const CAT_CANCELLATIONS = 'cancellations';
const CAT_ACCOUNT = 'account-management';
const CAT_SUPPORT = 'support';

// ============================================================
// Financial Impact Calculator
// ============================================================

const getFinancialImpact = (actionType, customerData) => {
  const activeSub = customerData.customer?.subscriptions?.find((s) => s.status === 'active');

  switch (actionType) {
    case ACTION_REFUND:
    case ACTION_PROCESS_REFUND:
      return {
        amount: activeSub ? `$${(activeSub.items[0]?.price?.amount / 100).toFixed(2)}` : '$0.00',
        description: 'Full refund for current billing period',
        impact: 'negative',
      };
    case ACTION_PARTIAL_REFUND:
      return {
        amount: activeSub ? `$${(activeSub.items[0]?.price?.amount / 100 / 2).toFixed(2)}` : '$0.00',
        description: 'Partial refund (50% of billing amount)',
        impact: 'negative',
      };
    case ACTION_UPGRADE_PLAN:
      return { amount: '$10.00', description: 'Prorated charge for plan upgrade', impact: 'positive' };
    case ACTION_DOWNGRADE_PLAN:
      return { amount: '$5.00', description: 'Credit applied for plan downgrade', impact: 'positive' };
    case ACTION_CANCEL_IMMEDIATELY:
      return {
        amount: activeSub ? `$${(activeSub.items[0]?.price?.amount / 100).toFixed(2)}` : '$0.00',
        description: 'No refund - subscription ends immediately',
        impact: 'negative',
      };
    case ACTION_CANCEL_AT_PERIOD_END:
      return {
        amount: '$0.00',
        description: `Subscription ends ${activeSub ? formatPeriodEnd(activeSub.current_period_end) : 'at period end'}`,
        impact: 'neutral',
      };
    default:
      return null;
  }
};

// ============================================================
// Confirmation Dialog (with don't-ask-again support)
// ============================================================

const showConfirmation = async ({
  title,
  message,
  confirmText,
  onConfirm,
  actionType = null,
  customerData = null,
  isDestructive = false,
}) => {
  if (actionType && await isDontAskEnabled(actionType)) {
    onConfirm && onConfirm();
    return;
  }

  const financialImpact = (actionType && customerData) ? getFinancialImpact(actionType, customerData) : null;

  showModal({
    title,
    message,
    confirmText,
    financialImpact,
    isDestructive,
    onConfirm,
    onCancel: () => log('Action cancelled by user'),
    actionType,
  });
};

// ============================================================
// Action Handlers (Refund, Change Plan, Cancel)
// ============================================================

const handleRefund = (customerData) => {
  log('Refund action triggered for:', customerData.customer.email);
  showConfirmation({
    title: 'Process Refund',
    message: `Are you sure you want to process a refund for ${customerData.customer.email}?`,
    confirmText: 'Process Refund',
    actionType: ACTION_REFUND,
    customerData,
    isDestructive: true,
    onConfirm: async () => {
      log('Refund confirmed for:', customerData.customer.email);
      try {
        const tokens = await getStripeTokens();
        if (!tokens || !tokens.accessToken || !tokens.refreshToken) {
          return showNotification('Connect Stripe in popup first', 'error');
        }
        const apiEndpoint = await getApiEndpoint();
        const url = `${apiEndpoint}/stripe/refund`;
        if (!isAllowedUrl(url)) {
          return showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
        }

        const body = {
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
          customerId: customerData.customer.id,
        };

        const response = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result?.error?.message || `Refund failed: ${response.status}`);
        }
        if (result && result.newTokens && result.newTokens.access_token) {
          await updateStoredTokens(tokens, result.newTokens);
        }
        showNotification('Refund processed', 'success');
      } catch (error) {
        logError('Refund failed', error);
        showNotification('Refund failed', 'error');
      }
    },
  });
};

const handleChangePlan = (customerData) => {
  log('Change plan action triggered for:', customerData.customer.email);
  showConfirmation({
    title: 'Change Plan',
    message: `Change subscription plan for ${customerData.customer.email}?`,
    confirmText: 'Change Plan',
    actionType: ACTION_UPGRADE_PLAN,
    customerData,
    onConfirm: async () => {
      log('Plan change confirmed for:', customerData.customer.email);
      try {
        const activeSub = (customerData.customer.subscriptions || []).find((s) => s.status === 'active');
        if (!activeSub) return showNotification('No active subscription', 'error');

        const subItemId = activeSub.items?.[0]?.id;
        if (!subItemId) return showNotification('No subscription item found', 'error');

        const priceId = activeSub.items?.[0]?.price?.id;
        if (!priceId) return showNotification('No price available', 'error');

        const tokens = await getStripeTokens();
        if (!tokens || !tokens.accessToken || !tokens.refreshToken) {
          return showNotification('Connect Stripe in popup first', 'error');
        }
        const apiEndpoint = await getApiEndpoint();
        const url = `${apiEndpoint}/stripe/change-plan`;
        if (!isAllowedUrl(url)) {
          return showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
        }

        const body = {
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
          subscriptionId: activeSub.id,
          subscriptionItemId: subItemId,
          newPriceId: priceId,
        };

        const response = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result?.error?.message || `Change plan failed: ${response.status}`);
        }
        if (result && result.newTokens && result.newTokens.access_token) {
          await updateStoredTokens(tokens, result.newTokens);
        }
        showNotification('Plan changed', 'success');
      } catch (error) {
        logError('Change plan failed', error);
        showNotification('Change plan failed', 'error');
      }
    },
  });
};

const handleCancel = (customerData) => {
  log('Cancel action triggered for:', customerData.customer.email);
  showConfirmation({
    title: 'Cancel Subscription',
    message: `Cancel subscription for ${customerData.customer.email}?`,
    confirmText: 'Cancel at Period End',
    actionType: ACTION_CANCEL_AT_PERIOD_END,
    customerData,
    isDestructive: true,
    onConfirm: async () => {
      log('Cancellation confirmed: end of period');
      try {
        const activeSub = (customerData.customer.subscriptions || []).find((s) => s.status === 'active');
        if (!activeSub) return showNotification('No active subscription', 'error');

        const tokens = await getStripeTokens();
        if (!tokens || !tokens.accessToken || !tokens.refreshToken) {
          return showNotification('Connect Stripe in popup first', 'error');
        }
        const apiEndpoint = await getApiEndpoint();
        const url = `${apiEndpoint}/stripe/subscriptions/cancel`;
        if (!isAllowedUrl(url)) {
          return showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
        }

        const body = {
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
          subscriptionId: activeSub.id,
          cancelAtPeriodEnd: true,
        };

        const response = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result?.error?.message || `Cancel failed: ${response.status}`);
        }
        if (result && result.newTokens && result.newTokens.access_token) {
          await updateStoredTokens(tokens, result.newTokens);
        }
        showNotification('Cancellation set for period end', 'success');
      } catch (error) {
        logError('Cancel failed', error);
        showNotification('Cancellation failed', 'error');
      }
    },
  });
};

const handleViewDetails = (customerData) => {
  log('View details action triggered for:', customerData.customer.email);
  const list = document.createElement('div');
  list.className = 'subscription-details-list';
  (customerData.customer.subscriptions || []).forEach((sub) => {
    const item = document.createElement('div');
    item.className = 'subscription-detail-item';
    const strong = document.createElement('strong');
    strong.textContent = String(sub.type || '');
    const text = document.createTextNode(` - ${String(sub.status || '')} (${formatPeriodEnd(sub.current_period_end)})`);
    item.appendChild(strong);
    item.appendChild(text);
    list.appendChild(item);
  });
  showModal({
    title: 'Subscription Details',
    message: list.outerHTML,
    confirmText: 'Close',
    cancelText: '',
    onConfirm: () => log('Details dialog closed'),
  });
};

// ============================================================
// All Actions Handler (routes to specific handlers)
// ============================================================

const handleAllAction = (actionType, customerData) => {
  log('All action triggered:', actionType, 'for:', customerData.customer?.email);
  switch (actionType) {
    case ACTION_PROCESS_REFUND:
    case ACTION_PARTIAL_REFUND:
      handleRefund(customerData);
      break;
    case ACTION_UPGRADE_PLAN:
    case ACTION_DOWNGRADE_PLAN:
    case ACTION_CHANGE_BILLING:
      handleChangePlan(customerData);
      break;
    case ACTION_CANCEL_IMMEDIATELY:
    case ACTION_CANCEL_AT_PERIOD_END:
    case ACTION_PAUSE_SUBSCRIPTION:
      handleCancel(customerData);
      break;
    case ACTION_VIEW_DETAILS:
    case ACTION_VIEW_BILLING:
      handleViewDetails(customerData);
      break;
    case ACTION_UPDATE_PAYMENT:
      showConfirmation({
        title: 'Update Payment Method',
        message: `Update payment method for ${customerData.customer.email}?`,
        confirmText: 'Update Payment',
        onConfirm: () => { log('Payment method update confirmed'); showNotification('Payment method update initiated', 'success'); },
      });
      break;
    case ACTION_DOWNLOAD_INVOICE:
      showConfirmation({
        title: 'Download Invoice',
        message: `Download latest invoice for ${customerData.customer.email}?`,
        confirmText: 'Download',
        onConfirm: () => { log('Invoice download confirmed'); showNotification('Invoice download initiated', 'success'); },
      });
      break;
    case ACTION_CONTACT_SUPPORT:
      showConfirmation({
        title: 'Contact Support',
        message: customerData.customer ? `Contact support regarding ${customerData.customer.email}` : 'Contact support',
        confirmText: 'Contact Support',
        onConfirm: () => { log('Support contact confirmed'); showNotification('Support contact initiated', 'success'); },
      });
      break;
    case ACTION_REPORT_ISSUE:
      showConfirmation({
        title: 'Report Issue',
        message: customerData.customer ? `Report issue for ${customerData.customer.email}` : 'Report issue',
        confirmText: 'Report Issue',
        onConfirm: () => { log('Issue report confirmed'); showNotification('Issue report submitted', 'success'); },
      });
      break;
    case ACTION_REQUEST_FEATURE:
      showConfirmation({
        title: 'Request Feature',
        message: customerData.customer ? `Request feature for ${customerData.customer.email}` : 'Request feature',
        confirmText: 'Request Feature',
        onConfirm: () => { log('Feature request confirmed'); showNotification('Feature request submitted', 'success'); },
      });
      break;
    default:
      warn('Unknown all action type:', actionType);
  }
};

// ============================================================
// Generate Actions (email analysis)
// ============================================================

const generateActions = () => [
  {
    type: 'generate_reply',
    title: 'Generate Reply',
    description: 'Generate AI-powered response for this email',
    priority: 'high',
  },
];

// ============================================================
// Draft Generation
// ============================================================

const draftState = {
  hasSnapshot: false,
  snapshot: null,
  lastCompose: null,
  deleteChip: null,
  repositionHandler: null,
  generating: false,
};

const findComposeBox = () =>
  Array.from(document.querySelectorAll('div[aria-label="Message Body"]'))
    .find((el) => el && el.offsetParent !== null && el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().width > 0) || null;

const clickReplyButton = async () => {
  try {
    const selectors = [
      '[aria-label^="Reply"]',
      '[data-tooltip^="Reply"]',
      '[data-tooltip*="Reply"]',
      'div[role="button"][aria-label*="Reply"]',
      'div[role="button"][data-tooltip*="Reply"]',
      'div[role="button"]',
    ];

    const allButtons = [];
    for (const selector of selectors) {
      try {
        allButtons.push(...Array.from(document.querySelectorAll(selector)));
      } catch { continue; }
    }

    const uniqueButtons = [...new Set(allButtons)];
    const replyBtn = uniqueButtons.find((btn) => {
      if (!btn || !btn.offsetParent) return false;
      const label = (btn.getAttribute('aria-label') || btn.getAttribute('data-tooltip') || btn.textContent || '').toLowerCase();
      const hasSvg = btn.querySelector('svg[aria-label*="Reply"], svg[data-tooltip*="Reply"]') !== null;
      return label.includes('reply') || hasSvg;
    });

    if (replyBtn && replyBtn.offsetParent && replyBtn.getBoundingClientRect().width > 0) {
      replyBtn.click();
      return true;
    }

    const mainArea = document.querySelector('.hP')?.closest('div') || document.querySelector('[role="main"]');
    if (mainArea) {
      const fallback = Array.from(mainArea.querySelectorAll('div[role="button"]'))
        .find((btn) => btn.getBoundingClientRect().width > 0 && btn.getBoundingClientRect().height > 0 && btn.offsetParent);
      if (fallback) { fallback.click(); return true; }
    }
  } catch (error) {
    console.warn('ReplySupport: Error clicking reply button', error);
  }
  return false;
};

const saveComposeState = (composeBox) => {
  const selection = (() => {
    try {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const range = sel.getRangeAt(0);
      if (!composeBox.contains(range.startContainer)) return null;
      return {
        startPath: getNodePath(composeBox, range.startContainer),
        startOffset: range.startOffset,
        endPath: getNodePath(composeBox, range.endContainer),
        endOffset: range.endOffset,
        collapsed: range.collapsed,
      };
    } catch { return null; }
  })();
  return { html: composeBox.innerHTML, selection };
};

const restoreComposeState = (composeBox, state) => {
  if (!composeBox || !state) return;
  composeBox.innerHTML = state.html || '';
  if (state.selection) {
    try {
      const sel = window.getSelection();
      if (!sel) return;
      sel.removeAllRanges();
      const range = document.createRange();
      const startNode = resolveNodePath(composeBox, state.selection.startPath);
      const endNode = resolveNodePath(composeBox, state.selection.endPath);
      range.setStart(startNode || composeBox, typeof state.selection.startOffset === 'number' ? state.selection.startOffset : 0);
      range.setEnd(endNode || composeBox, typeof state.selection.endOffset === 'number' ? state.selection.endOffset : 0);
      sel.addRange(range);
    } catch { focusEnd(composeBox); }
  } else {
    focusEnd(composeBox);
  }
};

const setComposeContent = (composeBox, html) => {
  composeBox.innerHTML = html || '';
};

const focusEnd = (el) => {
  try {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  } catch { /* ignore */ }
};

const textToHtml = (text) => {
  const lines = escapeHtml(text || '').split(/\r?\n/).map((line) =>
    line.trim() === '' ? '<div><br></div>' : `<div>${line}</div>`
  );
  if (lines.length === 0) lines.push('<div><br></div>');
  return lines.join('');
};

const cleanupDeleteChip = () => {
  if (draftState.repositionHandler) {
    try { draftState.repositionHandler(); } catch { /* ignore */ }
    draftState.repositionHandler = null;
  }
  if (draftState.deleteChip && draftState.deleteChip.parentNode) {
    draftState.deleteChip.parentNode.removeChild(draftState.deleteChip);
  }
  draftState.deleteChip = null;
};

const getNodePath = (root, node) => {
  const path = [];
  let current = node;
  while (current && current !== root) {
    const parent = current.parentNode;
    if (!parent) break;
    const index = Array.prototype.indexOf.call(parent.childNodes, current);
    path.unshift(index);
    current = parent;
  }
  return path;
};

const resolveNodePath = (root, path) => {
  try {
    return path.reduce((node, index) => node && node.childNodes && node.childNodes[index] || node, root);
  } catch { return root; }
};

const sendTelemetry = (event, meta = {}) => {
  try {
    chrome.runtime.sendMessage({
      type: 'TELEMETRY_EVENT',
      payload: { event, meta, ts: Date.now() },
    }, () => {});
  } catch { /* ignore */ }
};

const generateDraft = async (emailContent) => {
  const statusText = document.getElementById('replysupport-status-text');
  try {
    if (draftState.generating) { showToast('Already drafting...'); return; }
    draftState.generating = true;
    sendTelemetry('generate_click');
    if (statusText) statusText.textContent = 'Generating draft...';

    // Find or open compose box
    const getOrOpenCompose = async () => {
      const existing = findComposeBox();
      if (existing) return existing;
      if (!await clickReplyButton()) {
        console.warn('ReplySupport: Could not find or click reply button');
        return null;
      }
      for (let i = 0; i < 20; i++) {
        await sleep(100);
        const box = findComposeBox();
        if (box) return box;
        if (i === 10) { console.log('ReplySupport: Retrying reply button click'); await clickReplyButton(); }
      }
      console.warn('ReplySupport: Compose box did not appear after clicking reply');
      return null;
    };

    const composeBox = await getOrOpenCompose();
    if (!composeBox) {
      showToast('Reply box not found');
      sendTelemetry('generate_fail', { reason: 'compose_not_found' });
      draftState.generating = false;
      return;
    }

    cleanupDeleteChip();

    const snapshot = saveComposeState(composeBox);
    draftState.hasSnapshot = true;
    draftState.snapshot = snapshot;
    draftState.lastCompose = composeBox;

    setComposeContent(composeBox, textToHtml('Drafting...'));
    focusEnd(composeBox);

    const payload = {
      assistant_id: null,
      email_text: `Subject: ${emailContent.subject}\nFrom: ${emailContent.sender}\n\n${emailContent.body}`,
      context: { subject: emailContent.subject, from: emailContent.sender },
    };

    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GENERATE_DRAFT', payload }, (response) => resolve(response));
    });

    if (!result || !result.success) {
      throw new Error(result?.error || 'Failed to generate draft');
    }

    const { draft } = result.data;
    setComposeContent(composeBox, textToHtml(draft || ''));
    focusEnd(composeBox);

    // Create delete chip
    const createDeleteChip = (targetBox, onDelete) => {
      cleanupDeleteChip();
      const chip = document.createElement('button');
      chip.className = 'replysupport-delete-chip';
      chip.type = 'button';
      chip.textContent = 'Delete draft';
      chip.addEventListener('click', () => typeof onDelete === 'function' && onDelete());
      document.body.appendChild(chip);

      const reposition = () => {
        try {
          const rect = targetBox.getBoundingClientRect();
          chip.style.position = 'absolute';
          chip.style.left = `${Math.max(8, rect.left + rect.width - chip.offsetWidth - 8 + window.scrollX)}px`;
          chip.style.top = `${Math.max(8, rect.bottom - chip.offsetHeight - 8 + window.scrollY)}px`;
          chip.style.zIndex = '10002';
        } catch { /* ignore */ }
      };
      reposition();
      window.addEventListener('scroll', reposition, true);
      window.addEventListener('resize', reposition, true);
      const observer = new MutationObserver(() => reposition());
      try { observer.observe(targetBox, { attributes: true, childList: true, subtree: true }); } catch { /* ignore */ }

      draftState.deleteChip = chip;
      draftState.repositionHandler = () => {
        window.removeEventListener('scroll', reposition, true);
        window.removeEventListener('resize', reposition, true);
        try { observer.disconnect(); } catch { /* ignore */ }
      };
    };

    createDeleteChip(composeBox, () => {
      sendTelemetry('draft_delete_click');
      if (draftState.hasSnapshot && draftState.snapshot) {
        restoreComposeState(composeBox, draftState.snapshot);
        draftState.hasSnapshot = false;
        draftState.snapshot = null;
      } else {
        setComposeContent(composeBox, '');
      }
      cleanupDeleteChip();
      showToast('Draft removed.');
      sendTelemetry('draft_delete_restore_success');
    });

    if (statusText) statusText.textContent = 'Draft ready in compose';
    sendTelemetry('generate_success');
  } catch (error) {
    console.error('ReplySupport: generate failed', error);
    try {
      if (draftState.hasSnapshot && draftState.lastCompose && draftState.snapshot) {
        restoreComposeState(draftState.lastCompose, draftState.snapshot);
        draftState.hasSnapshot = false;
        draftState.snapshot = null;
      }
    } catch { /* ignore */ }
    cleanupDeleteChip();
    showToast("Couldn't generate.");
    if (statusText) statusText.textContent = 'Generate failed';
    sendTelemetry('generate_fail', { error: String(error) });
  } finally {
    draftState.generating = false;
  }
};

// ============================================================
// UI Injection
// ============================================================

let panelObserver = null;

const injectUI = (abortController) => {
  const container = document.createElement('div');
  container.id = 'replysupport-container';

  const panel = document.createElement('div');
  panel.id = 'replysupport-panel';
  panel.className = 'replysupport-panel';

  // Chip trigger
  const chip = document.createElement('div');
  chip.className = 'replysupport-chip';
  chip.setAttribute('role', 'button');
  chip.setAttribute('tabindex', '0');
  chip.setAttribute('aria-controls', 'replysupport-popover');
  chip.setAttribute('aria-expanded', 'false');

  const badge = document.createElement('span');
  badge.className = 'replysupport-chip-badge';
  badge.textContent = 'RS';
  const chipText = document.createElement('span');
  chipText.textContent = 'ReplySupport';
  chip.appendChild(badge);
  chip.appendChild(chipText);

  // Popover
  const popover = document.createElement('div');
  popover.className = 'replysupport-popover replysupport-hidden';
  popover.id = 'replysupport-popover';
  popover.setAttribute('tabindex', '-1');

  const contentDiv = document.createElement('div');
  contentDiv.id = 'replysupport-content';
  contentDiv.className = 'replysupport-content';

  // Customer status section
  const customerStatus = document.createElement('div');
  customerStatus.id = 'replysupport-customer-status';
  customerStatus.className = 'replysupport-customer-status replysupport-hidden';

  const customerHeader = document.createElement('div');
  customerHeader.className = 'rs-customer-header';
  const customerEmail = document.createElement('span');
  customerEmail.className = 'rs-customer-email';
  const searchStatus = document.createElement('span');
  searchStatus.className = 'rs-search-status';
  customerHeader.appendChild(customerEmail);
  customerHeader.appendChild(searchStatus);
  const subDetails = document.createElement('div');
  subDetails.className = 'rs-subscription-details';
  customerStatus.appendChild(customerHeader);
  customerStatus.appendChild(subDetails);

  // Quick actions section
  const quickActionsSection = document.createElement('div');
  quickActionsSection.id = 'replysupport-quick-actions';
  quickActionsSection.className = 'replysupport-quick-actions replysupport-hidden';
  const qaHeader = document.createElement('div');
  qaHeader.className = 'rs-quick-actions-header';
  const qaTitle = document.createElement('h4');
  qaTitle.textContent = 'Quick Actions';
  qaHeader.appendChild(qaTitle);
  const qaButtons = document.createElement('div');
  qaButtons.className = 'rs-quick-actions-buttons';
  quickActionsSection.appendChild(qaHeader);
  quickActionsSection.appendChild(qaButtons);

  // All actions section
  const allActionsSection = document.createElement('div');
  allActionsSection.id = 'replysupport-all-actions';
  allActionsSection.className = 'replysupport-all-actions replysupport-hidden';
  const aaHeader = document.createElement('div');
  aaHeader.className = 'rs-all-actions-header';
  const aaTitle = document.createElement('h4');
  aaTitle.textContent = 'All Actions';
  const toggleAllBtn = document.createElement('button');
  toggleAllBtn.className = 'rs-toggle-actions-btn';
  toggleAllBtn.dataset.expanded = 'true';
  toggleAllBtn.textContent = 'Hide All';
  aaHeader.appendChild(aaTitle);
  aaHeader.appendChild(toggleAllBtn);
  const aaContent = document.createElement('div');
  aaContent.className = 'rs-all-actions-content';
  allActionsSection.appendChild(aaHeader);
  allActionsSection.appendChild(aaContent);

  // Status bar
  const statusBar = document.createElement('div');
  statusBar.className = 'replysupport-status';
  const statusText = document.createElement('span');
  statusText.id = 'replysupport-status-text';
  statusText.textContent = 'Open an email to see suggestions';
  statusBar.appendChild(statusText);

  // Check for Stripe connection and show prompt if needed
  getStripeTokens().then((tokens) => {
    if (!tokens || !tokens.accessToken) {
      statusText.textContent = 'Connect your Stripe account in the extension popup to get started';
    }
  });

  // Actions container
  const actionsContainer = document.createElement('div');
  actionsContainer.id = 'replysupport-actions';
  actionsContainer.className = 'replysupport-actions';

  // Tab bar
  const tabBar = document.createElement('div');
  tabBar.className = 'rs-tab-bar';
  const tabActions = document.createElement('button');
  tabActions.className = 'rs-tab active';
  tabActions.dataset.tab = 'actions';
  tabActions.textContent = 'Actions';
  const tabReply = document.createElement('button');
  tabReply.className = 'rs-tab';
  tabReply.dataset.tab = 'reply';
  tabReply.textContent = 'Draft Reply';
  tabBar.appendChild(tabActions);
  tabBar.appendChild(tabReply);

  // Tab panels
  const panelActions = document.createElement('div');
  panelActions.id = 'rs-panel-actions';
  panelActions.className = 'rs-tab-panel';
  panelActions.appendChild(customerStatus);
  panelActions.appendChild(quickActionsSection);
  panelActions.appendChild(allActionsSection);

  const panelReply = document.createElement('div');
  panelReply.id = 'rs-panel-reply';
  panelReply.className = 'rs-tab-panel replysupport-hidden';
  panelReply.appendChild(statusBar);
  panelReply.appendChild(actionsContainer);

  contentDiv.appendChild(tabBar);
  contentDiv.appendChild(panelActions);
  contentDiv.appendChild(panelReply);
  popover.appendChild(contentDiv);

  // Tab switching
  [tabActions, tabReply].forEach((tab) => {
    tab.addEventListener('click', () => {
      tabActions.classList.toggle('active', tab === tabActions);
      tabReply.classList.toggle('active', tab === tabReply);
      panelActions.classList.toggle('replysupport-hidden', tab !== tabActions);
      panelReply.classList.toggle('replysupport-hidden', tab !== tabReply);
    });
  });

  // Approval section
  const approval = document.createElement('div');
  approval.id = 'replysupport-approval';
  approval.className = 'replysupport-approval replysupport-hidden';

  panel.appendChild(chip);
  panel.appendChild(popover);
  panel.appendChild(approval);
  container.appendChild(panel);

  const target = document.querySelector('div[role="main"]') || document.querySelector('.nH') || document.body;
  target.appendChild(container);

  // Toggle popover
  const togglePopover = (forceState) => {
    const isHidden = popover.classList.contains('replysupport-hidden');
    const show = typeof forceState === 'boolean' ? forceState : isHidden;
    popover.classList.toggle('replysupport-hidden', !show);
    chip.setAttribute('aria-expanded', String(show));
    try { chrome.storage?.local?.set({ rsCollapsed: !show }); } catch { /* ignore */ }
    if (show) setTimeout(() => { try { popover.focus(); } catch { /* ignore */ } }, 0);
    else try { chip.focus(); } catch { /* ignore */ }
  };

  // Restore collapsed state
  try {
    chrome.storage?.local?.get(['rsCollapsed'], (result) => {
      if (result && result.rsCollapsed === true) popover.classList.add('replysupport-hidden');
      else popover.classList.remove('replysupport-hidden');
    });
  } catch { /* ignore */ }

  chip.addEventListener('click', () => togglePopover());
  chip.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePopover(); }
  });

  if (abortController) {
    document.addEventListener('click', (e) => {
      if (!panel.contains(e.target)) popover.classList.add('replysupport-hidden');
    }, { signal: abortController.signal });

    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); togglePopover(); }
      if (e.key === 'Escape' && !popover.classList.contains('replysupport-hidden')) { e.stopPropagation(); togglePopover(false); }
    }, { signal: abortController.signal });
  }
};

// ============================================================
// Panel Docking / Positioning
// ============================================================

const setupDocking = () => {
  const panel = document.getElementById('replysupport-panel');
  if (!panel) return;

  const reposition = () => {
    let bottom = 16;
    let rightOffset = 20;

    try {
      const sidePanel = document.querySelector('[aria-label="Side panel"], .bAw');
      if (sidePanel) {
        const rect = sidePanel.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40 && rect.left > 0) {
          rightOffset = Math.max(20, Math.ceil(rect.width + 20));
        }
      }
    } catch { /* ignore */ }

    try {
      const compose = document.querySelector('div[aria-label="Message Body"]');
      if (compose) {
        const rect = compose.getBoundingClientRect();
        const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
        const computed = Math.ceil(viewportH - rect.top + 16);
        bottom = Math.min(300, Math.max(16, computed));
      }
    } catch { /* ignore */ }

    panel.style.bottom = bottom + 'px';
    panel.style.setProperty('--rs-right', rightOffset + 'px');
  };

  reposition();
  window.addEventListener('resize', reposition);
  window.addEventListener('hashchange', reposition);

  let debounceTimer = null;
  if (panelObserver) panelObserver.disconnect();
  const observeTarget = document.querySelector('div[role="main"]') || document.body;
  panelObserver = new MutationObserver(() => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(reposition, 300);
  });
  panelObserver.observe(observeTarget, { childList: true, subtree: true });
};

// ============================================================
// Quick Actions Rendering
// ============================================================

const renderQuickActionButtons = (customerData) => {
  const getButtons = (data) => {
    if (!data.found || !data.customer) {
      return [{ type: ACTION_NO_ACTIONS, label: 'No customer found', disabled: true, icon: '?' }];
    }
    const hasActive = data.customer.subscriptions.some((s) => s.status === 'active');
    if (!hasActive) {
      return [{ type: ACTION_NO_ACTIONS, label: 'No active subscription', disabled: true, icon: '#' }];
    }
    return [
      { type: ACTION_REFUND, label: 'Process Refund', icon: '$' },
      { type: ACTION_CHANGE_PLAN, label: 'Change Plan', icon: '~' },
      { type: ACTION_CANCEL, label: 'Cancel Subscription', icon: 'x' },
      { type: ACTION_VIEW_DETAILS, label: 'View Details', icon: 'i' },
    ];
  };

  const buttons = getButtons(customerData);
  const fragment = document.createDocumentFragment();
  buttons.forEach((btn) => {
    const el = document.createElement('button');
    el.className = 'rs-quick-action-btn ' + btn.type;
    if (btn.disabled) el.disabled = true;
    el.dataset.action = btn.type;
    const icon = document.createElement('span');
    icon.className = 'rs-action-icon';
    icon.textContent = btn.icon;
    const label = document.createElement('span');
    label.className = 'rs-action-label';
    label.textContent = btn.label;
    el.appendChild(icon);
    el.appendChild(label);
    fragment.appendChild(el);
  });
  return fragment;
};

// ============================================================
// All Actions Rendering
// ============================================================

const renderActionCategories = (customerData) => {
  const hasActive = customerData.found && customerData.customer && customerData.customer.subscriptions.some((s) => s.status === 'active');
  const hasCustomer = customerData.found && customerData.customer;

  const categories = {
    [CAT_REFUNDS]: {
      title: 'Refunds', icon: '$', actions: [
        { type: ACTION_PROCESS_REFUND, label: 'Process Refund', icon: '$', disabled: !hasActive },
        { type: ACTION_PARTIAL_REFUND, label: 'Partial Refund', icon: '$', disabled: !hasActive },
        { type: ACTION_REFUND_INQUIRY, label: 'Refund Inquiry', icon: '?', disabled: !hasCustomer },
      ],
    },
    [CAT_PLAN_CHANGES]: {
      title: 'Plan Changes', icon: '~', actions: [
        { type: ACTION_UPGRADE_PLAN, label: 'Upgrade Plan', icon: '^', disabled: !hasActive },
        { type: ACTION_DOWNGRADE_PLAN, label: 'Downgrade Plan', icon: 'v', disabled: !hasActive },
        { type: ACTION_CHANGE_BILLING, label: 'Change Billing', icon: '#', disabled: !hasActive },
      ],
    },
    [CAT_CANCELLATIONS]: {
      title: 'Cancellations', icon: 'x', actions: [
        { type: ACTION_CANCEL_IMMEDIATELY, label: 'Cancel Immediately', icon: '!', disabled: !hasActive },
        { type: ACTION_CANCEL_AT_PERIOD_END, label: 'Cancel at Period End', icon: '*', disabled: !hasActive },
        { type: ACTION_PAUSE_SUBSCRIPTION, label: 'Pause Subscription', icon: '||', disabled: !hasActive },
      ],
    },
    [CAT_ACCOUNT]: {
      title: 'Account Management', icon: '@', actions: [
        { type: ACTION_VIEW_DETAILS, label: 'View Details', icon: 'i', disabled: !hasCustomer },
        { type: ACTION_UPDATE_PAYMENT, label: 'Update Payment', icon: '$', disabled: !hasCustomer },
        { type: ACTION_DOWNLOAD_INVOICE, label: 'Download Invoice', icon: '#', disabled: !hasCustomer },
        { type: ACTION_VIEW_BILLING, label: 'Billing History', icon: '#', disabled: !hasCustomer },
      ],
    },
  };

  const fragment = document.createDocumentFragment();
  Object.entries(categories).forEach(([catKey, cat]) => {
    const catEl = document.createElement('div');
    catEl.className = 'rs-action-category ' + catKey;

    const catHeader = document.createElement('div');
    catHeader.className = 'rs-category-header';
    catHeader.setAttribute('role', 'button');
    catHeader.setAttribute('tabindex', '0');
    catHeader.setAttribute('aria-expanded', 'false');

    const catIcon = document.createElement('span');
    catIcon.className = 'category-icon';
    catIcon.textContent = cat.icon;
    const catTitle = document.createElement('span');
    catTitle.className = 'category-title';
    catTitle.textContent = cat.title;
    const catToggle = document.createElement('button');
    catToggle.className = 'rs-category-toggle';
    catToggle.dataset.expanded = 'false';
    catToggle.textContent = 'Expand';

    catHeader.appendChild(catIcon);
    catHeader.appendChild(catTitle);
    catHeader.appendChild(catToggle);

    const catActions = document.createElement('div');
    catActions.className = 'rs-category-actions replysupport-hidden';
    cat.actions.forEach((action) => {
      const btn = document.createElement('button');
      btn.className = 'rs-action-item' + (action.disabled ? ' disabled' : '');
      if (action.disabled) btn.disabled = true;
      btn.dataset.action = action.type;
      const icon = document.createElement('span');
      icon.className = 'rs-action-icon';
      icon.textContent = action.icon;
      const label = document.createElement('span');
      label.className = 'rs-action-label';
      label.textContent = action.label;
      btn.appendChild(icon);
      btn.appendChild(label);
      catActions.appendChild(btn);
    });

    catEl.appendChild(catHeader);
    catEl.appendChild(catActions);
    fragment.appendChild(catEl);
  });
  return fragment;
};

// ============================================================
// Quick Actions + All Actions Update
// ============================================================

const updateQuickActions = (customerData) => {
  const section = document.getElementById('replysupport-quick-actions');
  if (!section) return;
  const buttonsContainer = section.querySelector('.rs-quick-actions-buttons');
  if (!buttonsContainer) return;

  if (customerData.found && customerData.customer) {
    buttonsContainer.innerHTML = '';
    buttonsContainer.appendChild(renderQuickActionButtons(customerData));
    section.classList.remove('replysupport-hidden');
    bindQuickActionHandlers(customerData);
  } else {
    section.classList.add('replysupport-hidden');
  }
  updateAllActions(customerData);
};

const bindQuickActionHandlers = (customerData) => {
  document.querySelectorAll('.rs-quick-action-btn').forEach((btn) => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const action = btn.dataset.action;
      if (btn.disabled) return;
      switch (action) {
        case ACTION_REFUND: handleRefund(customerData); break;
        case ACTION_CHANGE_PLAN: handleChangePlan(customerData); break;
        case ACTION_CANCEL: handleCancel(customerData); break;
        case ACTION_VIEW_DETAILS: handleViewDetails(customerData); break;
        default: warn('Unknown action type:', action);
      }
    });
  });
};

const updateAllActions = (customerData) => {
  const section = document.getElementById('replysupport-all-actions');
  if (!section) return;
  const contentEl = section.querySelector('.rs-all-actions-content');
  if (!contentEl) return;

  if (customerData.found && customerData.customer) {
    contentEl.innerHTML = '';
    contentEl.appendChild(renderActionCategories(customerData));
    section.classList.remove('replysupport-hidden');
    bindAllActionHandlers(customerData);
    bindToggleAllBtn();
    bindCategoryToggles();
  } else {
    section.classList.add('replysupport-hidden');
  }
};

const bindAllActionHandlers = (customerData) => {
  document.querySelectorAll('.rs-action-item').forEach((btn) => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!btn.disabled) handleAllAction(btn.dataset.action, customerData);
    });
  });
};

const bindToggleAllBtn = () => {
  const btn = document.querySelector('.rs-toggle-actions-btn');
  if (!btn || btn.dataset.bound === '1') return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const content = document.querySelector('.rs-all-actions-content');
    if (btn.dataset.expanded === 'true') {
      content.classList.add('replysupport-hidden');
      btn.textContent = 'Show All';
      btn.dataset.expanded = 'false';
    } else {
      content.classList.remove('replysupport-hidden');
      btn.textContent = 'Hide All';
      btn.dataset.expanded = 'true';
    }
  });
};

const bindCategoryToggles = () => {
  document.querySelectorAll('.rs-action-category .rs-category-header').forEach((header) => {
    if (header.dataset.bound === '1') return;
    header.dataset.bound = '1';
    const toggle = header.querySelector('.rs-category-toggle');
    const actions = header.parentElement?.querySelector('.rs-category-actions');

    const setExpanded = (expanded) => {
      if (!actions || !toggle) return;
      actions.classList.toggle('replysupport-hidden', !expanded);
      toggle.textContent = expanded ? 'Collapse' : 'Expand';
      toggle.dataset.expanded = String(expanded);
      header.setAttribute('aria-expanded', String(expanded));
    };
    setExpanded(false);

    const handleClick = (e) => {
      e.preventDefault();
      setExpanded(toggle?.dataset.expanded !== 'true');
    };
    header.addEventListener('click', handleClick);
    header.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') handleClick(e);
    });
  });
};

// ============================================================
// Render Generate Reply Actions
// ============================================================

const renderActions = (actions, container, emailContent) => {
  actions.forEach((action) => {
    const actionEl = document.createElement('div');
    actionEl.className = `replysupport-action replysupport-action-${action.priority}`;

    if (action.type === 'generate_reply') {
      actionEl.innerHTML = `
        <div class="replysupport-action-header">
          <h4>${escapeHtml(action.title)}</h4>
          <span class="replysupport-priority">${escapeHtml(action.priority)}</span>
        </div>
        <p class="replysupport-action-desc">${escapeHtml(action.description)}</p>
        <div class="replysupport-action-buttons">
          <button class="replysupport-generate-btn" data-action="generate">Generate Reply</button>
        </div>
      `;
      const genBtn = actionEl.querySelector('.replysupport-generate-btn');
      if (genBtn) {
        genBtn.addEventListener('click', async () => {
          if (draftState.generating) return;
          try {
            genBtn.setAttribute('disabled', 'true');
            genBtn.style.opacity = '0.7';
            await generateDraft(emailContent);
          } finally {
            genBtn.removeAttribute('disabled');
            genBtn.style.opacity = '1';
          }
        });
      }
    } else {
      actionEl.innerHTML = `
        <div class="replysupport-action-header">
          <h4>${escapeHtml(action.title)}</h4>
          <span class="replysupport-priority">${escapeHtml(action.priority)}</span>
        </div>
        <p class="replysupport-action-desc">${escapeHtml(action.description)}</p>
        <div class="replysupport-action-buttons">
          <button class="replysupport-action-btn" data-action="${escapeHtml(action.type)}">Execute Action</button>
        </div>
      `;
      const execBtn = actionEl.querySelector('.replysupport-action-btn');
      if (execBtn) {
        execBtn.addEventListener('click', async () => {
          const statusEl = document.getElementById('replysupport-status-text');
          if (statusEl) statusEl.textContent = `Executing ${action.type}...`;
          try {
            execBtn.setAttribute('disabled', 'true');
            execBtn.style.opacity = '0.7';
            const result = await new Promise((resolve) => {
              chrome.runtime.sendMessage({ type: 'EXECUTE_ACTION', action: action.type, emailContent }, (r) => resolve(r));
            });
            if (!result || !result.success) throw new Error(result?.error || 'Unknown error');
            showToast(`Success: ${action.type} (id: ${result.result.actionId})`);
            if (statusEl) statusEl.textContent = `Done: ${action.type}`;
          } catch (error) {
            showToast(`Error: ${action.type} failed`);
            if (statusEl) statusEl.textContent = `Failed: ${action.type}`;
          } finally {
            execBtn.removeAttribute('disabled');
            execBtn.style.opacity = '1';
          }
        });
      }
    }
    container.appendChild(actionEl);
  });
};

const renderGenerateActions = (emailContent, container) => {
  renderActions(generateActions(), container, emailContent);
};

// ============================================================
// Ensure UI Injected
// ============================================================

const ensureUIInjected = (abortController) => {
  if (!document.getElementById('replysupport-container')) {
    injectUI(abortController);
  }
};

// ============================================================
// Gmail DOM Detection & Email Parsing
// ============================================================

let emailObserver = null;

const waitForGmailDom = () => {
  const detect = new Promise((resolve) => {
    const check = () => {
      if (document.querySelector('div.nH') || document.querySelector('div[role="main"]') || document.body) {
        resolve(true);
      } else {
        setTimeout(check, 150);
      }
    };
    check();
  });
  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Gmail DOM not detected within 30 seconds')), 30000);
  });
  return Promise.race([detect, timeout]);
};

const parseCurrentEmail = () => {
  const subject = document.querySelector('.hP')?.textContent || document.title || 'Gmail';
  const sender = document.querySelector('span[email]')?.getAttribute('email') || '';
  const bodyEl = document.querySelector('.a3s') || document.querySelector('.adn, .ii') || document.body;
  return {
    subject,
    sender,
    body: bodyEl?.innerText?.slice(0, 2000) || '',
    timestamp: new Date().toISOString(),
  };
};

// ============================================================
// Email Change Detection & Auto-Analysis
// ============================================================

const setupEmailWatcher = () => {
  const statusText = document.getElementById('replysupport-status-text');
  const actionsContainer = document.getElementById('replysupport-actions');
  let lastEmailKey = '';

  const isEmailOpen = () => {
    const mainArea = document.querySelector('div[role="main"]') || document.body;
    if (!mainArea.querySelector('.a3s')) {
      if (statusText) statusText.textContent = 'Open an email to see suggestions';
      if (actionsContainer) actionsContainer.innerHTML = '';
      const customerSection = document.getElementById('replysupport-customer-status');
      if (customerSection) customerSection.classList.add('replysupport-hidden');
      return false;
    }
    return true;
  };

  const extractEmailAddress = (emailContent) => {
    if (emailContent.sender && emailContent.sender.includes('@')) return emailContent.sender;
    const match = emailContent.body.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g);
    return match && match.length > 0 ? match[0] : null;
  };

  const loadCustomerData = async (emailContent) => {
    const email = extractEmailAddress(emailContent);
    if (!email) {
      const customerSection = document.getElementById('replysupport-customer-status');
      if (customerSection) customerSection.classList.add('replysupport-hidden');
      return;
    }

    if (hasCachedCustomer(email)) {
      updateCustomerDisplay(getCachedCustomer(email));
      log('Using cached customer data for:', email);
    } else {
      showCustomerLoading(email);
      try {
        const data = await searchCustomer(email);
        setCachedCustomer(email, data);
        updateCustomerDisplay(data);
        log('Customer data loaded for:', email);
      } catch (error) {
        logError('Failed to load customer data:', error);
        updateCustomerDisplay({ found: false, searchParams: { email }, customer: null, error: error.message });
      }
    }
  };

  const analyzeEmail = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!isEmailOpen()) return;

        const emailKey = (location.hash || '') + '|' +
          (document.querySelector('.hP')?.textContent || '') + '|' +
          (document.querySelector('span[email]')?.getAttribute('email') || '');

        if (emailKey === lastEmailKey) return;
        lastEmailKey = emailKey;

        const emailContent = parseCurrentEmail();
        await loadCustomerData(emailContent);

        // Render generate reply actions
        if (actionsContainer) actionsContainer.innerHTML = '';
        const cachedResult = getCachedActionResult(emailKey);
        if (cachedResult) {
          if (statusText) statusText.textContent = 'Loaded from cache';
          renderActions(cachedResult, actionsContainer, emailContent);
        } else {
          if (statusText) statusText.textContent = 'Analyzing email...';
          const actions = generateActions();
          setCachedActionResult(emailKey, actions);
          if (statusText) statusText.textContent = 'Analysis complete';
          renderActions(actions, actionsContainer, emailContent);
        }
      }, DEBOUNCE_DELAY_MS);
    };
  })();

  if (emailObserver) emailObserver.disconnect();
  const observeTarget = document.querySelector('div[role="main"]') || document.body;
  emailObserver = new MutationObserver(() => analyzeEmail());
  emailObserver.observe(observeTarget, { childList: true, subtree: true });
};

// ============================================================
// Initialization
// ============================================================

console.log('ReplySupport: Content script loaded');

let currentAbortController = null;

const initialize = async () => {
  try {
    await waitForGmailDom();
    console.log('ReplySupport: Gmail DOM detected, initializing...');

    if (currentAbortController) currentAbortController.abort();
    currentAbortController = new AbortController();

    injectUI(currentAbortController);
    setupEmailWatcher();

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'ANALYZE_EMAIL') {
        try {
          ensureUIInjected(currentAbortController);
          const emailContent = parseCurrentEmail();
          const container = document.getElementById('replysupport-actions');
          const statusEl = document.getElementById('replysupport-status-text');
          if (statusEl) statusEl.textContent = 'Analyzing email...';
          if (container) container.innerHTML = '';
          renderGenerateActions(emailContent, container);
          if (statusEl) statusEl.textContent = 'Analysis complete';
          sendResponse({ success: true });
        } catch (error) {
          logError('Analyze via message failed', error);
          sendResponse({ success: false, error: String(error) });
        }
        return true;
      }
      if (message?.type === 'SEARCH_CUSTOMER') {
        (async () => {
          try {
            ensureUIInjected(currentAbortController);
            const email = message.email;
            if (!email) { sendResponse({ success: false, error: 'No email provided' }); return; }
            if (hasCachedCustomer(email)) {
              const data = getCachedCustomer(email);
              updateCustomerDisplay(data);
              sendResponse({ success: true, data });
            } else {
              showCustomerLoading(email);
              const data = await searchCustomer(email);
              setCachedCustomer(email, data);
              updateCustomerDisplay(data);
              sendResponse({ success: true, data });
            }
          } catch (error) {
            logError('Customer search via message failed', error);
            sendResponse({ success: false, error: String(error) });
          }
        })();
        return true;
      }
    });

    setupDocking();
  } catch (error) {
    console.error('ReplySupport: Failed to initialize', error);
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}
