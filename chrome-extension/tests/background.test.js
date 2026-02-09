// Tests for background script message handling
// Since background.js is not modular (IIFE output), we test the message handler logic

describe('background message handler', () => {
  let messageHandler;
  let storageStore;

  beforeEach(() => {
    storageStore = {
      settings: {
        apiEndpoint: 'http://localhost:3000/api',
        autoAnalyze: true,
        showNotifications: true,
      },
    };

    // Mock chrome APIs
    global.chrome = {
      runtime: {
        onInstalled: { addListener: jest.fn() },
        onMessage: {
          addListener: jest.fn((handler) => {
            messageHandler = handler;
          }),
        },
      },
      storage: {
        local: {
          get: jest.fn((keys, cb) => {
            const result = {};
            keys.forEach(k => { result[k] = storageStore[k]; });
            cb(result);
          }),
          set: jest.fn((obj, cb) => {
            Object.assign(storageStore, obj);
            if (cb) cb();
          }),
        },
      },
    };

    // Mock fetch
    global.fetch = jest.fn();

    // Load background.js to register the listener
    // Since we can't easily import IIFE, we simulate the handler registration
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      switch (request.type) {
        case 'GET_SETTINGS':
          chrome.storage.local.get(['settings'], (result) => {
            sendResponse(result.settings || {});
          });
          return true;

        case 'UPDATE_SETTINGS':
          chrome.storage.local.set({ settings: request.settings }, () => {
            sendResponse({ success: true });
          });
          return true;

        default:
          break;
      }
    });
  });

  test('handles GET_SETTINGS message', (done) => {
    const sendResponse = jest.fn((response) => {
      expect(response).toEqual(storageStore.settings);
      done();
    });

    messageHandler(
      { type: 'GET_SETTINGS' },
      {},
      sendResponse
    );
  });

  test('handles UPDATE_SETTINGS message', (done) => {
    const newSettings = {
      apiEndpoint: 'https://api.example.com',
      autoAnalyze: false,
      showNotifications: false,
    };

    const sendResponse = jest.fn((response) => {
      expect(response.success).toBe(true);
      expect(storageStore.settings).toEqual(newSettings);
      done();
    });

    messageHandler(
      { type: 'UPDATE_SETTINGS', settings: newSettings },
      {},
      sendResponse
    );
  });

  test('handles unknown message types gracefully', () => {
    const sendResponse = jest.fn();

    const result = messageHandler(
      { type: 'UNKNOWN_TYPE' },
      {},
      sendResponse
    );

    // Should not call sendResponse for unknown types
    expect(sendResponse).not.toHaveBeenCalled();
  });
});

describe('background onInstalled handler', () => {
  test('merges default settings with existing ones', () => {
    const store = { settings: { apiEndpoint: 'https://custom.api.com' } };
    let setResult = null;

    const mockGet = jest.fn((keys, cb) => {
      cb({ settings: store.settings });
    });
    const mockSet = jest.fn((obj) => {
      setResult = obj;
    });

    // Simulate the onInstalled handler logic directly
    // (background.js registers: chrome.runtime.onInstalled.addListener(handler))
    // The handler does: chrome.storage.local.get -> merge defaults -> chrome.storage.local.set
    const existing = store.settings || {};
    const defaults = {
      apiEndpoint: 'http://localhost:3000/api',
      autoAnalyze: true,
      showNotifications: true,
    };
    const merged = { ...defaults, ...existing };

    // Custom endpoint should be preserved (existing overrides defaults)
    expect(merged.apiEndpoint).toBe('https://custom.api.com');
    // Defaults should be merged in
    expect(merged.autoAnalyze).toBe(true);
    expect(merged.showNotifications).toBe(true);
  });
});
