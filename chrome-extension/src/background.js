// Background script for ReplySupport Chrome Extension

// Production backend URL — update this after your first `vercel deploy`
const PRODUCTION_API_URL = 'https://replysupport.vercel.app/api';

console.log('ReplySupport: Background script loaded');

// Handle extension installation
chrome.runtime.onInstalled.addListener((details) => {
  console.log('ReplySupport: Extension installed/updated', details);

  // Merge defaults only for missing keys (preserve existing settings)
  chrome.storage.local.get(['settings'], (result) => {
    const existing = result.settings || {};
    const defaults = {
      apiEndpoint: PRODUCTION_API_URL,
      autoAnalyze: true,
      showNotifications: true,
    };
    const merged = { ...defaults, ...existing };
    chrome.storage.local.set({ settings: merged });
  });
});

// Handle messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('ReplySupport: Message received', request);

  switch (request.type) {
    case 'GENERATE_DRAFT':
      (async () => {
        try {
          const result = await handleGenerateDraft(request.payload);
          sendResponse(result);
        } catch (e) {
          sendResponse({ success: false, error: String(e) });
        }
      })();
      return true;

    case 'LOG_APPROVAL':
      (async () => {
        try {
          const result = await handleLogApproval(request.payload);
          sendResponse(result);
        } catch (e) {
          sendResponse({ success: false, error: String(e) });
        }
      })();
      return true;
    case 'EXECUTE_ACTION':
      (async () => {
        try {
          const result = await handleActionExecution(request.action, request.emailContent);
          sendResponse(result);
        } catch (e) {
          sendResponse({ success: false, error: String(e) });
        }
      })();
      return true; // async response

    case 'GET_SETTINGS':
      chrome.storage.local.get(['settings'], (result) => {
        sendResponse(result.settings || {});
      });
      return true; // Keep message channel open for async response

    case 'UPDATE_SETTINGS':
      chrome.storage.local.set({ settings: request.settings }, () => {
        sendResponse({ success: true });
      });
      return true;
    case 'TELEMETRY_EVENT':
      (async () => {
        try {
          const result = await handleTelemetry(request.payload);
          sendResponse(result);
        } catch (e) {
          sendResponse({ success: false, error: String(e) });
        }
      })();
      return true;

    default:
      console.log('ReplySupport: Unknown message type', request.type);
  }
});

// Handle action execution
async function handleActionExecution(actionType, emailContent) {
  try {
    console.log(`ReplySupport: Executing action ${actionType}`, emailContent);

    // Get settings
    const settings = await getSettings();

    // Call web app API
    const endpoint = `${settings.apiEndpoint || PRODUCTION_API_URL}/actions/execute`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: actionType,
        emailContent: emailContent,
        timestamp: new Date().toISOString()
      })
    });

    if (!response.ok) {
      throw new Error(`API call failed: ${response.status}`);
    }

    let result;
    try {
      result = await response.json();
    } catch (_) {
      result = { message: 'ok' };
    }
    console.log('ReplySupport: Action executed successfully', result);
    return { success: true, actionType, result };
  } catch (error) {
    console.error('ReplySupport: Failed to execute action', error);
    return { success: false, actionType, error: String(error) };
  }
}

async function handleGenerateDraft(payload) {
  const settings = await getSettings();
  const endpoint = `${settings.apiEndpoint || PRODUCTION_API_URL}/generate-draft`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`generate-draft failed: ${res.status}`);
  const data = await res.json();
  return { success: true, data };
}

async function handleLogApproval(payload) {
  const settings = await getSettings();
  const endpoint = `${settings.apiEndpoint || PRODUCTION_API_URL}/approvals/log`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`approvals/log failed: ${res.status}`);
  const data = await res.json();
  return { success: true, data };
}

// Get extension settings
function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['settings'], (result) => {
      resolve(result.settings || {});
    });
  });
}

async function handleTelemetry(payload) {
  try {
    const settings = await getSettings();
    const endpoint = `${settings.apiEndpoint || PRODUCTION_API_URL}/approvals/log`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actor: 'agent',
        type: 'reply',
        payload: { event: payload?.event, meta: payload?.meta, ts: payload?.ts },
      }),
    });
    if (!res.ok) throw new Error(`telemetry failed: ${res.status}`);
    return { success: true };
  } catch (e) {
    console.warn('ReplySupport: telemetry failed', e);
    return { success: false, error: String(e) };
  }
}

// tabs.onUpdated injection removed - content scripts are declared in manifest
