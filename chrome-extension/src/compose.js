import { escapeHtml, showToast, sleep } from './utils.js';

// --- Inline draft flow helpers ---
export const composeState = {
  hasSnapshot: false,
  snapshot: null,
  lastCompose: null,
  deleteChip: null,
  repositionHandler: null,
  generating: false,
};

export async function findOrCreateReplyCompose() {
  // First check if there's already a visible compose body
  const existing = findVisibleComposeBody();
  if (existing) return existing;

  // Try to click the reply button
  const replyClicked = await clickReplyButton();
  if (!replyClicked) {
    console.warn('ReplySupport: Could not find or click reply button');
    return null;
  }

  // Wait for compose box to appear with multiple retry strategies
  for (let i = 0; i < 20; i += 1) {
    await sleep(100);
    const found = findVisibleComposeBody();
    if (found) return found;

    // If we're halfway through and still no compose box, try clicking reply again
    if (i === 10) {
      console.log('ReplySupport: Retrying reply button click');
      await clickReplyButton();
    }
  }

  console.warn('ReplySupport: Compose box did not appear after clicking reply');
  return null;
}

export function findVisibleComposeBody() {
  const nodes = Array.from(document.querySelectorAll('div[aria-label="Message Body"]'));
  const visible = nodes.find((el) => el && el.offsetParent !== null && el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().width > 0);
  return visible || null;
}

export async function clickReplyButton() {
  try {
    // Enhanced reply button detection with multiple strategies
    const selectors = [
      '[aria-label^="Reply"]',
      '[data-tooltip^="Reply"]',
      '[data-tooltip*="Reply"]',
      'div[role="button"][aria-label*="Reply"]',
      'div[role="button"][data-tooltip*="Reply"]',
      'div[role="button"]'
    ];

    let candidates = [];
    for (const selector of selectors) {
      try {
        const elements = Array.from(document.querySelectorAll(selector));
        candidates = candidates.concat(elements);
      } catch (e) {
        continue;
      }
    }

    // Remove duplicates
    candidates = [...new Set(candidates)];

    const btn = candidates.find((el) => {
      if (!el || !el.offsetParent) return false; // Must be visible

      const label = (el.getAttribute('aria-label') || el.getAttribute('data-tooltip') || el.textContent || '').toLowerCase();
      const hasReplyText = label.includes('reply');

      // Also check for reply icons
      const hasReplyIcon = el.querySelector('svg[aria-label*="Reply"], svg[data-tooltip*="Reply"]') !== null;

      return hasReplyText || hasReplyIcon;
    });

    if (btn) {
      // Ensure the button is clickable
      if (btn.offsetParent && btn.getBoundingClientRect().width > 0) {
        btn.click();
        return true;
      }
    }

    // Fallback: try to find any visible button in the email header area
    const emailHeader = document.querySelector('.hP')?.closest('div') || document.querySelector('[role="main"]');
    if (emailHeader) {
      const fallbackButtons = Array.from(emailHeader.querySelectorAll('div[role="button"]'));
      const replyButton = fallbackButtons.find(b => {
        const rect = b.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && b.offsetParent;
      });

      if (replyButton) {
        replyButton.click();
        return true;
      }
    }

  } catch (error) {
    console.warn('ReplySupport: Error clicking reply button', error);
  }
  return false;
}

export function takeComposeSnapshot(compose) {
  const selection = getSelectionSnapshotIn(compose);
  return { html: compose.innerHTML, selection };
}

export function restoreComposeSnapshot(compose, snapshot) {
  if (!compose || !snapshot) return;
  compose.innerHTML = snapshot.html || '';
  if (snapshot.selection) {
    try { restoreSelectionIn(compose, snapshot.selection); } catch { placeCaretAtEnd(compose); }
  } else {
    placeCaretAtEnd(compose);
  }
}

export function setComposeText(compose, text) {
  setComposeHtml(compose, toGmailHtmlFromPlainText(text || ''));
}

export function setComposeHtml(compose, html) {
  compose.innerHTML = html || '';
}

export function placeCaretAtEnd(el) {
  try {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {}
}

export function toGmailHtmlFromPlainText(text) {
  const escaped = escapeHtml(text || '');
  const lines = escaped.split(/\r?\n/);
  const divs = lines.map((line) => (line.trim() === '' ? '<div><br></div>' : `<div>${line}</div>`));
  // Ensure at least one trailing break for caret placement
  if (!divs.length) divs.push('<div><br></div>');
  return divs.join('');
}

export function insertIntoCompose(text) {
  // Try to find Gmail reply box
  const editable = document.querySelector('div[aria-label="Message Body"]') || document.querySelector('[contenteditable="true"]');
  if (editable) {
    editable.focus();
    document.execCommand('insertText', false, text);
  } else {
    showToast('Compose box not found');
  }
}

export function showDeleteDraftChip(compose, onClick) {
  removeDeleteDraftChip();
  const chip = document.createElement('button');
  chip.className = 'replysupport-delete-chip';
  chip.type = 'button';
  chip.textContent = 'Delete draft';
  chip.addEventListener('click', () => typeof onClick === 'function' && onClick());
  document.body.appendChild(chip);

  const reposition = () => {
    try {
      const rect = compose.getBoundingClientRect();
      chip.style.position = 'absolute';
      chip.style.left = `${Math.max(8, rect.left + rect.width - chip.offsetWidth - 8 + window.scrollX)}px`;
      chip.style.top = `${Math.max(8, rect.bottom - chip.offsetHeight - 8 + window.scrollY)}px`;
      chip.style.zIndex = '10002';
    } catch {}
  };
  reposition();
  window.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition, true);
  const mo = new MutationObserver(() => reposition());
  try { mo.observe(compose, { attributes: true, childList: true, subtree: true }); } catch {}

  composeState.deleteChip = chip;
  composeState.repositionHandler = () => {
    window.removeEventListener('scroll', reposition, true);
    window.removeEventListener('resize', reposition, true);
    try { mo.disconnect(); } catch {};
  };
}

export function removeDeleteDraftChip() {
  if (composeState.repositionHandler) {
    try { composeState.repositionHandler(); } catch {}
    composeState.repositionHandler = null;
  }
  if (composeState.deleteChip && composeState.deleteChip.parentNode) {
    composeState.deleteChip.parentNode.removeChild(composeState.deleteChip);
  }
  composeState.deleteChip = null;
}

export function getSelectionSnapshotIn(root) {
  try {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer)) return null;
    const anchorPath = getNodePath(root, range.startContainer);
    const focusPath = getNodePath(root, range.endContainer);
    return {
      startPath: anchorPath,
      startOffset: range.startOffset,
      endPath: focusPath,
      endOffset: range.endOffset,
      collapsed: range.collapsed,
    };
  } catch {
    return null;
  }
}

export function restoreSelectionIn(root, snap) {
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  const range = document.createRange();
  const start = resolveNodePath(root, snap.startPath);
  const end = resolveNodePath(root, snap.endPath);
  range.setStart(start || root, typeof snap.startOffset === 'number' ? snap.startOffset : 0);
  range.setEnd(end || root, typeof snap.endOffset === 'number' ? snap.endOffset : 0);
  sel.addRange(range);
}

export function getNodePath(root, node) {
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
}

export function resolveNodePath(root, path) {
  try {
    return path.reduce((node, idx) => (node && node.childNodes && node.childNodes[idx]) || node, root);
  } catch {
    return root;
  }
}

export function emitTelemetry(event, meta = {}) {
  try {
    chrome.runtime.sendMessage({ type: 'TELEMETRY_EVENT', payload: { event, meta, ts: Date.now() } }, () => {});
  } catch {}
}

export function showApprovalModal(draft, citations) {
  return new Promise((resolve) => {
    const panel = document.getElementById('replysupport-panel');
    const sheet = document.getElementById('replysupport-approval');
    if (!panel || !sheet) return resolve(false);

    sheet.innerHTML = '';

    const heading = document.createElement('h3');
    heading.textContent = 'Approve Draft';
    sheet.appendChild(heading);

    const textarea = document.createElement('textarea');
    textarea.id = 'rs-draft';
    textarea.textContent = draft;
    sheet.appendChild(textarea);

    const citationDiv = document.createElement('div');
    citationDiv.style.marginTop = '6px';
    citationDiv.style.color = '#5f6368';
    citationDiv.style.fontSize = '12px';
    citationDiv.textContent = Array.isArray(citations) && citations.length
      ? 'Citations: ' + citations.map(c => `[#${(c.file_id || '').slice(0, 6)}]`).join(' ')
      : 'No citations';
    sheet.appendChild(citationDiv);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'replysupport-approval-actions';
    const cancelBtnEl = document.createElement('button');
    cancelBtnEl.id = 'rs-cancel';
    cancelBtnEl.className = 'replysupport-btn-secondary';
    cancelBtnEl.textContent = 'Cancel';
    const approveBtnEl = document.createElement('button');
    approveBtnEl.id = 'rs-approve';
    approveBtnEl.className = 'replysupport-btn-primary';
    approveBtnEl.textContent = 'Approve & Insert';
    actionsRow.appendChild(cancelBtnEl);
    actionsRow.appendChild(approveBtnEl);
    sheet.appendChild(actionsRow);

    const hide = () => sheet.classList.add('replysupport-hidden');
    sheet.classList.remove('replysupport-hidden');

    const onCancelClick = () => { hide(); resolve(false); cleanup(); };
    const onApprove = () => {
      const edited = sheet.querySelector('#rs-draft').value;
      hide(); resolve(true); cleanup();
      insertIntoCompose(edited);
    };
    const onKey = (e) => { if (e.key === 'Escape') { onCancelClick(); } };

    cancelBtnEl.addEventListener('click', onCancelClick);
    approveBtnEl.addEventListener('click', onApprove);
    document.addEventListener('keydown', onKey, { once: true });

    function cleanup() {
      // remove listeners if needed later
    }
  });
}

export async function approveAndInsertDraft(draft, citations) {
  const confirmed = await showApprovalModal(draft, citations);
  if (!confirmed) return;
  insertIntoCompose(draft);
  // Log approval
  await new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: 'LOG_APPROVAL', payload: { actor: 'agent', type: 'reply', payload: { draft }, citations } },
      () => resolve(true)
    );
  });
}

export async function generateReply(emailContent) {
  const statusText = document.getElementById('replysupport-status-text');
  try {
    if (composeState.generating) { showToast('Already drafting...'); return; }
    composeState.generating = true;
    emitTelemetry('generate_click');
    if (statusText) statusText.textContent = 'Generating draft...';

    const compose = await findOrCreateReplyCompose();
    if (!compose) {
      showToast('Reply box not found');
      emitTelemetry('generate_fail', { reason: 'compose_not_found' });
      composeState.generating = false;
      return;
    }

    removeDeleteDraftChip();
    const snapshot = takeComposeSnapshot(compose);
    composeState.hasSnapshot = true;
    composeState.snapshot = snapshot;
    composeState.lastCompose = compose;

    // Insert generating placeholder
    setComposeText(compose, 'Drafting...');
    placeCaretAtEnd(compose);

    const payload = {
      assistant_id: null, // use backend env if set
      email_text: `Subject: ${emailContent.subject}\nFrom: ${emailContent.sender}\n\n${emailContent.body}`,
      context: { subject: emailContent.subject, from: emailContent.sender },
    };
    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GENERATE_DRAFT', payload }, (res) => resolve(res));
    });
    if (!result || !result.success) throw new Error(result?.error || 'Failed to generate draft');
    const { draft } = result.data;

    // Replace placeholder with draft as plain text converted to Gmail HTML
    setComposeHtml(compose, toGmailHtmlFromPlainText(draft || ''));
    placeCaretAtEnd(compose);
    showDeleteDraftChip(compose, () => {
      emitTelemetry('draft_delete_click');
      if (composeState.hasSnapshot && composeState.snapshot) {
        restoreComposeSnapshot(compose, composeState.snapshot);
        composeState.hasSnapshot = false;
        composeState.snapshot = null;
      } else {
        setComposeHtml(compose, '');
      }
      removeDeleteDraftChip();
      showToast('Draft removed.');
      emitTelemetry('draft_delete_restore_success');
    });

    if (statusText) statusText.textContent = 'Draft ready in compose';
    emitTelemetry('generate_success');
  } catch (e) {
    console.error('ReplySupport: generate failed', e);
    try {
      if (composeState.hasSnapshot && composeState.lastCompose && composeState.snapshot) {
        restoreComposeSnapshot(composeState.lastCompose, composeState.snapshot);
        composeState.hasSnapshot = false;
        composeState.snapshot = null;
      }
    } catch {}
    removeDeleteDraftChip();
    showToast("Couldn't generate.");
    if (statusText) statusText.textContent = 'Generate failed';
    emitTelemetry('generate_fail', { error: String(e) });
  } finally {
    composeState.generating = false;
  }
}
