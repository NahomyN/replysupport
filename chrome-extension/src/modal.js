import { logger } from './utils.js';
import { setDontAskPref } from './prefs.js';

// Custom Modal System (A11Y-2: focus trap, CSS-1: updated class names)
export function createModal({ title, message, confirmText = 'Confirm', cancelText = 'Cancel', financialImpact = null, isDestructive = false, onConfirm, onCancel, actionType = null }) {
  // Create modal container
  const modal = document.createElement('div');
  modal.className = 'replysupport-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'rs-modal-title');

  // Build overlay
  const overlay = document.createElement('div');
  overlay.className = 'rs-modal-overlay';

  // Build modal content container
  const contentEl = document.createElement('div');
  contentEl.className = 'rs-modal-content';

  // Header
  const headerEl = document.createElement('div');
  headerEl.className = 'rs-modal-header';
  const titleEl = document.createElement('h3');
  titleEl.id = 'rs-modal-title';
  titleEl.textContent = title;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'rs-modal-close';
  closeBtn.setAttribute('aria-label', 'Close dialog');
  closeBtn.textContent = '\u00D7';
  headerEl.appendChild(titleEl);
  headerEl.appendChild(closeBtn);

  // Body
  const bodyEl = document.createElement('div');
  bodyEl.className = 'rs-modal-body';
  const msgEl = document.createElement('p');
  msgEl.className = 'rs-modal-message';
  msgEl.textContent = message;
  bodyEl.appendChild(msgEl);

  // Financial impact
  if (financialImpact) {
    const fiDiv = document.createElement('div');
    fiDiv.className = 'rs-financial-impact ' + financialImpact.impact;
    const fiHeader = document.createElement('div');
    fiHeader.className = 'rs-impact-header';
    const fiIcon = document.createElement('span');
    fiIcon.className = 'rs-impact-icon';
    fiIcon.textContent = financialImpact.impact === 'negative' ? '$' : '+';
    const fiLabel = document.createElement('span');
    fiLabel.className = 'rs-impact-label';
    fiLabel.textContent = 'Financial Impact';
    fiHeader.appendChild(fiIcon);
    fiHeader.appendChild(fiLabel);
    const fiAmount = document.createElement('div');
    fiAmount.className = 'rs-impact-amount';
    fiAmount.textContent = financialImpact.amount;
    const fiDesc = document.createElement('div');
    fiDesc.className = 'rs-impact-description';
    fiDesc.textContent = financialImpact.description;
    fiDiv.appendChild(fiHeader);
    fiDiv.appendChild(fiAmount);
    fiDiv.appendChild(fiDesc);
    bodyEl.appendChild(fiDiv);
  }

  // Don't ask checkbox
  let dontAskCheckbox = null;
  if (actionType) {
    const dontAskLabel = document.createElement('label');
    dontAskLabel.className = 'rs-modal-dont-ask';
    dontAskCheckbox = document.createElement('input');
    dontAskCheckbox.type = 'checkbox';
    dontAskCheckbox.className = 'rs-modal-dont-ask-checkbox';
    dontAskCheckbox.dataset.action = actionType;
    const dontAskText = document.createElement('span');
    dontAskText.textContent = "Don't ask me again for this action";
    dontAskLabel.appendChild(dontAskCheckbox);
    dontAskLabel.appendChild(dontAskText);
    bodyEl.appendChild(dontAskLabel);
  }

  // Footer
  const footerEl = document.createElement('div');
  footerEl.className = 'rs-modal-footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'rs-modal-btn-cancel';
  cancelBtn.textContent = cancelText;
  const confirmBtn = document.createElement('button');
  confirmBtn.className = 'rs-modal-btn-confirm' + (isDestructive ? ' destructive' : '');
  confirmBtn.textContent = confirmText;
  footerEl.appendChild(cancelBtn);
  footerEl.appendChild(confirmBtn);

  contentEl.appendChild(headerEl);
  contentEl.appendChild(bodyEl);
  contentEl.appendChild(footerEl);
  modal.appendChild(overlay);
  modal.appendChild(contentEl);

  // Add to document
  document.body.appendChild(modal);

  // Prevent body scroll
  document.body.style.overflow = 'hidden';

  // Close modal function
  const closeModal = () => {
    document.body.style.overflow = '';
    modal.remove();
  };

  // Event listeners
  overlay.addEventListener('click', () => {
    closeModal();
    if (onCancel) onCancel();
  });

  closeBtn.addEventListener('click', () => {
    closeModal();
    if (onCancel) onCancel();
  });

  cancelBtn.addEventListener('click', () => {
    closeModal();
    if (onCancel) onCancel();
  });

  confirmBtn.addEventListener('click', async () => {
    // Save preference if checkbox checked
    if (actionType && dontAskCheckbox && dontAskCheckbox.checked) {
      await setDontAskPref(actionType, true);
    }
    closeModal();
    if (onConfirm) onConfirm();
  });

  // ESC key to close
  const handleEsc = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      if (onCancel) onCancel();
      document.removeEventListener('keydown', handleEsc);
    }
  };
  document.addEventListener('keydown', handleEsc);

  // A11Y-2: Focus trap within modal
  const handleFocusTrap = (e) => {
    if (e.key !== 'Tab') return;
    const focusableSelectors = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const focusable = Array.from(contentEl.querySelectorAll(focusableSelectors)).filter(el => !el.disabled);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  contentEl.addEventListener('keydown', handleFocusTrap);

  // Focus confirm button
  confirmBtn.focus();

  return modal;
}
