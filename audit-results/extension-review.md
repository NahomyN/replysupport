# Chrome Extension Code Review

**Reviewer:** extension-reviewer
**Date:** 2026-02-08
**Scope:** All files under `chrome-extension/`

---

## Summary

The Chrome Extension implements a Gmail content script that overlays a customer-service UI (chip + popover + modals), communicates with a background service worker, and makes API calls to a local backend for Stripe customer lookups and draft generation. Overall the code is functional but has several issues ranging from memory leaks to security concerns, accessibility gaps, and test quality problems.

**Critical issues:** 4
**High issues:** 8
**Medium issues:** 12
**Low issues:** 8

---

## 1. BUGS

### BUG-1: MutationObserver in `setupDocking()` never disconnected (Memory Leak)
- **Severity:** Critical
- **File:** `chrome-extension/content.js:212-213`
- **Description:** A `MutationObserver` is created observing `{ childList: true, subtree: true, attributes: true }` on the main Gmail container. It is never disconnected. Since Gmail is an SPA, this observer persists for the entire tab lifetime. Observing `attributes: true` on `subtree: true` of the entire main container generates enormous callback volume, causing continuous CPU and memory overhead.
- **Fix:** Store the observer reference and disconnect it when the extension UI is removed. At minimum, remove `attributes: true` unless strictly needed; debounce the callback.

### BUG-2: MutationObserver in `setupGmailListeners()` never disconnected (Memory Leak)
- **Severity:** Critical
- **File:** `chrome-extension/content.js:321-322`
- **Description:** Same issue. The observer is created but never stored or disconnected. If the content script re-initializes (e.g., Gmail SPA navigation), a new observer is created while the old one continues running.
- **Fix:** Store the observer reference; disconnect before creating a new one; disconnect on cleanup.

### BUG-3: `document.addEventListener` listeners in `injectReplySupportUI` are never removed
- **Severity:** High
- **File:** `chrome-extension/content.js:147-163`
- **Description:** Two `document.addEventListener` calls (click handler at line 147, keydown handler at line 152) are added but never removed. If `injectReplySupportUI()` is called multiple times (which is possible via `ensureUIInjected()` at line 377-381 and re-initialization), duplicate global listeners accumulate.
- **Fix:** Store listener references and remove them before re-adding, or use `{ once: true }` where applicable, or guard with a flag.

### BUG-4: `analysisCache` Map grows unboundedly
- **Severity:** High
- **File:** `chrome-extension/content.js:226`
- **Description:** The `analysisCache` Map at line 226 grows without any eviction strategy. Over a long session with many emails viewed, this causes memory growth.
- **Fix:** Add a maximum size or TTL-based eviction to the cache, similar to how `customerCache` uses `CACHE_DURATION`.

### BUG-5: `customerCache` Map grows unboundedly
- **Severity:** Medium
- **File:** `chrome-extension/content.js:533`
- **Description:** While entries are checked for staleness via `isCached()`, stale entries are never actually removed from the Map. Over time the Map accumulates old entries.
- **Fix:** Delete stale entries when accessed, or periodically prune the cache.

### BUG-6: `waitForGmail()` can run indefinitely
- **Severity:** Medium
- **File:** `chrome-extension/content.js:5-22`
- **Description:** The `waitForGmail()` function uses recursive `setTimeout` with no upper bound or timeout. If the extension is loaded on a non-Gmail page matched by `https://workspace.google.com/*`, it will poll forever.
- **Fix:** Add a maximum attempt count or overall timeout (e.g., 30 seconds) and reject the promise.

### BUG-7: `chrome.action.onClicked` conflicts with `default_popup`
- **Severity:** Medium
- **File:** `chrome-extension/background.js:182-189`
- **Description:** The manifest declares `"default_popup": "popup.html"` (manifest.json:36), but background.js also registers `chrome.action.onClicked` (line 182). When a popup is defined, the `onClicked` event never fires. This code is dead/unreachable.
- **Fix:** Remove the `chrome.action.onClicked` handler since the popup is used.

### BUG-8: `toggleSetting` generates wrong toggle ID
- **Severity:** Medium
- **File:** `chrome-extension/popup.js:130`
- **Description:** `updateToggle` is called with ID `${settingName}-toggle` (e.g., `autoAnalyze-toggle`), but the HTML element IDs are `auto-analyze-toggle` and `notifications-toggle`. The camelCase setting name does not match the kebab-case element ID. The toggle visual state will not update after clicking.
- **Fix:** Create a mapping from setting names to element IDs, e.g., `{ autoAnalyze: 'auto-analyze-toggle', showNotifications: 'notifications-toggle' }`.

---

## 2. SECURITY

### SEC-1: Stripe OAuth tokens stored in `chrome.storage.local` (not encrypted)
- **Severity:** High
- **File:** `chrome-extension/content.js:590-591`, `chrome-extension/popup.js:252-257`
- **Description:** Stripe `accessToken` and `refreshToken` are stored in `chrome.storage.local`, which is accessible to any code running in the extension context and can be read by anyone with physical access to the machine. These are sensitive credentials for financial operations.
- **Fix:** Use `chrome.storage.session` for ephemeral token storage, or encrypt tokens before storing. Consider keeping tokens only in the backend and using session cookies instead.

### SEC-2: Stripe tokens sent to backend in POST body over HTTP
- **Severity:** High
- **File:** `chrome-extension/content.js:597-608`
- **Description:** API calls to the backend send `access_token` and `refresh_token` in the JSON POST body. The default `CONFIG.API_ENDPOINT` is `http://localhost:3000/api` (HTTP, not HTTPS). While localhost is often acceptable in development, the `host_permissions` also include `http://localhost:3000/*` and `http://127.0.0.1:3000/*`, indicating no enforcement of HTTPS.
- **Fix:** For production, enforce HTTPS for all API endpoints. Remove HTTP localhost permissions in production builds. Add a validation check that the API endpoint starts with `https://` before sending tokens.

### SEC-3: XSS risk via `innerHTML` with user-controlled data
- **Severity:** High
- **File:** `chrome-extension/content.js:656-662`
- **Description:** `updateCustomerStatus()` at line 656 uses `innerHTML` to render subscription data. While the data comes from the API, if the API response is compromised or tampered with, fields like `sub.type`, `sub.status` could contain malicious HTML. Similarly, `renderActionButtons()` (line 757) and `renderActionCategories()` (line 853) use innerHTML with template literals containing data values.
- **Fix:** Use `textContent` or DOM APIs to create elements safely. The `showSubscriptionDetails()` function at line 1420-1442 already demonstrates the safe pattern with `document.createElement` and `textContent`.

### SEC-4: Hardcoded help URL with placeholder
- **Severity:** Low
- **File:** `chrome-extension/popup.js:112`
- **Description:** `openHelp()` opens `https://github.com/your-repo/replysupport#readme` which is a placeholder URL. In production this could be squatted by a malicious actor.
- **Fix:** Replace with the actual repository URL before release.

---

## 3. PERFORMANCE

### PERF-1: Overly broad MutationObserver in `setupDocking()`
- **Severity:** High
- **File:** `chrome-extension/content.js:212-213`
- **Description:** `mo.observe(root, { childList: true, subtree: true, attributes: true })` on the entire main Gmail container fires on virtually every DOM change in Gmail. Each mutation fires `computeDocking()` which queries the DOM with `querySelector` and `getBoundingClientRect`. This runs on every Gmail re-render.
- **Fix:** Debounce or throttle the MutationObserver callback (the `setupGmailListeners` observer already uses debounce at line 303). Additionally, narrow the observation scope or remove `attributes: true`.

### PERF-2: No abort/timeout on fetch calls
- **Severity:** Medium
- **File:** `chrome-extension/content.js:598`, `chrome-extension/background.js:93`
- **Description:** `CONFIG.API_TIMEOUT_MS` is defined (5000ms, line 418) but never actually used with `AbortController` in any `fetch` call. If the backend is slow or unresponsive, fetch calls hang indefinitely.
- **Fix:** Use `AbortController` with `signal` option on all fetch calls, respecting `CONFIG.API_TIMEOUT_MS`.

### PERF-3: `clickReplyButton` queries for many selectors redundantly
- **Severity:** Low
- **File:** `chrome-extension/content.js:1836-1906`
- **Description:** The function iterates over 8 CSS selectors, querying the DOM each time and accumulating all results into an array, including a very broad `div[role="button"]` selector. This is unnecessarily heavy.
- **Fix:** Use a more targeted approach with fewer selectors; break early once a match is found.

---

## 4. ACCESSIBILITY

### A11Y-1: Toggle switches lack proper ARIA roles and state
- **Severity:** High
- **File:** `chrome-extension/popup.html:158-163`
- **Description:** The toggle switches are `<div class="toggle">` elements with no `role`, `aria-checked`, or `aria-label`. They are not focusable via keyboard (no `tabindex`). Screen readers cannot interact with or understand these controls.
- **Fix:** Add `role="switch"`, `aria-checked="true/false"`, `tabindex="0"`, and an `aria-label`. Add keyboard event handlers for Space/Enter.

### A11Y-2: Modal focus trap missing
- **Severity:** Medium
- **File:** `chrome-extension/content.js:1214-1318`
- **Description:** The `createModal()` function focuses the confirm button on open, but does not implement a focus trap. Users can Tab out of the modal into the background Gmail page, which is confusing for keyboard/screen reader users.
- **Fix:** Implement focus trapping within the modal. On Tab at the last focusable element, cycle to the first; on Shift+Tab at the first, cycle to the last.

### A11Y-3: Toast notifications not announced to screen readers
- **Severity:** Medium
- **File:** `chrome-extension/content.js:1771-1784`
- **Description:** `showToast()` creates a `<div>` that appears visually but has no `role="alert"` or `aria-live` region, so screen readers will not announce the message.
- **Fix:** Add `role="alert"` or `aria-live="polite"` to the toast element.

### A11Y-4: Action buttons in popover lack descriptive `aria-label`s
- **Severity:** Low
- **File:** `chrome-extension/content.js:757-767`
- **Description:** Quick action buttons have visible text labels but use emoji icons. The emoji content is read by screen readers, producing confusing output like "money bag Process Refund".
- **Fix:** Add `aria-hidden="true"` to the `<span class="action-icon">` elements, or provide `aria-label` on the button.

---

## 5. CODE QUALITY

### CQ-1: Tests re-implement functions instead of importing them
- **Severity:** High
- **File:** `chrome-extension/tests/content.test.js` (throughout)
- **Description:** Every test re-implements the function under test inline (e.g., `extractCustomerEmail` at lines 39-44, 55-67, 78-89). This means the tests do not actually test the real code -- they test copies of the code. Any bug introduced in `content.js` will not be caught by these tests.
- **Fix:** Refactor `content.js` to export functions (via a module system or by attaching to a namespace), then import and test the actual functions. At minimum, use a shared test setup that loads the real `content.js`.

### CQ-2: Large monolithic `content.js` file (2067 lines)
- **Severity:** Medium
- **File:** `chrome-extension/content.js`
- **Description:** The content script is a single 2067-line file handling UI injection, DOM observation, customer search, API calls, action handling, modal system, compose interaction, telemetry, and caching. This makes it difficult to maintain, test, and review.
- **Fix:** Split into modules: `ui.js`, `gmail-observer.js`, `customer-search.js`, `actions.js`, `modal.js`, `compose.js`, `cache.js`. Use a bundler (webpack/rollup) for the content script.

### CQ-3: Inconsistent semicolon usage
- **Severity:** Low
- **File:** `chrome-extension/background.js` (lines 27, 32, etc.)
- **Description:** `background.js` inconsistently uses semicolons -- some statements end with them, others do not. This suggests code from multiple contributors or sessions without a linter.
- **Fix:** Add ESLint with consistent semicolon rules and run auto-fix.

### CQ-4: Duplicate `PREFS_KEYS` and `escapeHtml` definitions
- **Severity:** Low
- **File:** `chrome-extension/content.js:454`, `chrome-extension/prefs.js:1`
- **Description:** `PREFS_KEYS` is defined in both `content.js` (line 454) and `prefs.js` (line 1). `escapeHtml` is defined in both `content.js` (line 1952) and `prefs.js` (line 46). This violates DRY.
- **Fix:** Extract shared constants and utilities into a shared module.

### CQ-5: `showNotification` is a no-op
- **Severity:** Medium
- **File:** `chrome-extension/content.js:1444-1448`
- **Description:** `showNotification()` only logs to console -- it does not actually show a notification to the user. Multiple action handlers (refund, cancel, plan change) rely on it to communicate success/failure.
- **Fix:** Implement it using the existing `showToast()` function, or replace all calls with `showToast()`.

### CQ-6: `showCancellationDialog` cancel callback semantics are confusing
- **Severity:** Low
- **File:** `chrome-extension/content.js:1408-1418`
- **Description:** The "Cancel" button in `showCancellationDialog` is labeled "Cancel at Period End" and calls `onCancel(false)`, while the confirm button calls `onCancel(true)`. Using the modal's cancel path to trigger an action (cancel-at-period-end) is semantically confusing and will break if the modal is dismissed via ESC or overlay click (which also calls `onCancel`).
- **Fix:** Use separate callbacks for different cancellation modes rather than overloading `onCancel`.

---

## 6. BEST PRACTICES

### BP-1: Manifest uses same icon for all sizes
- **Severity:** Low
- **File:** `chrome-extension/manifest.json:39-43, 47-51`
- **Description:** All icon sizes (16, 32, 48, 128) reference `icons/icon16.png`. A 16x16 PNG scaled to 128x128 will appear pixelated in the Chrome Web Store and extension management page.
- **Fix:** Provide properly sized icons for each dimension.

### BP-2: `web_accessible_resources` is an empty array
- **Severity:** Low
- **File:** `chrome-extension/manifest.json:53`
- **Description:** While not strictly wrong, an empty array is unnecessary. It can be removed for cleaner manifest.
- **Fix:** Remove the `web_accessible_resources` key entirely if no resources need to be exposed.

### BP-3: `content_scripts` matches `workspace.google.com` but no specific handling
- **Severity:** Medium
- **File:** `chrome-extension/manifest.json:22`
- **Description:** The content script is injected on `https://workspace.google.com/*` in addition to `https://mail.google.com/*`. However, all Gmail DOM selectors in `content.js` (`.hP`, `.a3s`, `span[email]`, `div[role="main"]`, etc.) are Gmail-specific. On `workspace.google.com`, the script will fail silently or inject UI into an unintended location.
- **Fix:** Either remove the workspace.google.com match pattern, or add specific handling for that host.

### BP-4: `onInstalled` overwrites settings unconditionally
- **Severity:** High
- **File:** `chrome-extension/background.js:6-17`
- **Description:** `chrome.runtime.onInstalled` sets default settings every time the extension is installed or updated. This overwrites any user-customized settings on every extension update.
- **Fix:** Use `chrome.storage.local.get` first to check if settings already exist, and only set defaults for missing keys.

### BP-5: Missing Content Security Policy in manifest
- **Severity:** Medium
- **File:** `chrome-extension/manifest.json`
- **Description:** No `content_security_policy` is declared. While Manifest V3 has reasonable defaults, explicitly declaring a CSP is a best practice for security-conscious extensions, especially one handling financial data.
- **Fix:** Add an explicit `content_security_policy` that restricts `script-src` and `connect-src` to known origins.

### BP-6: `settings.html` referenced but does not exist
- **Severity:** Medium
- **File:** `chrome-extension/popup.js:104-106`
- **Description:** `openSettings()` tries to open `settings.html` via `chrome.runtime.getURL('settings.html')`, but no `settings.html` file exists in the extension directory. This will result in a "file not found" error page.
- **Fix:** Create the settings page, or redirect to an existing configuration page.

---

## 7. MANIFEST V3 COMPLIANCE

### MV3-1: No issues with service worker declaration
- The service worker is correctly declared at `manifest.json:32` as a non-persistent background context. No use of `chrome.runtime.getBackgroundPage()` was found.

### MV3-2: Permissions are reasonably scoped
- `storage` and `identity` permissions are appropriate for the extension's functionality.
- `host_permissions` include `https://mail.google.com/*` (needed) and localhost variants (development).
- **Note:** For production release, the localhost host_permissions should be removed or made configurable.

### MV3-3: No `activeTab` permission used
- The popup sends messages to the Gmail tab via `chrome.tabs.sendMessage()` which requires the tab to match `host_permissions`. This is correct for MV3.

---

## 8. CSS REVIEW

### CSS-1: Generic class names may conflict with Gmail
- **Severity:** Medium
- **File:** `chrome-extension/content.css`
- **Description:** Class names like `.customer-header`, `.subscription-details`, `.subscription-item`, `.action-item`, `.modal-overlay`, `.modal-content`, `.modal-header`, `.modal-body`, `.modal-footer` are generic and may conflict with Gmail's own CSS or other extensions. The `.replysupport-` prefix is used on some classes but not all.
- **Fix:** Prefix all CSS classes with `replysupport-` to avoid namespace collisions. Alternatively, use a Shadow DOM for complete style isolation.

### CSS-2: Dark mode detection relies on system preference, not Gmail theme
- **Severity:** Low
- **File:** `chrome-extension/content.css:720`
- **Description:** Dark mode is detected via `@media (prefers-color-scheme: dark)`, which checks the OS setting. Gmail has its own dark/light theme that may not match the OS setting.
- **Fix:** Detect Gmail's theme by checking for Gmail's dark mode class on the `<body>` or `<html>` element, and apply styles accordingly.

---

## 9. TEST QUALITY

### TEST-1: Tests do not test real code (Critical)
- **Severity:** Critical
- **File:** `chrome-extension/tests/content.test.js`
- **Description:** As noted in CQ-1, every test function re-implements the logic inline rather than importing from `content.js`. The test file essentially tests its own inline copies, providing zero coverage of the actual extension code. If a developer changes `content.js`, these tests will continue to pass regardless.
- **Fix:** Refactor to test the actual `content.js` functions.

### TEST-2: No tests for background.js, popup.js, or prefs.js
- **Severity:** High
- **File:** `chrome-extension/tests/`
- **Description:** Only `content.test.js` exists. There are no tests for the background service worker message handling, popup initialization, settings toggling, Stripe OAuth flow, or preferences management.
- **Fix:** Add test files for each script with meaningful coverage.

### TEST-3: No integration/E2E tests
- **Severity:** Medium
- **File:** `chrome-extension/tests/`
- **Description:** No integration tests verify that the content script, background, and popup work together correctly. Message passing between these components is a common source of bugs.
- **Fix:** Add integration tests using a framework like Puppeteer with Chrome extension support.

---

## 10. TYPE DEFINITIONS

### TYPE-1: `types.ts` is incomplete
- **Severity:** Medium
- **File:** `chrome-extension/types.ts`
- **Description:** The `ChromeMessage` type (line 78) only includes `ANALYZE_EMAIL`, `SEARCH_CUSTOMER`, and `GET_SETTINGS`, but the actual code uses many more message types: `EXECUTE_ACTION`, `GENERATE_DRAFT`, `LOG_APPROVAL`, `UPDATE_SETTINGS`, `TELEMETRY_EVENT`. The `Action` interface (line 56) does not include a `title` field which is used in `content.js`.
- **Fix:** Update `types.ts` to include all message types and ensure interfaces match actual usage.

### TYPE-2: `types.ts` is not consumed
- **Severity:** Low
- **File:** `chrome-extension/types.ts`
- **Description:** The TypeScript file defines types but the extension uses plain `.js` files, not `.ts`. There is no `tsconfig.json` or build step that consumes these types. They exist as documentation only and can drift out of sync (which has already happened per TYPE-1).
- **Fix:** Either convert to TypeScript with a build step, or use JSDoc type annotations that reference these types, or convert to a `.d.ts` file and configure VS Code to check JS files against it.

---

## Issue Count by Category

| Category       | Critical | High | Medium | Low |
|----------------|----------|------|--------|-----|
| Bug            | 2        | 2    | 3      | 0   |
| Security       | 0        | 3    | 0      | 1   |
| Performance    | 0        | 1    | 1      | 1   |
| Accessibility  | 0        | 1    | 2      | 1   |
| Code Quality   | 0        | 1    | 2      | 3   |
| Best Practice  | 0        | 1    | 3      | 2   |
| Test Quality   | 1        | 1    | 1      | 0   |
| Types          | 0        | 0    | 1      | 1   |
| CSS            | 0        | 0    | 1      | 1   |
| **Total**      | **3**    | **10** | **14** | **10** |

---

## Top Priority Fixes (Recommended Order)

1. **TEST-1 / CQ-1**: Fix tests to test real code (they currently provide false confidence)
2. **BUG-1 / BUG-2**: Disconnect MutationObservers to prevent memory leaks
3. **SEC-1**: Move Stripe tokens to `chrome.storage.session` or backend-only storage
4. **SEC-3**: Replace `innerHTML` with safe DOM APIs where user/API data is rendered
5. **BP-4**: Fix `onInstalled` to not overwrite user settings on update
6. **BUG-8**: Fix toggle setting ID mismatch in popup
7. **A11Y-1**: Add proper ARIA roles to toggle switches
8. **PERF-1**: Debounce/throttle the docking MutationObserver
9. **CQ-5**: Make `showNotification` functional (users see no feedback for actions)
10. **BP-6**: Create `settings.html` or fix the reference
