import { CONFIG, logger, isAllowedTokenUrl, fetchWithTimeout } from './utils.js';

// Helper function to extract customer email from email content
export function extractCustomerEmail(emailContent) {
  // Try to extract from sender field first
  if (emailContent.sender && emailContent.sender.includes('@')) {
    return emailContent.sender;
  }

  // Try to extract from email body (look for email patterns)
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
  const matches = emailContent.body.match(emailRegex);
  if (matches && matches.length > 0) {
    // Return the first email found (usually the customer's email)
    return matches[0];
  }

  return null;
}

// Helper: get stripe tokens from local storage (persistent across browser restarts)
export async function getStripeTokens() {
  const { stripeTokens = null } = await new Promise((resolve) => {
    try { chrome.storage.local.get(['stripeTokens'], (res) => resolve(res || {})); } catch { resolve({}); }
  });
  return stripeTokens;
}

// Persist refreshed Stripe tokens if backend returns new tokens (persistent local storage)
export async function persistRefreshedTokens(currentTokens, newTokens) {
  try {
    const next = {
      ...(currentTokens || {}),
      accessToken: newTokens.access_token || currentTokens?.accessToken,
      refreshToken: newTokens.refresh_token || currentTokens?.refreshToken,
      stripeUserId: newTokens.stripe_user_id || currentTokens?.stripeUserId,
      scope: newTokens.scope || currentTokens?.scope,
      connectedAt: currentTokens?.connectedAt || Date.now()
    };
    await new Promise((resolve) => {
      chrome.storage.local.set({ stripeTokens: next }, () => resolve(true));
    });
  } catch {}
}

// Background settings helper
export async function getSettingsViaBg() {
  try {
    const settings = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
        resolve(response || {});
      });
    });
    return settings || {};
  } catch {
    return {};
  }
}

// Helper function to search customer data via API (SEC-1: session storage, SEC-2: URL validation, PERF-2: fetchWithTimeout)
export async function searchCustomerData(email) {
  try {
    logger.info('Searching customer data for:', email);

    // Get settings to determine API endpoint
    const settings = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
        resolve(response || {});
      });
    });

    const apiEndpoint = settings.apiEndpoint || CONFIG.API_ENDPOINT;

    // Read Stripe OAuth tokens from local storage (persistent)
    const { stripeTokens = null } = await new Promise((resolve) => {
      try { chrome.storage.local.get(['stripeTokens'], (res) => resolve(res || {})); } catch { resolve({}); }
    });
    if (!stripeTokens || !stripeTokens.accessToken || !stripeTokens.refreshToken) {
      throw new Error('Stripe not connected. Please connect your Stripe account in the popup.');
    }

    const url = `${apiEndpoint}/stripe/customers/search`;

    // SEC-2: Validate URL before sending tokens
    if (!isAllowedTokenUrl(url)) {
      throw new Error('Refusing to send tokens to non-HTTPS URL: ' + url);
    }

    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        access_token: stripeTokens.accessToken,
        refresh_token: stripeTokens.refreshToken,
      })
    });

    if (!response.ok) {
      throw new Error(`API call failed: ${response.status}`);
    }

    const data = await response.json();
    // Persist refreshed tokens if the API ever returns them
    if (data && data.newTokens && data.newTokens.access_token) {
      try {
        const next = { ...(stripeTokens || {}), accessToken: data.newTokens.access_token, refreshToken: data.newTokens.refresh_token || stripeTokens.refreshToken };
        await new Promise((resolve) => {
          chrome.storage.local.set({ stripeTokens: next }, () => resolve(true));
        });
      } catch {}
    }
    logger.info('Customer search result:', data);
    return data;
  } catch (error) {
    logger.error('Failed to search customer data:', error);
    return {
      found: false,
      searchParams: { email },
      customer: null,
      error: error.message
    };
  }
}

// Helper function to format period end date
export function formatPeriod(timestamp) {
  const date = new Date(timestamp * 1000);
  const now = new Date();
  const diffTime = date - now;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'Expired';
  if (diffDays === 0) return 'Expires today';
  if (diffDays === 1) return 'Expires tomorrow';
  return `Expires in ${diffDays} days`;
}

// SEC-3: Helper function to update customer status display (safe DOM APIs)
export function updateCustomerStatus(customerData) {
  const statusContainer = document.getElementById('replysupport-customer-status');
  if (!statusContainer) return;

  const emailSpan = statusContainer.querySelector('.rs-customer-email');
  const statusSpan = statusContainer.querySelector('.rs-search-status');
  const detailsDiv = statusContainer.querySelector('.rs-subscription-details');

  if (!emailSpan || !statusSpan || !detailsDiv) return;

  if (customerData.found && customerData.customer) {
    // Show customer found
    emailSpan.textContent = customerData.customer.email;
    statusSpan.textContent = 'Found';
    statusSpan.className = 'rs-search-status found';

    // SEC-3: Show subscription details using safe DOM APIs
    detailsDiv.innerHTML = '';
    if (customerData.customer.subscriptions && customerData.customer.subscriptions.length > 0) {
      customerData.customer.subscriptions.forEach(sub => {
        const item = document.createElement('div');
        item.className = `rs-subscription-item ${sub.status}`;
        const typeSpan = document.createElement('span');
        typeSpan.className = 'rs-subscription-type';
        typeSpan.textContent = sub.type;
        const statusEl = document.createElement('span');
        statusEl.className = 'rs-subscription-status';
        statusEl.textContent = sub.status;
        const periodSpan = document.createElement('span');
        periodSpan.className = 'rs-subscription-period';
        periodSpan.textContent = formatPeriod(sub.current_period_end);
        item.appendChild(typeSpan);
        item.appendChild(statusEl);
        item.appendChild(periodSpan);
        detailsDiv.appendChild(item);
      });
    } else {
      const item = document.createElement('div');
      item.className = 'rs-subscription-item';
      item.textContent = 'No active subscriptions';
      detailsDiv.appendChild(item);
    }

    statusContainer.classList.remove('replysupport-hidden');
  } else {
    // Show customer not found
    emailSpan.textContent = customerData.searchParams.email;
    statusSpan.textContent = 'Not Found';
    statusSpan.className = 'rs-search-status not-found';
    detailsDiv.innerHTML = '';
    const item = document.createElement('div');
    item.className = 'rs-subscription-item';
    item.textContent = 'No customer data found for ' + customerData.searchParams.email;
    detailsDiv.appendChild(item);
    statusContainer.classList.remove('replysupport-hidden');
  }

  // Update quick actions based on customer data - imported lazily to avoid circular deps
  import('./ui.js').then(({ updateQuickActions }) => {
    updateQuickActions(customerData);
  });
}

// SEC-3: Helper function to show loading state (safe DOM APIs)
export function showCustomerLoading(email) {
  const statusContainer = document.getElementById('replysupport-customer-status');
  if (!statusContainer) return;

  const emailSpan = statusContainer.querySelector('.rs-customer-email');
  const statusSpan = statusContainer.querySelector('.rs-search-status');
  const detailsDiv = statusContainer.querySelector('.rs-subscription-details');

  if (emailSpan && statusSpan && detailsDiv) {
    emailSpan.textContent = email;
    statusSpan.textContent = 'Searching...';
    statusSpan.className = 'rs-search-status loading';
    detailsDiv.innerHTML = '';
    const loadingItem = document.createElement('div');
    loadingItem.className = 'rs-subscription-item';
    loadingItem.textContent = 'Loading customer data...';
    detailsDiv.appendChild(loadingItem);
    statusContainer.classList.remove('replysupport-hidden');
  }

  // Hide quick actions and all actions during loading
  const quickActionsContainer = document.getElementById('replysupport-quick-actions');
  if (quickActionsContainer) {
    quickActionsContainer.classList.add('replysupport-hidden');
  }

  const allActionsContainer = document.getElementById('replysupport-all-actions');
  if (allActionsContainer) {
    allActionsContainer.classList.add('replysupport-hidden');
  }
}
