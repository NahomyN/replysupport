# Activity Log

## 2025-10-13

- 🔒 Security - OAuth token transport via Redis handle
  - Opaque UUID handle stored in Redis (TTL ~120s); no tokens in URLs
  - Signed state + nonce cookie (Secure in prod); tightened CORS
  - Added ioredis, handle store, and docs for local Redis usage

## 2025-10-05

- ✨ Feature: Implemented customer auto-detection and status display in Gmail
  - Files: `chrome-extension/content.js`, `chrome-extension/content.css`
  - Added customer status UI, loading states, caching, and debounce flow

- ✨ Feature: Quick Actions section (Refund, Change Plan, Cancel, View Details)
  - Files: `chrome-extension/content.js`, `chrome-extension/content.css`
  - Contextual rendering based on subscription status

- ✨ Feature: All Actions section with grouped categories (Refunds, Plan Changes, Cancellations, Account Management, Support)
  - Files: `chrome-extension/content.js`, `chrome-extension/content.css`
  - Toggleable "Show/Hide All" with listener guard

- ✨ Feature: Custom confirmation modals with financial impact
  - Files: `chrome-extension/content.js`, `chrome-extension/content.css`
  - Replaced browser dialogs; added accessibility, animations, dark mode

- ✅ Preference: "Don’t ask again" per action type
  - Files: `chrome-extension/content.js`, `chrome-extension/popup.html`, `chrome-extension/popup.js`, `chrome-extension/prefs.html`, `chrome-extension/prefs.js`
  - Stored in chrome.storage.local under `rsDontAskPrefs`; added popup Manage to reset per-action flags

- 🛡️ Security: Sanitized subscription details HTML
  - Files: `chrome-extension/content.js`
  - Switched to DOM-based assembly before injecting into modal

- 🐛 Fix: Listener duplication guard
  - Files: `chrome-extension/content.js`
  - Guards for quick-action buttons, all-action items, and the toggle button

- 🧪 Tests: Added unit tests
  - Files: `chrome-extension/tests/content.test.js`
  - Cases for email scraping, action rendering, and preferences read/write

- 🧰 Dev: Local preview for test page and UI injection
  - Commands: `python -m http.server 5500` in `chrome-extension/`
  - Used Playwright MCP to inject mock ReplySupport panel on `test-gmail.html`

- 📄 Docs: Task files updated with completion notes
  - Files: `tasks/stripe-subscription-management-task2-2.md`, `tasks/stripe-subscription-management-task2-3.md`, `tasks/stripe-subscription-management-task3-1.md`

- 🔗 Stripe: Recommended workflow to seed Stripe Test Mode (products, prices, customers, subscriptions) for real “Found” state in Gmail

---

## File summary
- Modified: `chrome-extension/content.js`, `chrome-extension/content.css`, `chrome-extension/popup.html`, `chrome-extension/popup.js`, `chrome-extension/tests/content.test.js`
- Added: `chrome-extension/prefs.html`, `chrome-extension/prefs.js`
- Updated tasks: `tasks/stripe-subscription-management-task2-2.md`, `tasks/stripe-subscription-management-task2-3.md`, `tasks/stripe-subscription-management-task3-1.md`

