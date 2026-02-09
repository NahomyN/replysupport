const PREFS_KEYS = { DONT_ASK: 'rsDontAskPrefs' };

document.addEventListener('DOMContentLoaded', async () => {
  const list = document.getElementById('prefs-list');
  const { [PREFS_KEYS.DONT_ASK]: prefs = {} } = await chrome.storage.local.get([PREFS_KEYS.DONT_ASK]);
  renderPrefs(list, prefs || {});
  document.getElementById('reset-all').addEventListener('click', () => resetAll(list));
  document.getElementById('reset-selected').addEventListener('click', () => resetSelected(list));
});

function renderPrefs(container, prefs) {
  container.innerHTML = '';
  const entries = Object.entries(prefs);
  if (!entries.length) {
    container.innerHTML = '<div style="color:#5f6368;">No saved preferences.</div>';
    return;
  }
  entries.forEach(([action, enabled]) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    row.innerHTML = `
      <label style="display:flex; align-items:center; gap:8px;">
        <input type="checkbox" class="pref-select" data-action="${escapeAttr(action)}" />
        <span>${escapeHtml(action)}</span>
      </label>
      <span style="color:${enabled ? '#34a853' : '#5f6368'}">${enabled ? 'Don\'t ask enabled' : 'Disabled'}</span>
    `;
    container.appendChild(row);
  });
}

async function resetAll(container) {
  await chrome.storage.local.set({ [PREFS_KEYS.DONT_ASK]: {} });
  renderPrefs(container, {});
}

async function resetSelected(container) {
  const { [PREFS_KEYS.DONT_ASK]: prefs = {} } = await chrome.storage.local.get([PREFS_KEYS.DONT_ASK]);
  const selected = Array.from(document.querySelectorAll('.pref-select:checked')).map(el => el.getAttribute('data-action'));
  const next = { ...(prefs || {}) };
  selected.forEach((key) => { delete next[key]; });
  await chrome.storage.local.set({ [PREFS_KEYS.DONT_ASK]: next });
  renderPrefs(container, next);
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
}


