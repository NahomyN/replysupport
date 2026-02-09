// Mock chrome APIs before imports
global.chrome = {
  storage: {
    local: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((obj, cb) => cb && cb()),
    },
    session: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((obj, cb) => cb && cb()),
    },
  },
  runtime: {
    sendMessage: jest.fn(),
    onMessage: { addListener: jest.fn() },
  },
};

import { waitForGmail, scrapeCurrentEmail } from '../src/gmail-observer.js';

describe('waitForGmail', () => {
  test('resolves when Gmail elements found', async () => {
    // Create Gmail-like DOM
    const mainDiv = document.createElement('div');
    mainDiv.setAttribute('role', 'main');
    document.body.appendChild(mainDiv);

    const result = await waitForGmail();
    expect(result).toBe(true);

    document.body.removeChild(mainDiv);
  });

  test('resolves when .nH element exists', async () => {
    const nhDiv = document.createElement('div');
    nhDiv.className = 'nH';
    document.body.appendChild(nhDiv);

    const result = await waitForGmail();
    expect(result).toBe(true);

    document.body.removeChild(nhDiv);
  });

  test('resolves even with just document.body', async () => {
    // document.body always exists in jsdom, so this should resolve immediately
    const result = await waitForGmail();
    expect(result).toBe(true);
  });
});

describe('scrapeCurrentEmail', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  test('extracts subject from .hP element', () => {
    const subjectEl = document.createElement('h2');
    subjectEl.className = 'hP';
    subjectEl.textContent = 'Test Subject Line';
    document.body.appendChild(subjectEl);

    const result = scrapeCurrentEmail();
    expect(result.subject).toBe('Test Subject Line');
  });

  test('extracts sender from span[email] element', () => {
    const senderEl = document.createElement('span');
    senderEl.setAttribute('email', 'sender@test.com');
    document.body.appendChild(senderEl);

    const result = scrapeCurrentEmail();
    expect(result.sender).toBe('sender@test.com');
  });

  test('extracts body from .a3s element', () => {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'a3s';
    bodyEl.innerText = 'This is the email body content';
    document.body.appendChild(bodyEl);

    const result = scrapeCurrentEmail();
    expect(result.body).toBe('This is the email body content');
  });

  test('includes timestamp', () => {
    const result = scrapeCurrentEmail();
    expect(result.timestamp).toBeDefined();
    // Should be a valid ISO date string
    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
  });

  test('truncates body to 2000 characters', () => {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'a3s';
    bodyEl.innerText = 'x'.repeat(3000);
    document.body.appendChild(bodyEl);

    const result = scrapeCurrentEmail();
    expect(result.body.length).toBeLessThanOrEqual(2000);
  });

  test('uses fallback values when Gmail elements are missing', () => {
    const result = scrapeCurrentEmail();
    // When no .hP element, falls back to document.title or 'Gmail'
    expect(result.subject).toBeDefined();
    // When no span[email], sender is empty string
    expect(result.sender).toBe('');
  });
});
