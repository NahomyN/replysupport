# Backend Code Review - ReplySupport

**Reviewer:** backend-reviewer (automated audit)
**Date:** 2026-02-08
**Scope:** `web-app/src/app/api/`, `web-app/src/lib/`, `web-app/src/components/`, config files

---

## Summary

Reviewed 18 API route handlers, 8 library files, 6 component files, and 3 configuration files. The codebase is an early-stage MVP with functional OAuth, Stripe integration, and OpenAI draft generation. Several critical bugs (broken imports, missing dependencies), consistency issues, and architecture gaps were found.

**Issue counts:** 7 Bug, 10 Code Quality, 4 Performance, 6 Consistency, 5 Architecture

---

## BUG

### B-1. Knowledge routes use wrong import path `@/src/lib/` (will not resolve)

**Files:**
- `web-app/src/app/api/knowledge/upload/route.ts:2`
- `web-app/src/app/api/knowledge/assistant/init/route.ts:2`
- `web-app/src/app/api/knowledge/vector-store/init/route.ts:2`

All three knowledge routes import from `@/src/lib/openai` instead of `@/lib/openai`. The tsconfig path alias maps `@/*` to `./src/*`, so `@/src/lib/openai` resolves to `./src/src/lib/openai` which does not exist. These routes will fail at runtime with a module-not-found error.

**Fix:** Change all three imports from `'@/src/lib/openai'` to `'@/lib/openai'`.

---

### B-2. Missing npm dependencies: Redux, Radix UI, class-variance-authority

**File:** `web-app/package.json`

The following packages are imported in code but **not listed** in `package.json`:
- `@reduxjs/toolkit` (used in `src/lib/store.ts:1`)
- `redux-saga` (used in `src/lib/store.ts:2`)
- `redux-saga/effects` (used in `src/lib/store.ts:3`)
- `react-redux` (used in `src/components/providers/ReduxProvider.tsx:3`)
- `class-variance-authority` (used in `src/components/ui/button.tsx:3`)
- `@radix-ui/react-slot` (used in `src/components/ui/button.tsx:2`)
- `@radix-ui/react-label` (used in `src/components/ui/label.tsx:4`)

Running `npm install` or `next build` will fail unless these are installed as unlisted transitive dependencies (fragile and unreliable).

**Fix:** Add all missing packages to `dependencies` in `package.json`.

---

### B-3. `buildCorsHeaders` requires 2 arguments but called with 1 in multiple places

**File:** `web-app/src/lib/utils.ts:9` (signature: `buildCorsHeaders(request: Request, methods: string)`)

Several callers pass only the `request` argument, omitting `methods`:
- `web-app/src/app/api/actions/execute/route.ts:24` - `buildCorsHeaders(req)`
- `web-app/src/app/api/approvals/log/route.ts:31` - `buildCorsHeaders(request)`
- `web-app/src/app/api/stripe/customers/search/route.ts:118` - `buildCorsHeaders(req)`
- `web-app/src/app/api/stripe/customers/search/route.ts:197` - `buildCorsHeaders(req)`

TypeScript strict mode is enabled, so these should produce compile errors. If they don't error at build time (e.g., due to `as any` casts), the `methods` parameter will be `undefined`, and `Access-Control-Allow-Methods` will be set to `"undefined"` (the string), which is an invalid CORS header value.

**Fix:** Either make the `methods` parameter optional with a default (e.g., `methods = 'POST, OPTIONS'`), or add the argument at every call site.

---

### B-4. Stripe client initialized at module level with `!` assertion before env var validation

**File:** `web-app/src/lib/stripe.ts:4`

```typescript
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { ... })
```

This runs at import time. If `STRIPE_SECRET_KEY` is not set, the Stripe SDK will be instantiated with `undefined` as the API key. The `getStripeClient()` function on line 10 checks for the env var, but the module-level initialization has already happened with a bad value. Any route that imports this module (even transitively) will trigger the broken initialization.

**Fix:** Use lazy initialization (create the client inside `getStripeClient()` with a module-level cache variable, similar to `handle-store.ts`).

---

### B-5. OAuth callback uses raw `state` parameter in redirect URL without verification on error path

**File:** `web-app/src/app/api/stripe/oauth/callback/route.ts:15`

```typescript
if (error) {
  return NextResponse.redirect(`${state}?error=${encodeURIComponent(error)}`)
}
```

When Stripe returns an error, the `state` parameter is used directly as a redirect URL *before* it is verified by `verifyState()`. An attacker could craft a malicious `state` value pointing to a phishing site. The error path on line 19-20 has the same issue.

**Fix:** Verify state before using it in redirects, even on the error path. If verification fails, redirect to a safe fallback (e.g., the app's own error page).

---

### B-6. `takeHandle` in handle-store is not atomic (race condition between GET and DEL)

**File:** `web-app/src/lib/handle-store.ts:32-40`

```typescript
const val = await (r as any).get(key)
if (val != null) await (r as any).del(key)
```

The GET and DEL are separate operations. Under concurrent requests, two callers could both read the same handle value before either deletes it, allowing a one-time-use OAuth handle to be consumed twice.

**Fix:** Use a Redis `GETDEL` command (Redis 6.2+) or a Lua script to make the read-and-delete atomic: `await r.getdel(key)`.

---

### B-7. `buildCorsHeaders` silently swallows exceptions and returns degraded headers

**File:** `web-app/src/lib/utils.ts:21-23`

The catch block returns headers without `Access-Control-Allow-Origin` and without the methods parameter. This means if anything goes wrong (e.g., `request.headers` is null), the CORS response silently breaks. Additionally, the catch fallback hardcodes `'content-type'` for allowed headers while normal flow includes `'content-type, x-extension-id'`.

**Fix:** Log the error in the catch block. Consider making the function fail loudly rather than returning partial headers.

---

## CODE QUALITY

### CQ-1. Unused import: `getStripeClient` in stripe-oauth.ts

**File:** `web-app/src/lib/stripe-oauth.ts:2`

`import { getStripeClient } from './stripe'` is imported but never used. All calls use `getStripeClientWithToken()` instead.

**Fix:** Remove the unused import.

---

### CQ-2. Excessive `as any` casts throughout the codebase

**Files (selected):**
- `web-app/src/app/api/generate-draft/route.ts:41,56,77,138,140,149` - response objects cast to `any`
- `web-app/src/app/api/knowledge/upload/route.ts:26,27` - file/blob cast to `any`
- `web-app/src/app/api/knowledge/assistant/init/route.ts:24,26` - assistant object cast to `any`
- `web-app/src/lib/handle-store.ts:14,26,28,29,34,35,38,39` - Redis instance cast to `any`
- `web-app/src/app/api/stripe/customers/search/route.ts:134` - stripe.customers.search cast to `any`

This defeats TypeScript's type safety. Many of these can be resolved with proper typing.

**Fix:** Define proper types for OpenAI Responses API output, use ioredis's own typings, and use Stripe's typed methods.

---

### CQ-3. `error: any` catch parameter used without safe narrowing

**Files:**
- `web-app/src/app/api/generate-draft/route.ts:80`
- `web-app/src/app/api/approvals/log/route.ts:30`
- `web-app/src/app/api/knowledge/upload/route.ts:31`
- `web-app/src/app/api/knowledge/assistant/init/route.ts:27`
- `web-app/src/app/api/knowledge/vector-store/init/route.ts:9`

Catch parameters typed as `any` instead of `unknown`. In some error handlers, `error.message` is accessed without checking if `error` is an Error instance first.

**Fix:** Use `catch (error: unknown)` and use `instanceof Error` checks or a utility function for safe error message extraction.

---

### CQ-4. Redux store is a dead code scaffold

**File:** `web-app/src/lib/store.ts`

The entire file is scaffolding with:
- Empty reducer object (line 14-16)
- Commented-out saga imports (lines 6-7)
- Commented-out saga registrations (lines 29-30)
- `thunk: false` disables thunk middleware but sagas are also empty

The `ReduxProvider` component wraps the app with this empty store. Neither the store nor the provider appears to be used by any page or component.

**Fix:** Remove `store.ts` and `ReduxProvider.tsx` entirely until Redux is actually needed. This also eliminates the need for the missing `@reduxjs/toolkit`, `redux-saga`, and `react-redux` dependencies.

---

### CQ-5. `ReduxProvider` is never used in the app

**File:** `web-app/src/components/providers/ReduxProvider.tsx`

The root layout (`web-app/src/app/layout.tsx`) does not wrap children with `<ReduxProvider>`. The component is defined but never imported or rendered.

**Fix:** Remove the file, or integrate it into the layout if Redux is needed.

---

### CQ-6. Test/debug endpoints exposed without access control

**Files:**
- `web-app/src/app/api/stripe/test/route.ts` - Lists Stripe customers, no auth
- `web-app/src/app/api/stripe/customers/search/test/route.ts` - Returns mock data with API structure, no auth
- `web-app/src/app/api/stripe/oauth/test-config/route.ts` - Exposes config validation details, no auth

These test endpoints are accessible to anyone and could leak information about the Stripe configuration (whether keys are set, format validation results, API structure).

**Fix:** Either remove test routes from production builds, gate them behind `NODE_ENV !== 'production'`, or add authentication.

---

### CQ-7. `sanitizePayload` in approvals/log does not recursively sanitize nested objects

**File:** `web-app/src/app/api/approvals/log/route.ts:41-60`

The function iterates over top-level keys only. If `payload.someKey` is a deeply nested object, it passes through without truncation. Only string values at the top level are truncated.

**Fix:** Add recursive sanitization or use `JSON.stringify` with a replacer to cap string lengths at all nesting levels.

---

### CQ-8. Hardcoded magic numbers

**Files:**
- `web-app/src/app/api/generate-draft/route.ts:24` - `10000` (max email length)
- `web-app/src/app/api/generate-draft/route.ts:27-29` - `512`, `128` (context field limits)
- `web-app/src/app/api/generate-draft/route.ts:37,52,63-65,69,74` - `30000` (timeout ms)
- `web-app/src/app/api/generate-draft/route.ts:67` - `30` (max poll attempts)
- `web-app/src/app/api/generate-draft/route.ts:68` - `300` (poll interval ms)
- `web-app/src/app/api/approvals/log/route.ts:45` - `2048` (max payload size)
- `web-app/src/app/api/approvals/log/route.ts:52` - `512` (max string field length)
- `web-app/src/lib/handle-store.ts:24` - `120` (handle TTL seconds)
- `web-app/src/app/api/stripe/customers/search/route.ts:136-137` - `10` (search limit)

**Fix:** Extract these into named constants at the top of the file or in a shared config module.

---

### CQ-9. Homepage lists routes that do not exist

**File:** `web-app/src/app/page.tsx:13`

The page lists `POST /api/stripe/webhook` as an endpoint, but no webhook route handler exists in the codebase.

**Fix:** Remove the non-existent route from the list or implement the webhook handler.

---

### CQ-10. `next.config.ts` is completely empty

**File:** `web-app/next.config.ts`

No configuration is set. For a Chrome extension backend API, consider adding:
- `headers()` for security headers (the architecture doc specifies CSP, HSTS, X-Frame-Options, etc.)
- `serverExternalPackages` for native modules if needed

**Fix:** Add security headers configuration per the security requirements in `docs/api-architecture.md:449-459`.

---

## PERFORMANCE

### P-1. Customer search fetches subscriptions for ALL matching customers but only returns the first

**File:** `web-app/src/app/api/stripe/customers/search/route.ts:170-191`

```typescript
const customersWithSubscriptions = await Promise.all(
  customers.data.map(async (customer: any) => { ... })
)
const customer = customersWithSubscriptions[0]
```

If the search returns 10 customers, subscriptions are fetched for all 10 via `Promise.all`, but only the first result is used. This wastes API calls and time.

**Fix:** Only fetch subscriptions for the first customer, or return all customers if the UI needs them.

---

### P-2. `refreshStripeToken` makes an HTTP request to its own server

**File:** `web-app/src/lib/stripe-oauth.ts:14-32`

```typescript
const response = await fetch(`${baseUrl}/api/stripe/oauth/refresh`, { ... })
```

The `stripe-oauth.ts` library calls its own API endpoint over HTTP to refresh tokens. This creates an unnecessary network round-trip, adds latency, and could cause issues in serverless environments where the function might be calling itself.

**Fix:** Call the Stripe token endpoint directly (as the `/api/stripe/oauth/refresh` route does), instead of going through the API layer.

---

### P-3. OpenAI client is re-created on every request

**File:** `web-app/src/lib/openai.ts:7-10`

```typescript
export function getOpenAIClient(): OpenAI {
  const config = validateEnv()
  return new OpenAI({ apiKey: config.apiKey })
}
```

Every call to `getOpenAIClient()` creates a new OpenAI instance and re-validates the env var. Unlike the Stripe client (which uses module-level caching), this has no caching.

**Fix:** Cache the client at module level (lazy singleton pattern).

---

### P-4. No request body size limits on API routes

**Files:** All POST route handlers

None of the API routes enforce a maximum request body size. The `generate-draft` route truncates `email_text` after parsing, but the full body has already been parsed into memory. A malicious actor could send arbitrarily large request bodies.

**Fix:** Add body size limits in `next.config.ts` or middleware, or at the individual route level via streaming/chunked parsing.

---

## CONSISTENCY

### C-1. Inconsistent error response formats across endpoints

Different routes return errors in different shapes:
- `web-app/src/app/api/generate-draft/route.ts:23` - `{ error: 'string' }`
- `web-app/src/app/api/actions/execute/route.ts:25` - `{ error: { message: 'string' } }`
- `web-app/src/app/api/stripe/refund/route.ts:63` - `{ error: { message: 'string', details: 'string' } }`
- `web-app/src/app/api/stripe/customers/search/route.ts:111` - `{ found: false, error: 'string' }`
- `web-app/src/app/api/knowledge/upload/route.ts:32` - `{ error: 'string' }`

The architecture doc (`docs/api-architecture.md:410-418`) specifies a standard `APIError` format with `error.code`, `error.message`, `error.details`, `error.timestamp`, and `error.requestId`. None of the routes follow this format.

**Fix:** Create a shared error response builder function that produces the documented `APIError` format and use it in all routes.

---

### C-2. Inconsistent CORS handling across routes

- Routes using `buildCorsHeaders()`: `generate-draft`, `actions/execute`, `approvals/log`, `stripe/customers/search`, `stripe/oauth/authorize`, `stripe/oauth/complete`
- Routes without CORS: `stripe/refund`, `stripe/change-plan`, `stripe/subscriptions/cancel`, `stripe/oauth/refresh`, `stripe/test`, all knowledge routes

The routes called directly by the Chrome extension (refund, change-plan, cancel) have no CORS headers, which will cause browser-based requests to fail.

**Fix:** Apply `buildCorsHeaders()` consistently to all routes that the Chrome extension calls. Consider adding CORS via Next.js middleware for consistency.

---

### C-3. Inconsistent OPTIONS handler presence

- Routes with OPTIONS handlers: `generate-draft`, `actions/execute`, `approvals/log`, `stripe/oauth/complete`, `stripe/customers/search`
- Routes without OPTIONS handlers: `stripe/refund`, `stripe/change-plan`, `stripe/subscriptions/cancel`, `stripe/oauth/refresh`, all knowledge routes

Preflight (OPTIONS) requests to routes without handlers will return 405, blocking CORS-authenticated requests.

**Fix:** Add OPTIONS handlers to all routes, or use Next.js middleware to handle OPTIONS preflight globally.

---

### C-4. Inconsistent request type usage: `Request` vs `NextRequest`

- Some routes use `NextRequest` (e.g., `stripe/refund/route.ts:5`, `actions/execute/route.ts:10`)
- Others use `Request` (e.g., `generate-draft/route.ts:14`, `approvals/log/route.ts:11`)
- `buildCorsHeaders` accepts `Request` but is often called with `req as any` to silence type mismatch

**Fix:** Standardize on `NextRequest` for all route handlers (it extends `Request` and provides additional functionality like `nextUrl`).

---

### C-5. Stripe API version hardcoded in two places

- `web-app/src/lib/stripe.ts:5` - `'2024-12-18.acacia'`
- `web-app/src/lib/stripe-oauth.ts:7` - `'2024-12-18.acacia'`

If updated in one place but not the other, API behavior could diverge between platform and user-authenticated calls.

**Fix:** Define the Stripe API version as a shared constant.

---

### C-6. Inconsistent use of `console.error` vs structured logging

All error handlers use `console.error` with varying formats:
- Some include timing: `stripe/customers/search/route.ts:212`
- Some include structured objects: `generate-draft/route.ts:84`
- Some pass raw error objects: `stripe/refund/route.ts:61`

The architecture doc specifies structured `LogEntry` format with `timestamp`, `level`, `message`, `context`, and `error` fields (see `docs/api-architecture.md:470-488`). None of this is implemented.

**Fix:** Create a structured logger utility and use it consistently across all routes.

---

## ARCHITECTURE

### A-1. No authentication/authorization on any API endpoint

**All route files**

The architecture doc specifies JWT-based authentication (`docs/api-architecture.md:29-79`, `docs/technical-architecture.md:189-199`) with role-based access control. No route implements any authentication check. All endpoints are publicly accessible.

While some Stripe routes require `access_token`/`refresh_token` in the request body (user's Stripe OAuth tokens), this authenticates the user to *Stripe*, not to the API itself. Anyone can call `/api/generate-draft`, `/api/actions/execute`, `/api/approvals/log`, or any knowledge endpoint without credentials.

**Fix:** Implement authentication middleware (JWT verification) and apply it to all non-public routes.

---

### A-2. No input validation framework (Zod)

**All route files**

The architecture doc specifies Zod for request validation (`docs/api-architecture.md:462`). No route uses Zod; all use manual checks (`if (!field)`) or no validation at all. The `zod` package is not even in `package.json`.

This leads to:
- No type coercion or sanitization at the boundary
- Inconsistent validation patterns
- No schema-based documentation generation

**Fix:** Add `zod` as a dependency and create request validation schemas for each route.

---

### A-3. No rate limiting implemented

**All route files**

The architecture doc specifies per-endpoint rate limiting with Upstash Redis (`docs/api-architecture.md:436-444`). While `ioredis` is installed, no rate limiting middleware or logic exists. The Redis client is only used for the OAuth handle store.

**Fix:** Implement rate limiting middleware, particularly for sensitive endpoints like `/api/generate-draft` (AI calls) and `/api/stripe/refund` (financial operations).

---

### A-4. No database layer

**All route files**

The architecture doc describes PostgreSQL with Prisma ORM (`docs/technical-architecture.md:97-110`). No database, ORM, or data persistence layer exists. All routes either echo back data or interact with external APIs (Stripe, OpenAI). The `actions/execute` and `approvals/log` routes explicitly comment that they are "MVP" stubs.

This means:
- No audit trail (despite architecture requiring it)
- No customer data persistence
- No action history

**Fix:** Set up Prisma with PostgreSQL and implement data persistence for actions, approvals, and customer data as the next major milestone.

---

### A-5. Missing documented endpoints

The following endpoints are specified in `docs/api-architecture.md` but do not exist:
- `POST /api/auth/login` (line 44)
- `POST /api/auth/refresh` (line 69)
- `POST /api/auth/logout` (line 82)
- `GET /api/emails/threads` (line 98)
- `GET /api/emails/threads/:id` (line 123)
- `POST /api/emails/analyze` (line 135)
- `GET /api/actions` (line 164)
- `PUT /api/actions/:id/approve` (line 203)
- `GET /api/customers` (line 220)
- `GET /api/customers/:id` (line 239)
- `PUT /api/customers/:id` (line 249)
- `POST /api/stripe/webhook` (line 306)

Most of these relate to the missing database layer. The webhook endpoint is particularly important for receiving Stripe payment events.

**Fix:** Track these as planned work items. Prioritize the webhook endpoint as it's critical for maintaining subscription state.

---

## Appendix: File-by-File Summary

| File | Issues |
|------|--------|
| `api/health/route.ts` | Minimal; no version/service checks per doc spec |
| `api/generate-draft/route.ts` | Magic numbers, `as any` casts, duplicated response-path code |
| `api/actions/execute/route.ts` | MVP stub, `buildCorsHeaders` 1-arg call, non-cryptographic ID generation |
| `api/approvals/log/route.ts` | Shallow sanitization, `buildCorsHeaders` 1-arg call |
| `api/stripe/test/route.ts` | No auth, leaks config state |
| `api/stripe/refund/route.ts` | No CORS, no OPTIONS handler |
| `api/stripe/change-plan/route.ts` | No CORS, no OPTIONS handler |
| `api/stripe/subscriptions/cancel/route.ts` | No CORS, no OPTIONS handler |
| `api/stripe/customers/search/route.ts` | Wasted API calls (P-1), `buildCorsHeaders` 1-arg, indentation inconsistency at line 214 |
| `api/stripe/customers/search/test/route.ts` | No auth, leaks API structure |
| `api/stripe/oauth/authorize/route.ts` | Clean overall |
| `api/stripe/oauth/callback/route.ts` | Open redirect on error path (B-5) |
| `api/stripe/oauth/complete/route.ts` | Missing CORS on error response (line 22) |
| `api/stripe/oauth/refresh/route.ts` | No CORS, no OPTIONS handler |
| `api/stripe/oauth/test-config/route.ts` | No auth, leaks config |
| `api/knowledge/upload/route.ts` | Broken import (B-1), no file type/size validation |
| `api/knowledge/assistant/init/route.ts` | Broken import (B-1) |
| `api/knowledge/vector-store/init/route.ts` | Broken import (B-1) |
| `lib/store.ts` | Dead code (CQ-4) |
| `lib/openai.ts` | No client caching (P-3) |
| `lib/stripe.ts` | Eager initialization bug (B-4) |
| `lib/utils.ts` | `methods` param not optional (B-3), silent error swallowing (B-7) |
| `lib/handle-store.ts` | Race condition (B-6), excessive `as any` |
| `lib/oauth-state.ts` | Fallback to `'dev-secret'` in production risk |
| `lib/config-validation.ts` | Clean; minor trailing whitespace |
| `lib/stripe-oauth.ts` | Unused import (CQ-1), self-call performance issue (P-2) |
| `components/providers/ReduxProvider.tsx` | Dead code (CQ-5) |
| `components/ui/*` | Missing dependencies for build (B-2) |
| `package.json` | Missing 7 dependencies (B-2) |
| `next.config.ts` | Empty, no security headers (CQ-10) |

---

*End of backend review.*
