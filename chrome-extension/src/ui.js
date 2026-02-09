import { logger, escapeHtml, showToast } from './utils.js';
import {
  ACTION_TYPES,
  getContextualActions,
  getAllActionsByCategory,
  handleRefundAction,
  handleChangePlanAction,
  handleCancelAction,
  handleViewDetailsAction,
  handleAllAction,
  computeActions,
  executeAction,
} from './actions.js';
import { composeState, generateReply } from './compose.js';

// BUG-1: Module-level observer ref for cleanup
let dockingObserver = null;

// Inject ReplySupport UI into Gmail (compact chip + popover)
export function injectReplySupportUI(eventAbortController) {
  const root = document.createElement('div');
  root.id = 'replysupport-container';

  // Panel houses chip and positioned popovers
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
  const chipLabel = document.createElement('span');
  chipLabel.textContent = 'ReplySupport';
  chip.appendChild(badge);
  chip.appendChild(chipLabel);

  // Popover for actions (SEC-3: build with createElement)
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

  const subscriptionDetails = document.createElement('div');
  subscriptionDetails.className = 'rs-subscription-details';

  customerStatus.appendChild(customerHeader);
  customerStatus.appendChild(subscriptionDetails);

  // Quick actions section
  const quickActions = document.createElement('div');
  quickActions.id = 'replysupport-quick-actions';
  quickActions.className = 'replysupport-quick-actions replysupport-hidden';
  const qaHeader = document.createElement('div');
  qaHeader.className = 'rs-quick-actions-header';
  const qaH4 = document.createElement('h4');
  qaH4.textContent = 'Quick Actions';
  qaHeader.appendChild(qaH4);
  const qaButtons = document.createElement('div');
  qaButtons.className = 'rs-quick-actions-buttons';
  quickActions.appendChild(qaHeader);
  quickActions.appendChild(qaButtons);

  // All actions section
  const allActions = document.createElement('div');
  allActions.id = 'replysupport-all-actions';
  allActions.className = 'replysupport-all-actions replysupport-hidden';
  const aaHeader = document.createElement('div');
  aaHeader.className = 'rs-all-actions-header';
  const aaH4 = document.createElement('h4');
  aaH4.textContent = 'All Actions';
  const toggleActionsBtn = document.createElement('button');
  toggleActionsBtn.className = 'rs-toggle-actions-btn';
  toggleActionsBtn.dataset.expanded = 'false';
  toggleActionsBtn.textContent = 'Show All';
  aaHeader.appendChild(aaH4);
  aaHeader.appendChild(toggleActionsBtn);
  const aaContent = document.createElement('div');
  aaContent.className = 'rs-all-actions-content replysupport-hidden';
  allActions.appendChild(aaHeader);
  allActions.appendChild(aaContent);

  // Status section
  const statusDiv = document.createElement('div');
  statusDiv.className = 'replysupport-status';
  const statusText = document.createElement('span');
  statusText.id = 'replysupport-status-text';
  statusText.textContent = 'Open an email to see suggestions';
  statusDiv.appendChild(statusText);

  // Actions container
  const actionsDiv = document.createElement('div');
  actionsDiv.id = 'replysupport-actions';
  actionsDiv.className = 'replysupport-actions';

  contentDiv.appendChild(customerStatus);
  contentDiv.appendChild(quickActions);
  contentDiv.appendChild(allActions);
  contentDiv.appendChild(statusDiv);
  contentDiv.appendChild(actionsDiv);
  popover.appendChild(contentDiv);

  // Approval side-sheet container (hidden by default)
  const approval = document.createElement('div');
  approval.id = 'replysupport-approval';
  approval.className = 'replysupport-approval replysupport-hidden';

  panel.appendChild(chip);
  panel.appendChild(popover);
  panel.appendChild(approval);
  root.appendChild(panel);

  // Add to Gmail interface, prefer inside main area to follow layout reflows
  const anchor = document.querySelector('div[role="main"]') || document.querySelector('.nH') || document.body;
  anchor.appendChild(root);

  const togglePopover = (forceOpen) => {
    const isHidden = popover.classList.contains('replysupport-hidden');
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : isHidden;
    popover.classList.toggle('replysupport-hidden', !shouldOpen);
    chip.setAttribute('aria-expanded', String(shouldOpen));
    // Persist collapsed state
    try { chrome.storage?.local?.set({ rsCollapsed: !shouldOpen }); } catch {}
    if (shouldOpen) {
      // Move focus into popover for accessibility
      setTimeout(() => { try { popover.focus(); } catch {} }, 0);
    } else {
      // Restore focus to chip when closed programmatically
      try { chip.focus(); } catch {}
    }
  };

  // Restore collapsed state
  try {
    chrome.storage?.local?.get(['rsCollapsed'], (res) => {
      if (res && res.rsCollapsed === true) {
        popover.classList.add('replysupport-hidden');
      } else {
        popover.classList.remove('replysupport-hidden');
      }
    });
  } catch {}

  const onChipClick = () => togglePopover();
  const onChipKey = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePopover(); } };
  chip.addEventListener('click', onChipClick);
  chip.addEventListener('keydown', onChipKey);

  // BUG-3: Close popover on outside click (using AbortController signal)
  if (eventAbortController) {
    document.addEventListener('click', (e) => {
      if (!panel.contains(e.target)) popover.classList.add('replysupport-hidden');
    }, { signal: eventAbortController.signal });

    // BUG-3: Keyboard shortcut Alt+R to toggle (using AbortController signal)
    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault(); togglePopover();
      }
      // Esc closes popover if open
      if (e.key === 'Escape') {
        if (!popover.classList.contains('replysupport-hidden')) {
          e.stopPropagation();
          togglePopover(false);
        }
      }
    }, { signal: eventAbortController.signal });
  }
}

// Docking logic: avoid overlap with side panel and compose windows
export function setupDocking() {
  const panel = document.getElementById('replysupport-panel');
  if (!panel) return;

  const computeDocking = () => {
    // Base offsets
    let bottomPx = 16;
    let rightPx = 20;

    // If Gmail side panel is visible, nudge left
    try {
      const sidePanel = document.querySelector('[aria-label="Side panel"], .bAw');
      if (sidePanel) {
        const rect = sidePanel.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40 && rect.left > 0) {
          // Reserve actual side panel width plus margin
          rightPx = Math.max(20, Math.ceil(rect.width + 20));
        }
      }
    } catch {}

    // If compose box is open, raise the chip
    try {
      const composeBody = document.querySelector('div[aria-label="Message Body"]');
      if (composeBody) {
        const rect = composeBody.getBoundingClientRect();
        const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
        const needed = Math.ceil((viewportH - rect.top) + 16);
        // Lift above compose, but avoid excessive offset
        bottomPx = Math.min(300, Math.max(16, needed));
      }
    } catch {}

    panel.style.bottom = bottomPx + 'px';
    panel.style.setProperty('--rs-right', rightPx + 'px');
  };

  // Initial compute and on relevant events
  computeDocking();
  const recompute = () => computeDocking();
  window.addEventListener('resize', recompute);
  window.addEventListener('hashchange', recompute);

  // PERF-1: Debounce the MutationObserver callback
  let dockingDebounceTimer = null;
  const debouncedComputeDocking = () => {
    clearTimeout(dockingDebounceTimer);
    dockingDebounceTimer = setTimeout(computeDocking, 300);
  };

  // BUG-1: Disconnect previous observer if exists
  if (dockingObserver) {
    dockingObserver.disconnect();
  }

  // Observe DOM changes to react to compose open/close
  const moRoot = document.querySelector('div[role="main"]') || document.body;
  dockingObserver = new MutationObserver(() => debouncedComputeDocking());
  // BUG-1/PERF-1: removed attributes: true (unnecessary for docking)
  dockingObserver.observe(moRoot, { childList: true, subtree: true });
}

// SEC-3: Helper function to render action buttons (safe DOM APIs)
export function renderActionButtons(customerData) {
  const actions = getContextualActions(customerData);
  const fragment = document.createDocumentFragment();

  actions.forEach(action => {
    const btn = document.createElement('button');
    btn.className = 'rs-quick-action-btn ' + action.type;
    if (action.disabled) btn.disabled = true;
    btn.dataset.action = action.type;

    const iconSpan = document.createElement('span');
    iconSpan.className = 'rs-action-icon';
    iconSpan.textContent = action.icon;
    const labelSpan = document.createElement('span');
    labelSpan.className = 'rs-action-label';
    labelSpan.textContent = action.label;

    btn.appendChild(iconSpan);
    btn.appendChild(labelSpan);
    fragment.appendChild(btn);
  });

  return fragment;
}

// SEC-3: Helper function to render action categories (safe DOM APIs)
export function renderActionCategories(customerData) {
  const categories = getAllActionsByCategory(customerData);
  const fragment = document.createDocumentFragment();

  Object.entries(categories).forEach(([categoryKey, category]) => {
    const catDiv = document.createElement('div');
    catDiv.className = 'rs-action-category ' + categoryKey;

    const headerDiv = document.createElement('div');
    headerDiv.className = 'rs-category-header';
    headerDiv.setAttribute('role', 'button');
    headerDiv.setAttribute('tabindex', '0');
    headerDiv.setAttribute('aria-expanded', 'false');

    const catIconSpan = document.createElement('span');
    catIconSpan.className = 'category-icon';
    catIconSpan.textContent = category.icon;
    const catTitleSpan = document.createElement('span');
    catTitleSpan.className = 'category-title';
    catTitleSpan.textContent = category.title;
    const catToggle = document.createElement('button');
    catToggle.className = 'rs-category-toggle';
    catToggle.dataset.expanded = 'false';
    catToggle.textContent = 'Expand';

    headerDiv.appendChild(catIconSpan);
    headerDiv.appendChild(catTitleSpan);
    headerDiv.appendChild(catToggle);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'rs-category-actions replysupport-hidden';

    category.actions.forEach(action => {
      const btn = document.createElement('button');
      btn.className = 'rs-action-item' + (action.disabled ? ' disabled' : '');
      if (action.disabled) btn.disabled = true;
      btn.dataset.action = action.type;

      const iconSpan = document.createElement('span');
      iconSpan.className = 'rs-action-icon';
      iconSpan.textContent = action.icon;
      const labelSpan = document.createElement('span');
      labelSpan.className = 'rs-action-label';
      labelSpan.textContent = action.label;

      btn.appendChild(iconSpan);
      btn.appendChild(labelSpan);
      actionsDiv.appendChild(btn);
    });

    catDiv.appendChild(headerDiv);
    catDiv.appendChild(actionsDiv);
    fragment.appendChild(catDiv);
  });

  return fragment;
}

// Helper function to update quick actions display
export function updateQuickActions(customerData) {
  const quickActionsContainer = document.getElementById('replysupport-quick-actions');
  if (!quickActionsContainer) return;

  const buttonsContainer = quickActionsContainer.querySelector('.rs-quick-actions-buttons');
  if (!buttonsContainer) return;

  if (customerData.found && customerData.customer) {
    buttonsContainer.innerHTML = '';
    buttonsContainer.appendChild(renderActionButtons(customerData));
    quickActionsContainer.classList.remove('replysupport-hidden');

    // Add event listeners to action buttons
    addQuickActionListeners(customerData);
  } else {
    quickActionsContainer.classList.add('replysupport-hidden');
  }

  // Update all actions as well
  updateAllActions(customerData);
}

// Helper function to update all actions display
export function updateAllActions(customerData) {
  const allActionsContainer = document.getElementById('replysupport-all-actions');
  if (!allActionsContainer) return;

  const contentContainer = allActionsContainer.querySelector('.rs-all-actions-content');
  if (!contentContainer) return;

  if (customerData.found && customerData.customer) {
    contentContainer.innerHTML = '';
    contentContainer.appendChild(renderActionCategories(customerData));
    allActionsContainer.classList.remove('replysupport-hidden');

    // Add event listeners
    addAllActionListeners(customerData);
    addToggleButtonListener();
    addCategoryToggleListeners();
  } else {
    allActionsContainer.classList.add('replysupport-hidden');
  }
}

// Helper function to add event listeners to all action buttons
function addAllActionListeners(customerData) {
  const actionItems = document.querySelectorAll('.rs-action-item');

  actionItems.forEach(item => {
    if (item.dataset.bound === '1') return;
    item.dataset.bound = '1';
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const actionType = item.dataset.action;

      if (item.disabled) return;

      handleAllAction(actionType, customerData);
    });
  });
}

// Toggle each category's actions panel
function addCategoryToggleListeners() {
  const headers = document.querySelectorAll('.rs-action-category .rs-category-header');
  headers.forEach((header) => {
    if (header.dataset.bound === '1') return;
    header.dataset.bound = '1';
    const toggle = header.querySelector('.rs-category-toggle');
    const container = header.parentElement?.querySelector('.rs-category-actions');
    const setState = (expanded) => {
      if (!container || !toggle) return;
      container.classList.toggle('replysupport-hidden', !expanded);
      toggle.textContent = expanded ? 'Collapse' : 'Expand';
      toggle.dataset.expanded = String(expanded);
      header.setAttribute('aria-expanded', String(expanded));
    };
    setState(false);
    const handler = (e) => {
      e.preventDefault();
      const expanded = toggle?.dataset.expanded === 'true';
      setState(!expanded);
    };
    header.addEventListener('click', handler);
    header.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') handler(e);
    });
  });
}

// Helper function to add toggle button listener
function addToggleButtonListener() {
  const toggleBtn = document.querySelector('.rs-toggle-actions-btn');
  if (!toggleBtn) return;
  // Guard against duplicate listener attachment
  if (toggleBtn.dataset.bound === '1') return;
  toggleBtn.dataset.bound = '1';

  toggleBtn.addEventListener('click', (e) => {
    e.preventDefault();
    const content = document.querySelector('.rs-all-actions-content');
    const isExpanded = toggleBtn.dataset.expanded === 'true';

    if (isExpanded) {
      content.classList.add('replysupport-hidden');
      toggleBtn.textContent = 'Show All';
      toggleBtn.dataset.expanded = 'false';
    } else {
      content.classList.remove('replysupport-hidden');
      toggleBtn.textContent = 'Hide All';
      toggleBtn.dataset.expanded = 'true';
    }
  });
}

// Helper function to add event listeners to quick action buttons
function addQuickActionListeners(customerData) {
  const buttons = document.querySelectorAll('.rs-quick-action-btn');

  buttons.forEach(button => {
    if (button.dataset.bound === '1') return;
    button.dataset.bound = '1';
    button.addEventListener('click', (e) => {
      e.preventDefault();
      const actionType = button.dataset.action;

      if (button.disabled) return;

      switch (actionType) {
        case ACTION_TYPES.REFUND:
          handleRefundAction(customerData);
          break;
        case ACTION_TYPES.CHANGE_PLAN:
          handleChangePlanAction(customerData);
          break;
        case ACTION_TYPES.CANCEL:
          handleCancelAction(customerData);
          break;
        case ACTION_TYPES.VIEW_DETAILS:
          handleViewDetailsAction(customerData);
          break;
        default:
          logger.warn('Unknown action type:', actionType);
      }
    });
  });
}

// Render actions (impure)
export function renderActions(actions, container, emailContent) {
  actions.forEach((action) => {
    const actionElement = document.createElement('div');
    actionElement.className = `replysupport-action replysupport-action-${action.priority}`;

    // Special handling for generate_reply action
    if (action.type === 'generate_reply') {
      actionElement.innerHTML = `
        <div class="replysupport-action-header">
          <h4>${escapeHtml(action.title)}</h4>
          <span class="replysupport-priority">${escapeHtml(action.priority)}</span>
        </div>
        <p class="replysupport-action-desc">${escapeHtml(action.description)}</p>
        <div class="replysupport-action-buttons">
          <button class="replysupport-generate-btn" data-action="generate">Generate Reply</button>
        </div>
      `;

      const genBtn = actionElement.querySelector('.replysupport-generate-btn');
      if (genBtn) {
        genBtn.addEventListener('click', async () => {
          if (composeState.generating) return;
          try {
            genBtn.setAttribute('disabled', 'true');
            genBtn.style.opacity = '0.7';
            await generateReply(emailContent);
          } finally {
            genBtn.removeAttribute('disabled');
            genBtn.style.opacity = '1';
          }
        });
      }
    } else {
      // Regular action handling
      actionElement.innerHTML = `
        <div class="replysupport-action-header">
          <h4>${escapeHtml(action.title)}</h4>
          <span class="replysupport-priority">${escapeHtml(action.priority)}</span>
        </div>
        <p class="replysupport-action-desc">${escapeHtml(action.description)}</p>
        <div class="replysupport-action-buttons">
          <button class="replysupport-action-btn" data-action="${escapeHtml(action.type)}">Execute Action</button>
        </div>
      `;

      actionElement.querySelector('.replysupport-action-btn').addEventListener('click', async () => {
        await executeAction(action.type, emailContent);
      });
    }

    container.appendChild(actionElement);
  });
}

// Backward compat helper (kept for calls elsewhere)
export function generateActions(emailContent, container) {
  const actions = computeActions(emailContent);
  renderActions(actions, container, emailContent);
}

export function ensureUIInjected(eventAbortController) {
  if (!document.getElementById('replysupport-container')) {
    injectReplySupportUI(eventAbortController);
  }
}
