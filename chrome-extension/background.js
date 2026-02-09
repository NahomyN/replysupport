'use strict';

// Production backend URL — update this after your first `vercel deploy`
const PRODUCTION_API_URL = 'https://replysupport.vercel.app/api';

const DEFAULT_SETTINGS = {
  apiEndpoint: PRODUCTION_API_URL,
  autoAnalyze: true,
  showNotifications: true,
};

const getSettings = () =>
  new Promise((resolve) => {
    chrome.storage.local.get(['settings'], (result) => {
      resolve(result.settings || { ...DEFAULT_SETTINGS });
    });
  });

const getApiEndpoint = async () => {
  const settings = await getSettings();
  return settings.apiEndpoint || DEFAULT_SETTINGS.apiEndpoint;
};

const postJson = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`API call failed: ${response.status}`);
  }
  return response.json();
};

console.log('ReplySupport: Background script loaded');

chrome.runtime.onInstalled.addListener((details) => {
  console.log('ReplySupport: Extension installed/updated', details);
  chrome.storage.local.get(['settings'], (result) => {
    const merged = { ...DEFAULT_SETTINGS, ...(result.settings || {}) };
    chrome.storage.local.set({ settings: merged });
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log('ReplySupport: Message received', message);

  switch (message.type) {
    case 'GET_SETTINGS':
      chrome.storage.local.get(['settings'], (result) => {
        sendResponse(result.settings || { ...DEFAULT_SETTINGS });
      });
      return true;

    case 'UPDATE_SETTINGS':
      chrome.storage.local.set({ settings: message.settings }, () => {
        sendResponse({ success: true });
      });
      return true;

    case 'GENERATE_DRAFT':
      (async () => {
        try {
          const endpoint = await getApiEndpoint();
          const data = await postJson(`${endpoint}/generate-draft`, message.payload);
          sendResponse({ success: true, data });
        } catch (error) {
          sendResponse({ success: false, error: String(error) });
        }
      })();
      return true;

    case 'LOG_APPROVAL':
      (async () => {
        try {
          const endpoint = await getApiEndpoint();
          const data = await postJson(`${endpoint}/approvals/log`, message.payload);
          sendResponse({ success: true, data });
        } catch (error) {
          sendResponse({ success: false, error: String(error) });
        }
      })();
      return true;

    case 'EXECUTE_ACTION':
      (async () => {
        try {
          console.log(`ReplySupport: Executing action ${message.action}`, message.emailContent);
          const endpoint = await getApiEndpoint();
          const data = await postJson(`${endpoint}/actions/execute`, {
            action: message.action,
            emailContent: message.emailContent,
            timestamp: new Date().toISOString(),
          });
          console.log('ReplySupport: Action executed successfully', data);
          sendResponse({ success: true, actionType: message.action, result: data });
        } catch (error) {
          console.error('ReplySupport: Failed to execute action', error);
          sendResponse({ success: false, actionType: message.action, error: String(error) });
        }
      })();
      return true;

    case 'TELEMETRY_EVENT':
      (async () => {
        try {
          const endpoint = await getApiEndpoint();
          await postJson(`${endpoint}/approvals/log`, {
            actor: 'agent',
            type: 'reply',
            payload: {
              event: message.payload?.event,
              meta: message.payload?.meta,
              ts: message.payload?.ts,
            },
          });
          sendResponse({ success: true });
        } catch (error) {
          console.warn('ReplySupport: telemetry failed', error);
          sendResponse({ success: false, error: String(error) });
        }
      })();
      return true;

    default:
      console.log('ReplySupport: Unknown message type', message.type);
      break;
  }
});
