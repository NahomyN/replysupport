import { CONFIG, logger, isAllowedTokenUrl, fetchWithTimeout, showNotification, escapeHtml, showToast } from './utils.js';
import { getStripeTokens, persistRefreshedTokens, getSettingsViaBg, formatPeriod } from './customer-search.js';
import { createModal } from './modal.js';
import { getDontAskPrefs, isDontAskEnabled, setDontAskPref } from './prefs.js';

// Re-export for backward compatibility
export { getDontAskPrefs, isDontAskEnabled, setDontAskPref };

// Action type constants
export const ACTION_TYPES = {
  // Quick Actions
  REFUND: 'refund',
  CHANGE_PLAN: 'change-plan',
  CANCEL: 'cancel',
  VIEW_DETAILS: 'view-details',
  NO_ACTIONS: 'no-actions',

  // All Actions - Refunds
  PROCESS_REFUND: 'process-refund',
  PARTIAL_REFUND: 'partial-refund',
  REFUND_INQUIRY: 'refund-inquiry',

  // All Actions - Plan Changes
  UPGRADE_PLAN: 'upgrade-plan',
  DOWNGRADE_PLAN: 'downgrade-plan',
  CHANGE_BILLING: 'change-billing',

  // All Actions - Cancellations
  CANCEL_IMMEDIATELY: 'cancel-immediately',
  CANCEL_AT_PERIOD_END: 'cancel-at-period-end',
  PAUSE_SUBSCRIPTION: 'pause-subscription',

  // All Actions - Account Management
  UPDATE_PAYMENT_METHOD: 'update-payment-method',
  DOWNLOAD_INVOICE: 'download-invoice',
  VIEW_BILLING_HISTORY: 'view-billing-history',

  // All Actions - Support
  CONTACT_SUPPORT: 'contact-support',
  REPORT_ISSUE: 'report-issue',
  REQUEST_FEATURE: 'request-feature'
};

// Action category constants
export const ACTION_CATEGORIES = {
  REFUNDS: 'refunds',
  PLAN_CHANGES: 'plan-changes',
  CANCELLATIONS: 'cancellations',
  ACCOUNT_MANAGEMENT: 'account-management',
  SUPPORT: 'support'
};

// Helper function to get contextual actions based on customer data
export function getContextualActions(customerData) {
  if (!customerData.found || !customerData.customer) {
    return [{
      type: ACTION_TYPES.NO_ACTIONS,
      label: 'No customer found',
      disabled: true,
      icon: '?'
    }];
  }

  const hasActiveSubscription = customerData.customer.subscriptions.some(sub => sub.status === 'active');

  if (!hasActiveSubscription) {
    return [{
      type: ACTION_TYPES.NO_ACTIONS,
      label: 'No active subscription',
      disabled: true,
      icon: '#'
    }];
  }

  return [
    { type: ACTION_TYPES.REFUND, label: 'Process Refund', icon: '$' },
    { type: ACTION_TYPES.CHANGE_PLAN, label: 'Change Plan', icon: '~' },
    { type: ACTION_TYPES.CANCEL, label: 'Cancel Subscription', icon: 'x' },
    { type: ACTION_TYPES.VIEW_DETAILS, label: 'View Details', icon: 'i' }
  ];
}

// Helper function to get all available actions grouped by category
export function getAllActionsByCategory(customerData) {
  const hasActiveSubscription = customerData.found &&
    customerData.customer &&
    customerData.customer.subscriptions.some(sub => sub.status === 'active');

  const hasCustomer = customerData.found && customerData.customer;

  return {
    [ACTION_CATEGORIES.REFUNDS]: {
      title: 'Refunds',
      icon: '$',
      actions: [
        { type: ACTION_TYPES.PROCESS_REFUND, label: 'Process Refund', icon: '$', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.PARTIAL_REFUND, label: 'Partial Refund', icon: '$', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.REFUND_INQUIRY, label: 'Refund Inquiry', icon: '?', disabled: !hasCustomer }
      ]
    },
    [ACTION_CATEGORIES.PLAN_CHANGES]: {
      title: 'Plan Changes',
      icon: '~',
      actions: [
        { type: ACTION_TYPES.UPGRADE_PLAN, label: 'Upgrade Plan', icon: '^', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.DOWNGRADE_PLAN, label: 'Downgrade Plan', icon: 'v', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.CHANGE_BILLING, label: 'Change Billing', icon: '#', disabled: !hasActiveSubscription }
      ]
    },
    [ACTION_CATEGORIES.CANCELLATIONS]: {
      title: 'Cancellations',
      icon: 'x',
      actions: [
        { type: ACTION_TYPES.CANCEL_IMMEDIATELY, label: 'Cancel Immediately', icon: '!', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.CANCEL_AT_PERIOD_END, label: 'Cancel at Period End', icon: '*', disabled: !hasActiveSubscription },
        { type: ACTION_TYPES.PAUSE_SUBSCRIPTION, label: 'Pause Subscription', icon: '||', disabled: !hasActiveSubscription }
      ]
    },
    [ACTION_CATEGORIES.ACCOUNT_MANAGEMENT]: {
      title: 'Account Management',
      icon: '@',
      actions: [
        { type: ACTION_TYPES.VIEW_DETAILS, label: 'View Details', icon: 'i', disabled: !hasCustomer },
        { type: ACTION_TYPES.UPDATE_PAYMENT_METHOD, label: 'Update Payment', icon: '$', disabled: !hasCustomer },
        { type: ACTION_TYPES.DOWNLOAD_INVOICE, label: 'Download Invoice', icon: '#', disabled: !hasCustomer },
        { type: ACTION_TYPES.VIEW_BILLING_HISTORY, label: 'Billing History', icon: '#', disabled: !hasCustomer }
      ]
    },
    [ACTION_CATEGORIES.SUPPORT]: {
      title: 'Support',
      icon: '?',
      actions: [
        { type: ACTION_TYPES.CONTACT_SUPPORT, label: 'Contact Support', icon: '>', disabled: false },
        { type: ACTION_TYPES.REPORT_ISSUE, label: 'Report Issue', icon: '!', disabled: false },
        { type: ACTION_TYPES.REQUEST_FEATURE, label: 'Request Feature', icon: '+', disabled: false }
      ]
    }
  };
}

// Helper function to calculate financial impact
export function getFinancialImpact(actionType, customerData) {
  // Get first active subscription for calculations
  const activeSubscription = customerData.customer?.subscriptions?.find(sub => sub.status === 'active');

  switch (actionType) {
    case ACTION_TYPES.REFUND:
    case ACTION_TYPES.PROCESS_REFUND:
      return {
        amount: activeSubscription ? `$${(activeSubscription.items[0]?.price?.amount / 100).toFixed(2)}` : '$0.00',
        description: 'Full refund for current billing period',
        impact: 'negative'
      };

    case ACTION_TYPES.PARTIAL_REFUND:
      return {
        amount: activeSubscription ? `$${((activeSubscription.items[0]?.price?.amount / 100) / 2).toFixed(2)}` : '$0.00',
        description: 'Partial refund (50% of billing amount)',
        impact: 'negative'
      };

    case ACTION_TYPES.UPGRADE_PLAN:
      return {
        amount: '$10.00',
        description: 'Prorated charge for plan upgrade',
        impact: 'positive'
      };

    case ACTION_TYPES.DOWNGRADE_PLAN:
      return {
        amount: '$5.00',
        description: 'Credit applied for plan downgrade',
        impact: 'positive'
      };

    case ACTION_TYPES.CANCEL_IMMEDIATELY:
      return {
        amount: activeSubscription ? `$${(activeSubscription.items[0]?.price?.amount / 100).toFixed(2)}` : '$0.00',
        description: 'No refund - subscription ends immediately',
        impact: 'negative'
      };

    case ACTION_TYPES.CANCEL_AT_PERIOD_END:
      return {
        amount: '$0.00',
        description: `Subscription ends ${activeSubscription ? formatPeriod(activeSubscription.current_period_end) : 'at period end'}`,
        impact: 'neutral'
      };

    default:
      return null;
  }
}

// Dialog functions (custom implementations)
export async function showConfirmationDialog({ title, message, confirmText, onConfirm, actionType = null, customerData = null, isDestructive = false }) {
  // Bypass if "Don't ask again" is enabled for this action
  if (actionType && await isDontAskEnabled(actionType)) {
    if (onConfirm) onConfirm();
    return;
  }
  const financialImpact = actionType && customerData ? getFinancialImpact(actionType, customerData) : null;

  createModal({
    title,
    message,
    confirmText,
    financialImpact,
    isDestructive,
    onConfirm,
    onCancel: () => logger.info('Action cancelled by user'),
    actionType
  });
}

export function showPlanSelectionDialog({ customer, onPlanSelected }) {
  createModal({
    title: 'Change Plan',
    message: `Select new plan for ${customer.email}:`,
    confirmText: 'Change Plan',
    onConfirm: () => {
      onPlanSelected('pro');
    }
  });
}

export function showCancellationDialog({ customer, onCancel }) {
  createModal({
    title: 'Cancel Subscription',
    message: `How would you like to cancel the subscription for ${customer.email}?`,
    confirmText: 'Cancel Immediately',
    cancelText: 'Cancel at Period End',
    isDestructive: true,
    onConfirm: () => onCancel(true),
    onCancel: () => onCancel(false)
  });
}

export function showSubscriptionDetails({ customer, onClose }) {
  // Sanitize values by using textContent assembly
  const container = document.createElement('div');
  container.className = 'subscription-details-list';
  (customer.subscriptions || []).forEach((sub) => {
    const item = document.createElement('div');
    item.className = 'subscription-detail-item';
    const strong = document.createElement('strong');
    strong.textContent = String(sub.type || '');
    const tail = document.createTextNode(` - ${String(sub.status || '')} (${formatPeriod(sub.current_period_end)})`);
    item.appendChild(strong);
    item.appendChild(tail);
    container.appendChild(item);
  });

  createModal({
    title: 'Subscription Details',
    message: container.outerHTML,
    confirmText: 'Close',
    cancelText: '',
    onConfirm: onClose
  });
}

// Action handlers (SEC-1: session storage, SEC-2: URL validation, PERF-2: fetchWithTimeout)
export function handleRefundAction(customerData) {
  logger.info('Refund action triggered for:', customerData.customer.email);

  showConfirmationDialog({
    title: 'Process Refund',
    message: `Are you sure you want to process a refund for ${customerData.customer.email}?`,
    confirmText: 'Process Refund',
    actionType: ACTION_TYPES.REFUND,
    customerData: customerData,
    isDestructive: true,
    onConfirm: async () => {
      logger.info('Refund confirmed for:', customerData.customer.email);
      try {
        const stripeTokens = await getStripeTokens();
        if (!stripeTokens || !stripeTokens.accessToken || !stripeTokens.refreshToken) {
          showNotification('Connect Stripe in popup first', 'error');
          return;
        }
        const settings = await getSettingsViaBg();
        const apiEndpoint = settings.apiEndpoint || CONFIG.API_ENDPOINT;
        const url = `${apiEndpoint}/stripe/refund`;
        if (!isAllowedTokenUrl(url)) {
          showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
          return;
        }
        const body = {
          access_token: stripeTokens.accessToken,
          refresh_token: stripeTokens.refreshToken,
          customerId: customerData.customer.id
        };
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || `Refund failed: ${res.status}`);
        // Persist new tokens if present
        if (data && data.newTokens && data.newTokens.access_token) {
          await persistRefreshedTokens(stripeTokens, data.newTokens);
        }
        showNotification('Refund processed', 'success');
      } catch (e) {
        logger.error('Refund failed', e);
        showNotification('Refund failed', 'error');
      }
    }
  });
}

export function handleChangePlanAction(customerData) {
  logger.info('Change plan action triggered for:', customerData.customer.email);

  showConfirmationDialog({
    title: 'Change Plan',
    message: `Change subscription plan for ${customerData.customer.email}?`,
    confirmText: 'Change Plan',
    actionType: ACTION_TYPES.UPGRADE_PLAN,
    customerData: customerData,
    onConfirm: async () => {
      logger.info('Plan change confirmed for:', customerData.customer.email);
      try {
        const active = (customerData.customer.subscriptions || []).find(s => s.status === 'active');
        if (!active) { showNotification('No active subscription', 'error'); return; }
        const subscriptionId = active.id;
        const subscriptionItemId = (active.items && active.items[0] && active.items[0].id) || null;
        if (!subscriptionItemId) { showNotification('No subscription item found', 'error'); return; }
        const newPriceId = (active.items && active.items[0] && active.items[0].price && active.items[0].price.id) || '';
        if (!newPriceId) { showNotification('No price available', 'error'); return; }

        const stripeTokens = await getStripeTokens();
        if (!stripeTokens || !stripeTokens.accessToken || !stripeTokens.refreshToken) {
          showNotification('Connect Stripe in popup first', 'error');
          return;
        }
        const settings = await getSettingsViaBg();
        const apiEndpoint = settings.apiEndpoint || CONFIG.API_ENDPOINT;
        const url = `${apiEndpoint}/stripe/change-plan`;
        if (!isAllowedTokenUrl(url)) {
          showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
          return;
        }
        const body = {
          access_token: stripeTokens.accessToken,
          refresh_token: stripeTokens.refreshToken,
          subscriptionId,
          subscriptionItemId,
          newPriceId
        };
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || `Change plan failed: ${res.status}`);
        if (data && data.newTokens && data.newTokens.access_token) {
          await persistRefreshedTokens(stripeTokens, data.newTokens);
        }
        showNotification('Plan changed', 'success');
      } catch (e) {
        logger.error('Change plan failed', e);
        showNotification('Change plan failed', 'error');
      }
    }
  });
}

export function handleCancelAction(customerData) {
  logger.info('Cancel action triggered for:', customerData.customer.email);

  showConfirmationDialog({
    title: 'Cancel Subscription',
    message: `Cancel subscription for ${customerData.customer.email}?`,
    confirmText: 'Cancel at Period End',
    actionType: ACTION_TYPES.CANCEL_AT_PERIOD_END,
    customerData: customerData,
    isDestructive: true,
    onConfirm: async () => {
      logger.info('Cancellation confirmed: end of period');
      try {
        const active = (customerData.customer.subscriptions || []).find(s => s.status === 'active');
        if (!active) { showNotification('No active subscription', 'error'); return; }
        const subscriptionId = active.id;
        const cancelAtPeriodEnd = true;
        const stripeTokens = await getStripeTokens();
        if (!stripeTokens || !stripeTokens.accessToken || !stripeTokens.refreshToken) {
          showNotification('Connect Stripe in popup first', 'error');
          return;
        }
        const settings = await getSettingsViaBg();
        const apiEndpoint = settings.apiEndpoint || CONFIG.API_ENDPOINT;
        const url = `${apiEndpoint}/stripe/subscriptions/cancel`;
        if (!isAllowedTokenUrl(url)) {
          showNotification('Refusing to send tokens to non-HTTPS URL', 'error');
          return;
        }
        const body = {
          access_token: stripeTokens.accessToken,
          refresh_token: stripeTokens.refreshToken,
          subscriptionId,
          cancelAtPeriodEnd
        };
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || `Cancel failed: ${res.status}`);
        if (data && data.newTokens && data.newTokens.access_token) {
          await persistRefreshedTokens(stripeTokens, data.newTokens);
        }
        showNotification('Cancellation set for period end', 'success');
      } catch (e) {
        logger.error('Cancel failed', e);
        showNotification('Cancellation failed', 'error');
      }
    }
  });
}

export function handleViewDetailsAction(customerData) {
  logger.info('View details action triggered for:', customerData.customer.email);

  showSubscriptionDetails({
    customer: customerData.customer,
    onClose: () => logger.info('Details dialog closed')
  });
}

// Additional action handlers for All Actions
export function handleUpdatePaymentMethod(customerData) {
  logger.info('Update payment method action triggered for:', customerData.customer.email);

  showConfirmationDialog({
    title: 'Update Payment Method',
    message: `Update payment method for ${customerData.customer.email}?`,
    confirmText: 'Update Payment',
    onConfirm: () => {
      logger.info('Payment method update confirmed for:', customerData.customer.email);
      showNotification('Payment method update initiated', 'success');
    }
  });
}

export function handleDownloadInvoice(customerData) {
  logger.info('Download invoice action triggered for:', customerData.customer.email);

  showConfirmationDialog({
    title: 'Download Invoice',
    message: `Download latest invoice for ${customerData.customer.email}?`,
    confirmText: 'Download',
    onConfirm: () => {
      logger.info('Invoice download confirmed for:', customerData.customer.email);
      showNotification('Invoice download initiated', 'success');
    }
  });
}

export function handleContactSupport(customerData) {
  logger.info('Contact support action triggered for:', customerData.customer.email);

  const supportMessage = customerData.customer ?
    `Contact support regarding ${customerData.customer.email}` :
    'Contact support';

  showConfirmationDialog({
    title: 'Contact Support',
    message: supportMessage,
    confirmText: 'Contact Support',
    onConfirm: () => {
      logger.info('Support contact confirmed');
      showNotification('Support contact initiated', 'success');
    }
  });
}

export function handleReportIssue(customerData) {
  logger.info('Report issue action triggered for:', customerData.customer.email);

  const issueMessage = customerData.customer ?
    `Report issue for ${customerData.customer.email}` :
    'Report issue';

  showConfirmationDialog({
    title: 'Report Issue',
    message: issueMessage,
    confirmText: 'Report Issue',
    onConfirm: () => {
      logger.info('Issue report confirmed');
      showNotification('Issue report submitted', 'success');
    }
  });
}

export function handleRequestFeature(customerData) {
  logger.info('Request feature action triggered for:', customerData.customer.email);

  const featureMessage = customerData.customer ?
    `Request feature for ${customerData.customer.email}` :
    'Request feature';

  showConfirmationDialog({
    title: 'Request Feature',
    message: featureMessage,
    confirmText: 'Request Feature',
    onConfirm: () => {
      logger.info('Feature request confirmed');
      showNotification('Feature request submitted', 'success');
    }
  });
}

// Helper function to handle all action types
export function handleAllAction(actionType, customerData) {
  logger.info('All action triggered:', actionType, 'for:', customerData.customer?.email);

  switch (actionType) {
    case ACTION_TYPES.PROCESS_REFUND:
    case ACTION_TYPES.PARTIAL_REFUND:
      handleRefundAction(customerData);
      break;
    case ACTION_TYPES.UPGRADE_PLAN:
    case ACTION_TYPES.DOWNGRADE_PLAN:
    case ACTION_TYPES.CHANGE_BILLING:
      handleChangePlanAction(customerData);
      break;
    case ACTION_TYPES.CANCEL_IMMEDIATELY:
    case ACTION_TYPES.CANCEL_AT_PERIOD_END:
    case ACTION_TYPES.PAUSE_SUBSCRIPTION:
      handleCancelAction(customerData);
      break;
    case ACTION_TYPES.VIEW_DETAILS:
    case ACTION_TYPES.VIEW_BILLING_HISTORY:
      handleViewDetailsAction(customerData);
      break;
    case ACTION_TYPES.UPDATE_PAYMENT_METHOD:
      handleUpdatePaymentMethod(customerData);
      break;
    case ACTION_TYPES.DOWNLOAD_INVOICE:
      handleDownloadInvoice(customerData);
      break;
    case ACTION_TYPES.CONTACT_SUPPORT:
      handleContactSupport(customerData);
      break;
    case ACTION_TYPES.REPORT_ISSUE:
      handleReportIssue(customerData);
      break;
    case ACTION_TYPES.REQUEST_FEATURE:
      handleRequestFeature(customerData);
      break;
    default:
      logger.warn('Unknown all action type:', actionType);
  }
}

// Produce suggested actions (pure)
export function computeActions(emailContent) {
  const actions = [];
  actions.push({ type: 'generate_reply', title: 'Generate Reply', description: 'Generate AI-powered response for this email', priority: 'high' });
  return actions;
}

// Execute the selected action
export async function executeAction(actionType, emailContent) {
  console.log(`ReplySupport: Executing action ${actionType}`, emailContent);
  const statusText = document.getElementById('replysupport-status-text');
  if (statusText) statusText.textContent = `Executing ${actionType}...`;

  try {
    // disable the clicked button until response
    const btn = document.querySelector(`.replysupport-action-btn[data-action="${actionType}"]`);
    if (btn) { btn.setAttribute('disabled', 'true'); btn.style.opacity = '0.7'; }
    const response = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'EXECUTE_ACTION', action: actionType, emailContent },
        (res) => resolve(res)
      );
    });

    if (response && response.success) {
      showToast(`Success: ${actionType} (id: ${response.result.actionId})`);
      if (statusText) statusText.textContent = `Done: ${actionType}`;
    } else {
      throw new Error(response?.error || 'Unknown error');
    }
  } catch (err) {
    showToast(`Error: ${actionType} failed`);
    if (statusText) statusText.textContent = `Failed: ${actionType}`;
  } finally {
    const btn = document.querySelector(`.replysupport-action-btn[data-action="${actionType}"]`);
    if (btn) { btn.removeAttribute('disabled'); btn.style.opacity = '1'; }
  }
}
