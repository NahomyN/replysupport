// Content script for Gmail integration
console.log('ReplySupport: Content script loaded');

import { logger } from './utils.js';
import { isCached, getCachedCustomer } from './cache.js';
import { searchCustomerData, updateCustomerStatus, showCustomerLoading } from './customer-search.js';
import { waitForGmail, setupGmailListeners, scrapeCurrentEmail } from './gmail-observer.js';
import { injectReplySupportUI, setupDocking, ensureUIInjected, generateActions } from './ui.js';
import { cacheCustomer } from './cache.js';

// BUG-3: AbortController for document event listeners
let eventAbortController = null;

// Initialize ReplySupport when Gmail is ready
async function initializeReplySupport() {
  try {
    // Proceed once DOM is ready enough
    await waitForGmail();
    console.log('ReplySupport: Gmail DOM detected, initializing...');

    // BUG-3: Abort previous event listeners and create fresh controller
    if (eventAbortController) {
      eventAbortController.abort();
    }
    eventAbortController = new AbortController();

    // Inject the ReplySupport UI
    injectReplySupportUI(eventAbortController);

    // Listen for Gmail events
    setupGmailListeners();
    setupMessageBridge();
    setupDocking();

  } catch (error) {
    console.error('ReplySupport: Failed to initialize', error);
  }
}

// Bridge messages from popup/background
function setupMessageBridge() {
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request?.type === 'ANALYZE_EMAIL') {
      try {
        ensureUIInjected(eventAbortController);
        const emailContent = scrapeCurrentEmail();
        const actionsContainer = document.getElementById('replysupport-actions');
        const statusText = document.getElementById('replysupport-status-text');
        if (statusText) statusText.textContent = 'Analyzing email...';
        if (actionsContainer) actionsContainer.innerHTML = '';
        generateActions(emailContent, actionsContainer);
        if (statusText) statusText.textContent = 'Analysis complete';
        sendResponse({ success: true });
      } catch (e) {
        logger.error('Analyze via message failed', e);
        sendResponse({ success: false, error: String(e) });
      }
      return true;
    }

    if (request?.type === 'SEARCH_CUSTOMER') {
      (async () => {
        try {
          ensureUIInjected(eventAbortController);
          const email = request.email;
          if (!email) {
            sendResponse({ success: false, error: 'No email provided' });
            return;
          }

          if (isCached(email)) {
            const cachedData = getCachedCustomer(email);
            updateCustomerStatus(cachedData);
            sendResponse({ success: true, data: cachedData });
          } else {
            showCustomerLoading(email);
            const customerData = await searchCustomerData(email);
            cacheCustomer(email, customerData);
            updateCustomerStatus(customerData);
            sendResponse({ success: true, data: customerData });
          }
        } catch (e) {
          logger.error('Customer search via message failed', e);
          sendResponse({ success: false, error: String(e) });
        }
      })();
      return true; // async response
    }
  });
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeReplySupport);
} else {
  initializeReplySupport();
}
