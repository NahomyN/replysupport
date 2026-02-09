import { CONFIG, debounce, logger } from './utils.js';
import { isCached, getCachedCustomer, cacheCustomer, cacheAnalysis, getCachedAnalysis } from './cache.js';
import { extractCustomerEmail, searchCustomerData, updateCustomerStatus, showCustomerLoading } from './customer-search.js';
import { computeActions } from './actions.js';
import { renderActions } from './ui.js';

// Module-level observer ref for cleanup (BUG-2)
let gmailObserver = null;

// Wait for Gmail to be ready (BUG-6: 30s timeout)
export function waitForGmail() {
  const poll = new Promise((resolve) => {
    const hasGmailDom = () =>
      document.querySelector('div.nH') ||
      document.querySelector('div[role="main"]') ||
      document.body;

    const tryResolve = () => {
      if (hasGmailDom()) {
        resolve(true);
        return;
      }
      setTimeout(tryResolve, 150);
    };
    tryResolve();
  });

  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Gmail DOM not detected within 30 seconds')), 30000);
  });

  return Promise.race([poll, timeout]);
}

// Scrape email content best-effort from the open Gmail thread
export function scrapeCurrentEmail() {
  const subject = document.querySelector('.hP')?.textContent || document.title || 'Gmail';
  const sender = document.querySelector('span[email]')?.getAttribute('email') || '';
  const bodyNode = document.querySelector('.a3s') || document.querySelector('.adn, .ii') || document.body;
  const body = bodyNode?.innerText?.slice(0, 2000) || '';
  return { subject, sender, body, timestamp: new Date().toISOString() };
}

// Setup Gmail event listeners
export function setupGmailListeners() {
  const statusText = document.getElementById('replysupport-status-text');
  const actionsContainer = document.getElementById('replysupport-actions');

  let lastThreadKey = '';
  const computeThreadKey = () => {
    // Prefer URL hash for stability; fallback to subject+sender
    const hash = location.hash || '';
    const subject = document.querySelector('.hP')?.textContent || '';
    const sender = document.querySelector('span[email]')?.getAttribute('email') || '';
    return hash + '|' + subject + '|' + sender;
  };

  // Helper function to handle email change detection
  function handleEmailChange() {
    const mainRoot = document.querySelector('div[role="main"]') || document.body;
    const messageRoot = mainRoot.querySelector('.a3s');
    if (!messageRoot) {
      if (statusText) statusText.textContent = 'Open an email to see suggestions';
      if (actionsContainer) actionsContainer.innerHTML = '';
      // Hide customer status when no email is open
      const statusContainer = document.getElementById('replysupport-customer-status');
      if (statusContainer) statusContainer.classList.add('replysupport-hidden');
      return false;
    }
    return true;
  }

  // Helper function to handle customer search
  async function handleCustomerSearch(emailContent) {
    const customerEmail = extractCustomerEmail(emailContent);
    if (!customerEmail) {
      // No customer email found, hide status
      const statusContainer = document.getElementById('replysupport-customer-status');
      if (statusContainer) statusContainer.classList.add('replysupport-hidden');
      return;
    }

    if (isCached(customerEmail)) {
      // Use cached data
      const cachedData = getCachedCustomer(customerEmail);
      updateCustomerStatus(cachedData);
      logger.info('Using cached customer data for:', customerEmail);
    } else {
      // Search for customer data
      showCustomerLoading(customerEmail);
      try {
        const customerData = await searchCustomerData(customerEmail);
        cacheCustomer(customerEmail, customerData);
        updateCustomerStatus(customerData);
        logger.info('Customer data loaded for:', customerEmail);
      } catch (error) {
        logger.error('Failed to load customer data:', error);
        updateCustomerStatus({
          found: false,
          searchParams: { email: customerEmail },
          customer: null,
          error: error.message
        });
      }
    }
  }

  // Helper function to handle action analysis
  function handleActionAnalysis(emailContent, key) {
    if (actionsContainer) actionsContainer.innerHTML = '';

    const cached = getCachedAnalysis(key);
    if (cached) {
      if (statusText) statusText.textContent = 'Loaded from cache';
      renderActions(cached, actionsContainer, emailContent);
      return;
    }

    if (statusText) statusText.textContent = 'Analyzing email...';
    const actions = computeActions(emailContent);
    cacheAnalysis(key, actions);
    if (statusText) statusText.textContent = 'Analysis complete';
    renderActions(actions, actionsContainer, emailContent);
  }

  const onDomChange = debounce(async () => {
    // Check if email is open
    if (!handleEmailChange()) return;

    const key = computeThreadKey();
    if (key === lastThreadKey) return; // no change
    lastThreadKey = key;

    const emailContent = scrapeCurrentEmail();

    // Handle customer search
    await handleCustomerSearch(emailContent);

    // Handle action analysis
    handleActionAnalysis(emailContent, key);
  }, CONFIG.DEBOUNCE_DELAY_MS);

  // BUG-2: Disconnect previous gmail observer if exists
  if (gmailObserver) {
    gmailObserver.disconnect();
  }

  const root = document.querySelector('div[role="main"]') || document.body;
  gmailObserver = new MutationObserver(() => onDomChange());
  gmailObserver.observe(root, { childList: true, subtree: true });
}
