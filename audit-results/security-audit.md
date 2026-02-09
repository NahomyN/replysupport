# ReplySupport Security Audit Report

**Date:** 2026-02-08
**Scope:** OAuth flows, token handling, API route security, CORS, secrets management
**Auditor:** Security Auditor Agent

---

## Executive Summary

This audit reviewed the ReplySupport web application's security posture, focusing on Stripe OAuth integration, token handling, API route input validation, CORS configuration, and secrets management. The application is a Chrome Extension + Next.js backend that handles Stripe Connect OAuth for customer service automation.

**Overall Risk Rating: HIGH** -- Several critical and high-severity issues were identified that could lead to credential exposure, open redirect attacks, and unauthorized financial operations.

---

## Findings

### FINDING-01: Stripe Secret Key Committed in `.env.local`
**Severity: CRITICAL**
**File:** `web-app/.env.local:4`
**CWE:** CWE-798 (Use of Hard-Coded Credentials)

The `.env.local` file contains a real Stripe test secret key in plaintext:
```
STRIPE_SECRET_KEY=sk_test_51SEE3OEI8SuMz5KU...
```
While `.env*` is listed in `web-app/.gitignore`, the project root (`replySupport/`) is not currently a git repository and has no root-level `.gitignore`. If git is initialized at the root level, or if the project is shared/archived without the web-app-level gitignore taking effect, this key will be exposed.

Additionally, the Stripe Client ID (`ca_TAhH...`) is also present. While less sensitive, it should not be committed alongside the secret key.

**Remediation:**
- Rotate the exposed `sk_test_` key immediately via the Stripe Dashboard.
- Add a root-level `.gitignore` that includes `.env*`.
- Use a secrets manager or `.env.local.example` with placeholder values only.
- Ensure CI/CD pipelines inject secrets at runtime, never from committed files.

---

### FINDING-02: Hardcoded Fallback CSRF/HMAC Secret (`'dev-secret'`)
**Severity: CRITICAL**
**File:** `web-app/src/lib/oauth-state.ts:17,25`

The `signState()` and `verifyState()` functions use a fallback chain for the HMAC signing secret:
```typescript
const secret = process.env.CSRF_SECRET || process.env.JWT_SECRET || 'dev-secret'
```

If neither `CSRF_SECRET` nor `JWT_SECRET` is configured (which is the case in the current `.env.local`), the HMAC state parameter is signed with the hardcoded string `'dev-secret'`. This means:

1. Any attacker can forge valid OAuth state parameters.
2. The CSRF protection on the OAuth flow is completely defeated.
3. An attacker can craft a state containing an arbitrary `returnTo` URL, bypassing the signed-state check in the callback handler.

**Remediation:**
- Remove the `'dev-secret'` fallback entirely.
- Require `CSRF_SECRET` to be set, throw an error at startup if missing.
- Add `CSRF_SECRET` to `validateOAuthConfig()` as a required variable.
- Use `crypto.randomBytes(32).toString('hex')` to generate the secret.

---

### FINDING-03: Open Redirect in OAuth Callback Error Handling
**Severity: HIGH**
**File:** `web-app/src/app/api/stripe/oauth/callback/route.ts:15,19,55,79`

When Stripe returns an error or when the code is missing, the callback handler redirects to a URL derived from the `state` query parameter **before** verifying the state's signature:

```typescript
// Line 15 - state used as URL BEFORE verification
if (error) {
  return NextResponse.redirect(`${state}?error=${encodeURIComponent(error)}`)
}

// Line 19 - state used as fallback URL BEFORE verification
if (!code) {
  const fallback = state || 'about:blank'
  return NextResponse.redirect(`${fallback}?error=...`)
}

// Line 55 - state used as redirect URL (state is raw string, not parsed.returnTo)
return NextResponse.redirect(`${state}?error=...`)

// Line 79 - catch block also uses raw state
return NextResponse.redirect(`${state || 'about:blank'}?error=...`)
```

The `state` parameter at this point is the raw HMAC-signed base64 blob (e.g., `eyJub25jZS...abc123.hmac_sig`), not a URL. When used as a redirect target:
- On lines 15 and 19, the raw `state` string is used directly before any verification, enabling an attacker to supply an arbitrary URL as the `state` parameter.
- On line 55, after token exchange failure, the raw signed state blob (not `parsed.returnTo`) is used as a redirect target.
- On line 79, the catch block uses the raw state from URL params.

This is an open redirect vulnerability. An attacker could craft a malicious `state` parameter pointing to a phishing site.

**Remediation:**
- Never redirect to the `state` parameter directly. Only redirect to `parsed.returnTo` after successful state verification.
- For error cases before state is verified, redirect to a hardcoded safe error page (e.g., the app's own error page).
- Replace lines 15, 19, 55, and 79 with safe fallback redirects.

---

### FINDING-04: OAuth Token Refresh Endpoint Has No Authentication
**Severity: HIGH**
**File:** `web-app/src/app/api/stripe/oauth/refresh/route.ts:1-51`

The `/api/stripe/oauth/refresh` endpoint accepts a `refreshToken` in the POST body and exchanges it with Stripe for a new access token. There is **no authentication or authorization** on this endpoint:

- No API key, session token, or JWT validation.
- No CORS enforcement (no `buildCorsHeaders` usage).
- No rate limiting.

Any party who obtains a valid Stripe refresh token can call this endpoint to get fresh access tokens indefinitely. The refresh token is a long-lived credential, and this endpoint effectively turns it into unlimited access.

**Remediation:**
- Add authentication to this endpoint (e.g., verify the caller via a session, signed request, or extension identity).
- Add CORS headers using `buildCorsHeaders()`.
- Implement rate limiting.
- Consider whether the extension should call Stripe's token refresh directly from the server side only, not via an exposed API.

---

### FINDING-05: All Financial API Routes Lack Authentication
**Severity: HIGH**
**Files:**
- `web-app/src/app/api/stripe/refund/route.ts`
- `web-app/src/app/api/stripe/change-plan/route.ts`
- `web-app/src/app/api/stripe/subscriptions/cancel/route.ts`
- `web-app/src/app/api/stripe/customers/search/route.ts`

All financial operations (refunds, plan changes, subscription cancellations, customer lookups) accept `access_token` and `refresh_token` directly in the request body. There is **no server-side authentication layer** -- whoever has a valid Stripe access token can perform any of these operations.

The trust model relies entirely on the Chrome Extension sending the correct tokens, but:
1. The tokens are stored in `chrome.storage.local` which is accessible to any code running in the extension context.
2. There is no server-side session, JWT, or API key that ties these operations to an authenticated user.
3. If an access token is leaked, all financial operations are available.

Additionally, some of these routes (refund, change-plan, cancel) do **not** apply CORS headers, meaning they could potentially be called from any origin.

**Remediation:**
- Implement a server-side authentication layer (JWT session, API key, or signed requests).
- Apply CORS headers consistently on all routes.
- Add rate limiting on financial operations.
- Consider adding an approval workflow server-side for high-risk operations like refunds.

---

### FINDING-06: Race Condition in Redis Handle Store (TOCTOU)
**Severity: MEDIUM**
**File:** `web-app/src/lib/handle-store.ts:32-41`

The `takeHandle()` function performs a non-atomic read-then-delete:
```typescript
const val = await (r as any).get(key)
if (val != null) await (r as any).del(key)
return val ? JSON.parse(val) : null
```

Between the `get` and `del` operations, a concurrent request could also read the same handle value. This means:
- Two concurrent requests with the same handle could both successfully retrieve the token data.
- The one-time-use guarantee of the handle is not enforced.

**Remediation:**
- Use a Redis `GETDEL` command (Redis 6.2+) for atomic get-and-delete.
- Alternatively, use a Lua script: `redis.call('GET', KEYS[1]); redis.call('DEL', KEYS[1])` to ensure atomicity.
- Or use `MULTI/EXEC` transaction.

---

### FINDING-07: OAuth Handle Passed in URL Query Parameter
**Severity: MEDIUM**
**File:** `web-app/src/app/api/stripe/oauth/callback/route.ts:69-70`

After successful token exchange, the opaque handle is passed via a URL query parameter in the redirect:
```typescript
redirectUrl.searchParams.set('oauth_handle', handle)
```

URL query parameters are:
- Logged in web server access logs.
- Stored in browser history.
- Visible in the `Referer` header if the page loads external resources.
- Cached by intermediary proxies.

While the handle has a 2-minute TTL and is single-use, the window of exposure is still concerning.

**Remediation:**
- Consider using a fragment identifier (`#oauth_handle=...`) instead of a query parameter, as fragments are not sent to servers.
- Alternatively, use a POST redirect or set the handle in a short-lived HttpOnly cookie.

---

### FINDING-08: `chromiumapp.org` Wildcard Allowlist in Return URL Validation
**Severity: MEDIUM**
**File:** `web-app/src/lib/oauth-state.ts:43-45`

The `isReturnToAllowed()` function allows any subdomain of `.chromiumapp.org`:
```typescript
const chromiumAppOrg = '.chromiumapp.org'
const isChromiumIdentity = u.host.endsWith(chromiumAppOrg)
if (isChromiumIdentity) return true
```

While `.chromiumapp.org` is used by Chrome's `chrome.identity.launchWebAuthFlow`, this wildcard allow means:
- Any Chrome extension using `launchWebAuthFlow` could potentially intercept the OAuth callback.
- A malicious extension could register a matching redirect URL.

**Remediation:**
- Restrict to the specific extension ID subdomain (e.g., `<extension-id>.chromiumapp.org`).
- Validate the full host matches the expected extension ID.

---

### FINDING-09: Stripe Error Response Data Leaked to Client
**Severity: MEDIUM**
**File:** `web-app/src/app/api/stripe/oauth/refresh/route.ts:30-31`

When the Stripe token refresh fails, the full Stripe error response is forwarded to the client:
```typescript
const errorData = await tokenResponse.json()
console.error('Stripe token refresh error:', errorData)
return NextResponse.json(
  { error: { message: 'Failed to refresh token', details: errorData } },
  { status: 500 },
)
```

Stripe error responses can contain internal details about the account configuration, API version mismatches, or rate limit information that should not be exposed to clients.

Similarly, the authorize route (line 65) leaks `error.message` in responses, and the callback route (line 54) logs the full Stripe error data.

**Remediation:**
- Return only generic error messages to clients.
- Log detailed errors server-side only.
- Remove `details` fields from client-facing error responses in production.

---

### FINDING-10: No State Expiry Validation in OAuth Flow
**Severity: MEDIUM**
**File:** `web-app/src/lib/oauth-state.ts:16-36`

The OAuth state payload includes a timestamp (`ts: Date.now()`), but `verifyState()` never validates it:
```typescript
const parsed = decoder(body)
if (!parsed || typeof parsed.nonce !== 'string' || typeof parsed.returnTo !== 'string') return null
return parsed as OAuthStatePayload
// ts is never checked!
```

The nonce cookie has a 10-minute `Max-Age`, but the signed state itself never expires. If an attacker captures a valid state token (e.g., from browser history or logs), they could replay it indefinitely as long as they can also set the matching nonce cookie.

**Remediation:**
- Add timestamp validation in `verifyState()`: reject state tokens older than 10 minutes.
- Example: `if (Date.now() - parsed.ts > 600_000) return null`

---

### FINDING-11: Stripe Customer Search Vulnerable to Stripe Query Injection
**Severity: MEDIUM**
**File:** `web-app/src/app/api/stripe/customers/search/route.ts:134-137`

The email parameter is interpolated directly into a Stripe Search API query:
```typescript
const search = await (stripe.customers as any).search({
  query: `email:'${email}'`,
  limit: 10,
})
```

If the `email` value contains single quotes or Stripe query operators, it could alter the search query semantics. For example, an input like `test' OR id:'cus_` could potentially enumerate customers.

**Remediation:**
- Sanitize the email input: strip or escape single quotes.
- Validate email format before using it in the query.
- Use the `list` API with the `email` filter parameter as the primary path (it handles escaping internally).

---

### FINDING-12: Customer Email Logged in Plaintext
**Severity: MEDIUM**
**File:** `web-app/src/app/api/stripe/customers/search/route.ts:194`

```typescript
console.log(`Customer search completed in ${responseTime}ms for email: ${email}`)
```

Customer email addresses are PII and should not be logged in plaintext in production. Log aggregation systems, monitoring tools, and crash reports may capture and retain this data.

**Remediation:**
- Mask or hash the email before logging: `email.replace(/(.{2}).*(@.*)/, '$1***$2')`
- Or remove email from the log message entirely.

---

### FINDING-13: Test/Debug Endpoints Accessible in Production
**Severity: MEDIUM**
**Files:**
- `web-app/src/app/api/stripe/test/route.ts`
- `web-app/src/app/api/stripe/oauth/test-config/route.ts`
- `web-app/src/app/api/stripe/customers/search/test/route.ts`

Three test/debug endpoints are deployed with no environment gating:
1. `/api/stripe/test` -- Lists Stripe customers to verify connectivity. Leaks customer count.
2. `/api/stripe/oauth/test-config` -- Exposes OAuth configuration details including redirect URI and base URL.
3. `/api/stripe/customers/search/test` -- Returns mock data structures but also reveals internal API paths.

None of these check `NODE_ENV` or require authentication.

**Remediation:**
- Gate all test endpoints behind `NODE_ENV !== 'production'`.
- Or remove them entirely and use integration tests instead.
- At minimum, add authentication.

---

### FINDING-14: No CORS Headers on Multiple API Routes
**Severity: MEDIUM**
**Files:**
- `web-app/src/app/api/stripe/oauth/refresh/route.ts` -- No CORS
- `web-app/src/app/api/stripe/refund/route.ts` -- No CORS
- `web-app/src/app/api/stripe/change-plan/route.ts` -- No CORS
- `web-app/src/app/api/stripe/subscriptions/cancel/route.ts` -- No CORS
- `web-app/src/app/api/stripe/test/route.ts` -- No CORS
- `web-app/src/app/api/stripe/oauth/test-config/route.ts` -- No CORS
- `web-app/src/app/api/knowledge/upload/route.ts` -- No CORS
- `web-app/src/app/api/knowledge/assistant/init/route.ts` -- No CORS
- `web-app/src/app/api/knowledge/vector-store/init/route.ts` -- No CORS

While browsers enforce CORS, the absence of explicit CORS headers means:
1. These routes rely on Next.js defaults (which do not add restrictive CORS headers).
2. Requests from arbitrary origins may succeed (especially non-browser clients or those that don't trigger preflight).
3. Inconsistent security posture across the API surface.

**Remediation:**
- Apply `buildCorsHeaders()` consistently to ALL API routes.
- Add a Next.js middleware that enforces CORS globally.
- Add OPTIONS handlers for all POST endpoints.

---

### FINDING-15: No Rate Limiting on Any Endpoint
**Severity: MEDIUM**
**Files:** All API routes

No rate limiting is implemented on any API route. This exposes the application to:
1. Brute-force attacks on the handle exchange endpoint (`/api/stripe/oauth/complete`).
2. Abuse of financial endpoints (mass refunds, repeated plan changes).
3. Denial of service via repeated OpenAI API calls (`/api/generate-draft`).
4. Excessive Stripe API usage that could trigger Stripe's own rate limits.

**Remediation:**
- Implement rate limiting middleware (e.g., `@upstash/ratelimit` with Redis, or `next-rate-limit`).
- Apply stricter limits on financial endpoints.
- Consider per-IP and per-token rate limits.

---

### FINDING-16: No Content Security Policy (CSP) Headers
**Severity: LOW**
**File:** `web-app/next.config.ts`

The Next.js configuration is empty with no security headers defined:
```typescript
const nextConfig: NextConfig = {
  /* config options here */
};
```

No CSP, X-Frame-Options, X-Content-Type-Options, Strict-Transport-Security, or other security headers are configured.

**Remediation:**
- Add security headers in `next.config.ts`:
```typescript
headers: async () => [{
  source: '/(.*)',
  headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    { key: 'Content-Security-Policy', value: "default-src 'self'; ..." },
  ],
}]
```

---

### FINDING-17: Nonce Cookie Missing `Secure` Flag in Non-Production
**Severity: LOW**
**File:** `web-app/src/app/api/stripe/oauth/authorize/route.ts:46-47`

```typescript
const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
resHeaders.append('Set-Cookie', `rs_oauth_nonce=${nonce}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`)
```

While omitting `Secure` in development is standard practice, this should be verified to ensure the production environment correctly sets `NODE_ENV=production`. If deployed to a staging environment without this set, the cookie could be transmitted over HTTP.

**Remediation:**
- Verify all deployment environments set `NODE_ENV=production`.
- Consider always setting `Secure` and requiring HTTPS even in staging.

---

### FINDING-18: No Next.js Middleware for Global Auth/Security
**Severity: LOW**
**Files:** No `middleware.ts` found in `web-app/src/` or `web-app/`

The application has no Next.js middleware. This means:
- No global authentication layer.
- No global rate limiting.
- No request logging or audit trail.
- No global CORS enforcement.
- Each route must independently implement security checks.

**Remediation:**
- Create `web-app/src/middleware.ts` to handle:
  - Global CORS enforcement.
  - Rate limiting.
  - Request logging.
  - Authentication checks for protected routes.

---

### FINDING-19: Tokens Stored in `chrome.storage.local` Without Encryption
**Severity: LOW**
**File:** `chrome-extension/popup.js:251-256`

Stripe access and refresh tokens are stored in `chrome.storage.local` as plaintext JSON:
```javascript
chrome.storage.local.set({ stripeTokens: tokens }, () => {
  resolve();
});
```

`chrome.storage.local` is:
- Readable by any content script in the extension.
- Accessible via Chrome DevTools.
- Persisted to disk unencrypted.

While Chrome extensions have limited alternatives for secure storage, the tokens represent significant access to financial operations.

**Remediation:**
- Consider encrypting tokens at rest using a key derived from the user's session.
- Use `chrome.storage.session` (Manifest V3) for session-scoped storage that is cleared when the browser closes.
- Implement token expiry checks on the client side.

---

### FINDING-20: `configValidation.config` Object May Leak Actual Secret Values
**Severity: LOW**
**File:** `web-app/src/lib/config-validation.ts:58-66`

The `validateOAuthConfig()` function returns the actual values of environment variables in the `config` field:
```typescript
return {
  isValid: errors.length === 0,
  errors,
  warnings,
  config: {
    ...requiredVars,  // Contains STRIPE_SECRET_KEY value!
    ...optionalVars,
  }
}
```

While the `test-config` endpoint masks the secret key with a check mark, the `config` object returned from `validateOAuthConfig()` contains the raw `STRIPE_SECRET_KEY` value. If any code path exposes this config object, the secret key leaks.

**Remediation:**
- Never include `STRIPE_SECRET_KEY` in the returned config object.
- Only return masked presence indicators (set/not set).

---

### FINDING-21: Knowledge Upload Endpoint Has No File Validation
**Severity: LOW**
**File:** `web-app/src/app/api/knowledge/upload/route.ts:1-36`

The `/api/knowledge/upload` endpoint accepts file uploads with no validation:
- No file size limits.
- No file type restrictions beyond what OpenAI's API enforces.
- No authentication.
- No malware scanning.

**Remediation:**
- Add file size limits.
- Restrict allowed file types (e.g., `.pdf`, `.txt`, `.md`).
- Add authentication.
- Consider virus scanning for uploaded files.

---

### FINDING-22: `buildCorsHeaders` Does Not Include `Access-Control-Allow-Credentials`
**Severity: INFO**
**File:** `web-app/src/lib/utils.ts:9-24`

The CORS implementation correctly:
- Validates origin against an allowlist.
- Sets `Vary: Origin`.
- Does not reflect arbitrary origins.

However, it does not set `Access-Control-Allow-Credentials`, which means cookies (like the OAuth nonce cookie) will not be sent with cross-origin requests. This is likely intentional since the extension communicates via fetch without credentials, but it's worth documenting.

---

### FINDING-23: OAuth Completion Endpoint Returns Raw Token Data
**Severity: INFO**
**File:** `web-app/src/app/api/stripe/oauth/complete/route.ts:18`

```typescript
return NextResponse.json(data, { headers: cors })
```

The `/api/stripe/oauth/complete` endpoint returns the full token payload (access_token, refresh_token, stripe_user_id, scope) to the caller. While this is necessary for the Chrome Extension to receive the tokens, there is no envelope or filtering -- the raw Redis-stored data is sent directly.

---

## Summary Table

| # | Finding | Severity | Status |
|---|---------|----------|--------|
| 01 | Stripe Secret Key in `.env.local` | CRITICAL | Open |
| 02 | Hardcoded `'dev-secret'` HMAC fallback | CRITICAL | Open |
| 03 | Open redirect in callback error handling | HIGH | Open |
| 04 | Token refresh endpoint unauthenticated | HIGH | Open |
| 05 | Financial API routes lack authentication | HIGH | Open |
| 06 | TOCTOU race condition in handle store | MEDIUM | Open |
| 07 | OAuth handle in URL query parameter | MEDIUM | Open |
| 08 | Wildcard `.chromiumapp.org` allowlist | MEDIUM | Open |
| 09 | Stripe error data leaked to client | MEDIUM | Open |
| 10 | No state expiry validation | MEDIUM | Open |
| 11 | Stripe query injection in customer search | MEDIUM | Open |
| 12 | Customer email logged in plaintext | MEDIUM | Open |
| 13 | Test/debug endpoints in production | MEDIUM | Open |
| 14 | Missing CORS on multiple routes | MEDIUM | Open |
| 15 | No rate limiting anywhere | MEDIUM | Open |
| 16 | No CSP/security headers | LOW | Open |
| 17 | Nonce cookie Secure flag env-dependent | LOW | Open |
| 18 | No global middleware | LOW | Open |
| 19 | Tokens in chrome.storage.local unencrypted | LOW | Open |
| 20 | Config object may leak secret values | LOW | Open |
| 21 | File upload without validation | LOW | Open |
| 22 | CORS missing Allow-Credentials | INFO | Open |
| 23 | Raw token data in completion response | INFO | Open |

## Priority Remediation Roadmap

### Immediate (Before Next Deploy)
1. **Rotate the exposed Stripe test key** (FINDING-01).
2. **Remove `'dev-secret'` fallback** and require `CSRF_SECRET` env var (FINDING-02).
3. **Fix open redirect** in callback error paths (FINDING-03).

### Short-Term (1-2 Weeks)
4. Add authentication to the refresh endpoint (FINDING-04).
5. Implement an auth layer for all financial API routes (FINDING-05).
6. Use atomic `GETDEL` for handle store (FINDING-06).
7. Add state timestamp expiry validation (FINDING-10).
8. Sanitize email in Stripe search query (FINDING-11).
9. Gate or remove test endpoints (FINDING-13).

### Medium-Term (1 Month)
10. Add Next.js middleware for global CORS, auth, rate limiting (FINDING-14, 15, 18).
11. Add security headers in next.config.ts (FINDING-16).
12. Restrict chromiumapp.org to specific extension ID (FINDING-08).
13. Remove error details from client responses (FINDING-09).
14. Mask PII in logs (FINDING-12).

### Long-Term
15. Evaluate encrypted token storage in extension (FINDING-19).
16. Add file upload validation (FINDING-21).
17. Implement comprehensive audit logging.

---

*End of Security Audit Report*
